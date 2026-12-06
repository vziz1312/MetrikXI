"""The admin check, and proof that nothing in the API can change a role.

A small app is built here with routes that use the check, because the real API
has no admin pages yet. Every person is invented. They need the local database
and run only against metrikxi_test.
"""

import re
from pathlib import Path

import pytest
from auth_helpers import log_in, sign_up
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app import security
from app.main import app
from app.routers import auth as auth_router
from app.security import require_admin, require_role

FORBIDDEN = {"detail": "You do not have access to this."}
APP_FOLDER = Path(security.__file__).parent


@pytest.fixture
def guarded(client):
    """A client for an app with an admin-only route and a scout-or-player route."""
    small = FastAPI()
    small.include_router(auth_router.router)

    @small.get("/admin-only")
    def admin_only(user=Depends(require_admin)):
        return {"role": user["role"]}

    @small.get("/members")
    def members(user=Depends(require_role("scout", "player"))):
        return {"role": user["role"]}

    small.dependency_overrides.update(app.dependency_overrides)
    browser = TestClient(small, headers=dict(client.headers))
    browser.fresh = lambda: TestClient(small, headers=dict(client.headers))  # another browser
    return browser


def set_role(db, role):
    db.execute("UPDATE accounts.users SET role = %s", (role,))  # in a test only


# --- The check -------------------------------------------------------------


def test_nobody_signed_out_gets_in(guarded, db):
    assert guarded.get("/admin-only").status_code == 401


@pytest.mark.parametrize("role", ["player", "scout"])
def test_a_player_or_scout_gets_a_403(guarded, db, role):
    sign_up(guarded, role=role)
    log_in(guarded)

    response = guarded.get("/admin-only")

    assert (response.status_code, response.json()) == (403, FORBIDDEN)


def test_an_admin_gets_in(guarded, db):
    sign_up(guarded)
    set_role(db, "admin")
    log_in(guarded)

    response = guarded.get("/admin-only")

    assert (response.status_code, response.json()) == (200, {"role": "admin"})


def test_a_route_for_several_roles_lets_each_through_and_not_the_others(guarded, db):
    sign_up(guarded, role="scout")
    log_in(guarded)
    assert guarded.get("/members").status_code == 200

    set_role(db, "admin")
    assert guarded.get("/members").status_code == 403  # an admin is not automatically a member

    set_role(db, "player")
    assert guarded.get("/members").status_code == 200


def test_the_role_is_read_from_the_database_every_time(guarded, db):
    sign_up(guarded)
    log_in(guarded)
    assert guarded.get("/admin-only").status_code == 403

    set_role(db, "admin")  # no new log-in
    assert guarded.get("/admin-only").status_code == 200

    set_role(db, "player")  # taken away again, at once
    assert guarded.get("/admin-only").status_code == 403


@pytest.mark.parametrize("headers", [
    {"X-Role": "admin"}, {"X-Admin": "true"}, {"Authorization": "Bearer admin"},
    {"X-Forwarded-User": "admin"}, {"Role": "admin"},
])
def test_nothing_the_caller_sends_can_claim_a_role(guarded, db, headers):
    sign_up(guarded)
    log_in(guarded)

    assert guarded.get("/admin-only", headers=headers).status_code == 403  # a player, still
    assert guarded.fresh().get("/admin-only", headers=headers).status_code == 401  # nobody, still


def test_an_extra_cookie_cannot_claim_a_role_and_a_made_up_session_is_nobody(guarded, db):
    sign_up(guarded)
    log_in(guarded)
    session = guarded.cookies.get("mx_session")

    extra = guarded.get("/admin-only", headers={
        "Cookie": f"mx_session={session}; role=admin; is_admin=1; admin=true"})
    made_up = guarded.get("/admin-only", headers={"Cookie": "mx_session=admin; role=admin"})

    assert extra.status_code == 403
    assert made_up.status_code == 401


def test_an_admin_who_is_disabled_or_logged_out_is_refused(guarded, db):
    sign_up(guarded)
    set_role(db, "admin")
    log_in(guarded)
    assert guarded.get("/admin-only").status_code == 200

    db.execute("UPDATE accounts.users SET disabled_at = now()")
    assert guarded.get("/admin-only").status_code == 401

    db.execute("UPDATE accounts.users SET disabled_at = NULL")
    guarded.post("/auth/logout")
    assert guarded.get("/admin-only").status_code == 401


@pytest.mark.parametrize("roles", [(), ("root",), ("admin", "owner"), ("Admin",)])
def test_asking_for_a_role_that_does_not_exist_is_a_mistake_found_at_start_up(roles):
    with pytest.raises(ValueError):
        require_role(*roles)


# --- Nothing in the API can change a role ----------------------------------


def role_properties(schema, found):
    """Every schema in the API description that has a field called role, with its allowed values."""
    for name, definition in schema.get("components", {}).get("schemas", {}).items():
        if "role" in definition.get("properties", {}):
            found[name] = definition["properties"]["role"].get("enum")
    return found


def test_the_only_request_that_takes_a_role_allows_scout_and_player_only():
    found = role_properties(app.openapi(), {})

    assert found["RegisterRequest"] == ["scout", "player"]
    # Everything else with a role is something we send back, never something we accept.
    requests = {name for name in found if name.endswith("Request")}
    assert requests == {"RegisterRequest"}


def test_no_path_in_the_api_is_about_roles_or_admins():
    paths = [path for path in app.openapi()["paths"]]

    assert not [p for p in paths if re.search(r"role|admin|promote|permission", p, re.I)]


@pytest.mark.parametrize("method", ["put", "patch", "delete"])
def test_nothing_in_the_account_api_can_be_changed_by_put_patch_or_delete(method):
    for path, operations in app.openapi()["paths"].items():
        if path.startswith("/auth"):
            assert method not in operations, path


def test_only_the_owners_command_line_tool_writes_a_role():
    """A tripwire: if code outside app/cli.py ever writes the role column, this fails
    and someone must decide whether that was meant."""
    offenders = [
        path.relative_to(APP_FOLDER).as_posix()
        for path in sorted(APP_FOLDER.rglob("*.py"))
        if "set role" in re.sub(r"\s+", " ", path.read_text(encoding="utf-8")).lower()
    ]

    assert offenders == ["cli.py"]


def test_signing_up_cannot_make_an_admin(client, db):
    for role in ("admin", "Admin", "root"):
        assert sign_up(client, role=role).status_code == 422
    assert db.execute("SELECT count(*) FROM accounts.users").fetchone() == (0,)
