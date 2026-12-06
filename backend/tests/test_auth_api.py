"""Sign-up, log-in, log-out and /auth/me. Every person here is invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import json
from datetime import date

import pytest
from argon2 import PasswordHasher
from conftest import TEST_DATABASE, require_test_database
from fastapi.testclient import TestClient

from app import database
from app.main import app
from app.routers.auth import CHECK_YOUR_EMAIL
from app.services import auth, passwords

ORIGIN = "http://localhost:4200"
TODAY = date(2030, 6, 15)
GOOD = "kV9#xQ2$pL-fish"
OTHER = "Zq7!other-phrase"
WEAK_HASHER = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
WRONG_LOGIN = {"detail": "Wrong email or password."}


@pytest.fixture
def client(migrated, monkeypatch):
    monkeypatch.setenv("COOKIE_SECURE", "false")  # the test client talks plain http
    monkeypatch.setenv("ALLOWED_ORIGINS", ORIGIN)
    monkeypatch.setattr(auth, "today", lambda: TODAY)

    def test_connection():
        with database.connect(TEST_DATABASE) as connection:
            require_test_database(connection)
            yield connection

    app.dependency_overrides[database.get_write_connection] = test_connection
    yield TestClient(app, headers={"Origin": ORIGIN})
    app.dependency_overrides.clear()


def new_browser():
    """Another browser: its own cookies."""
    return TestClient(app, headers={"Origin": ORIGIN})


def sign_up(client, **changes):
    body = {
        "email": "ana@example.com", "password": GOOD, "role": "player",
        "display_name": "Ana Invented", "date_of_birth": "1990-01-01",
    }
    body.update(changes)
    return client.post("/auth/register", json=body)


def log_in(client, email="ana@example.com", password=GOOD):
    return client.post("/auth/login", json={"email": email, "password": password})


def count(db, table="users"):
    return db.execute(f"SELECT count(*) FROM accounts.{table}").fetchone()[0]


def session_hashes(db):
    return [bytes(row[0]) for row in db.execute("SELECT token_hash FROM accounts.sessions")]


def signed_in(client, db):
    assert sign_up(client).status_code == 202
    assert log_in(client).status_code == 200
    return client.cookies.get("mx_session")


# --- Sign-up ---------------------------------------------------------------


def test_sign_up_creates_an_account_and_says_nothing_else(client, db):
    response = sign_up(client)

    assert response.status_code == 202
    assert response.json() == {"message": CHECK_YOUR_EMAIL}
    assert "set-cookie" not in response.headers  # nobody is logged in by signing up
    for private in ("ana@example.com", "1990", "argon2", GOOD):
        assert private not in response.text
    row = db.execute(
        "SELECT email, role, display_name, date_of_birth, password_hash, email_verified_at, "
        "disabled_at FROM accounts.users"
    ).fetchone()
    assert row[:4] == ("ana@example.com", "player", "Ana Invented", date(1990, 1, 1))
    assert row[4].startswith("$argon2id$") and GOOD not in row[4]
    assert row[5:] == (None, None)


def test_the_email_is_stored_trimmed_and_in_lower_case(client, db):
    assert sign_up(client, email="  Ana@Example.COM ", display_name="  Ana  ").status_code == 202

    assert db.execute("SELECT email, display_name FROM accounts.users").fetchone() == (
        "ana@example.com", "Ana")


@pytest.mark.parametrize("role", ["scout", "player"])
def test_a_person_can_sign_up_as_a_scout_or_a_player(client, db, role):
    assert sign_up(client, role=role).status_code == 202
    assert db.execute("SELECT role FROM accounts.users").fetchone() == (role,)


@pytest.mark.parametrize("role", ["admin", "Admin", "ADMIN", "owner", "", None, ["admin"], 1])
def test_nobody_can_sign_up_as_an_admin_or_anything_else(client, db, role):
    response = sign_up(client, role=role)

    assert response.status_code == 422
    assert count(db) == 0


def test_a_missing_role_is_refused(client, db):
    body = {"email": "ana@example.com", "password": GOOD, "display_name": "Ana",
            "date_of_birth": "1990-01-01"}

    assert client.post("/auth/register", json=body).status_code == 422
    assert count(db) == 0


@pytest.mark.parametrize("extra", [
    {"is_admin": True},
    {"admin": "yes"},
    {"user_id": 1},
    {"email_verified_at": "2030-01-01T00:00:00Z"},
    {"disabled_at": None},
])
def test_an_extra_field_is_refused(client, db, extra):
    assert sign_up(client, **extra).status_code == 422
    assert count(db) == 0


@pytest.mark.parametrize("born, allowed", [
    ("2012-06-15", True),  # 18 today
    ("2012-06-16", False),  # 18 tomorrow
    ("2015-01-01", False),
    ("2030-06-16", False),  # not born yet
    ("1909-06-15", False),  # 121
])
def test_only_adults_can_sign_up(client, db, born, allowed):
    response = sign_up(client, date_of_birth=born)

    assert response.status_code == (202 if allowed else 422)
    assert count(db) == (1 if allowed else 0)  # nothing is kept about a refusal
    if not allowed:
        assert response.json()["detail"][0]["loc"] == ["body", "date_of_birth"]
        assert born not in response.text


@pytest.mark.parametrize("born", [
    20000101, "2000-13-01", "2000-02-30", "01/01/2000", "1990-01-01T00:00:00",
    "１９９０-01-01", " 1990-01-01", "1990-01-01\n", "yesterday", "", None, True,
])
def test_a_date_of_birth_must_be_a_real_iso_date(client, db, born):
    assert sign_up(client, date_of_birth=born).status_code == 422
    assert count(db) == 0


@pytest.mark.parametrize("password, reason", [
    ("short", "at least 10"),
    ("1234567890", "too common"),
    ("ana@example.com", "different from your email"),
    ("ANA@Example.com", "different from your email"),
    ("kV9#" * 33, "at most 128"),
])
def test_a_weak_password_is_refused_with_a_reason(client, db, password, reason):
    response = sign_up(client, password=password)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert reason in response.json()["detail"][0]["msg"]
    assert count(db) == 0


def test_a_huge_password_is_cut_off_before_any_hashing(client, db, monkeypatch):
    monkeypatch.setattr(passwords, "hash_password", pytest.fail)

    assert sign_up(client, password="x" * 5000).status_code == 422


@pytest.mark.parametrize("email", [
    "", "ana", "ana@", "ana@example", "añá@example.com", "ana@exämple.com", "a b@example.com",
    "a" * 250 + "@example.com", "ana@example.com\x00", 5, None,
])
def test_a_bad_email_is_refused(client, db, email):
    assert sign_up(client, email=email).status_code == 422
    assert count(db) == 0


@pytest.mark.parametrize("name", ["", "   ", "x" * 81, "bad\x00name", "bad\nname", 5, None])
def test_a_bad_display_name_is_refused(client, db, name):
    assert sign_up(client, display_name=name).status_code == 422
    assert count(db) == 0


def test_every_problem_is_reported_at_once(client, db):
    response = sign_up(client, email="nope", password="short", date_of_birth="2015-01-01")

    fields = [problem["loc"][1] for problem in response.json()["detail"]]
    assert fields == ["email", "password", "date_of_birth"]


def test_an_address_that_is_taken_gets_the_same_reply_and_nothing_changes(client, db, monkeypatch):
    hashed = []
    real = passwords.hash_password
    monkeypatch.setattr(passwords, "hash_password", lambda p: hashed.append(1) or real(p))
    first = sign_up(client)
    before = db.execute("SELECT xmin::text, * FROM accounts.users").fetchall()

    second = sign_up(client, email=" ANA@example.com ", password=OTHER, role="scout",
                     display_name="Someone Else")

    assert (second.status_code, second.json()) == (first.status_code, first.json())
    assert "set-cookie" not in second.headers
    assert db.execute("SELECT xmin::text, * FROM accounts.users").fetchall() == before
    assert len(hashed) == 2  # the same work was done both times
    assert passwords.verify_password(GOOD, db.execute(
        "SELECT password_hash FROM accounts.users").fetchone()[0])


# --- The 422 never repeats what was sent -----------------------------------


def test_a_422_never_repeats_a_password_or_any_other_value(client, db):
    secrets_sent = ["hunter2-in-password", "sneaky-extra-value", "no-such-date-here"]
    response = client.post("/auth/register", json={
        "email": "ana@example.com", "password": secrets_sent[0], "role": "player",
        "display_name": "Ana", "date_of_birth": secrets_sent[2], "sneaky": secrets_sent[1],
    })

    assert response.status_code == 422
    for secret in secrets_sent:
        assert secret not in response.text
    for problem in response.json()["detail"]:
        assert set(problem) == {"loc", "msg", "type"}


def test_a_422_on_login_does_not_repeat_the_password_either(client, db):
    response = client.post("/auth/login", json={"email": "ana@example.com",
                                                "password": "login-secret-xyz", "extra": 1})

    assert response.status_code == 422
    assert "login-secret-xyz" not in response.text


def test_broken_json_is_a_422_without_the_text(client, db):
    response = client.post("/auth/login", content='{"password": "broken-secret-xyz"',
                           headers={"Content-Type": "application/json"})

    assert response.status_code == 422
    assert "broken-secret-xyz" not in response.text


# --- Origin, JSON only, size -----------------------------------------------


@pytest.mark.parametrize("origin", [None, "", "null", "https://evil.example",
                                    "http://localhost:4201", "http://localhost:4200.evil.example"])
def test_a_change_from_another_origin_is_refused(client, db, origin):
    headers = {} if origin is None else {"Origin": origin}
    browser = TestClient(app)  # no Origin unless given
    body = {"email": "ana@example.com", "password": GOOD, "role": "player",
            "display_name": "Ana", "date_of_birth": "1990-01-01"}

    for url, payload in [("/auth/register", body), ("/auth/login", body), ("/auth/logout", None)]:
        response = browser.post(url, json=payload, headers=headers)
        assert response.status_code == 403, url
        assert response.json() == {"detail": "Origin not allowed."}
    assert count(db) == 0


def test_a_read_needs_no_origin(client, db):
    assert TestClient(app).get("/auth/me").status_code == 401  # signed out, not forbidden


@pytest.mark.parametrize("headers, content", [
    ({"Content-Type": "application/x-www-form-urlencoded"},
     "email=ana%40example.com&password=kV9%23xQ2%24pL-fish&role=player"),
    ({"Content-Type": "text/plain"}, json.dumps({
        "email": "ana@example.com", "password": GOOD, "role": "player",
        "display_name": "Ana", "date_of_birth": "1990-01-01"})),
    ({}, "not json"),
])
def test_only_json_is_accepted(client, db, headers, content):
    response = client.post("/auth/register", content=content, headers=headers)

    assert response.status_code == 415
    assert count(db) == 0


def test_a_huge_body_is_refused(client, db):
    response = client.post("/auth/register", json={"display_name": "x" * 20_000})

    assert response.status_code == 413
    assert count(db) == 0


# --- Log-in ----------------------------------------------------------------


def test_logging_in_starts_a_session(client, db):
    sign_up(client)
    response = log_in(client)

    assert response.status_code == 200
    assert response.json() == {"display_name": "Ana Invented", "role": "player",
                               "email_verified": False}
    assert response.headers["cache-control"] == "no-store"
    token = client.cookies.get("mx_session")
    assert auth.hash_token(token) in session_hashes(db)
    assert token.encode() not in b"".join(session_hashes(db))  # only the hash is stored
    assert db.execute("SELECT last_login_at IS NOT NULL FROM accounts.users").fetchone() == (True,)
    lifetime = db.execute(
        "SELECT expires_at - created_at FROM accounts.sessions").fetchone()[0]
    assert lifetime == auth.ABSOLUTE_LIMIT


def test_the_cookie_is_hidden_from_scripts_and_not_sent_across_sites(client, db):
    sign_up(client)
    cookie = log_in(client).headers["set-cookie"].lower()

    assert cookie.startswith("mx_session=")
    for part in ("httponly", "samesite=lax", "path=/", f"max-age={30 * 24 * 3600}"):
        assert part in cookie
    assert "secure" not in cookie  # this test run is plain http


def test_the_cookie_is_marked_secure_for_https(client, db, monkeypatch):
    monkeypatch.setenv("COOKIE_SECURE", "true")  # the default; see test_auth_service.py
    sign_up(client)

    assert "; secure" in log_in(client).headers["set-cookie"].lower()


@pytest.mark.parametrize("email, password", [
    ("ana@example.com", "wrong-password-1"),
    ("nobody@example.com", GOOD),
    ("not an email", GOOD),
    ("añá@example.com", GOOD),
    ("", GOOD),
    ("ana@example.com", "x" * 500),
])
def test_a_failed_login_never_says_why(client, db, email, password):
    sign_up(client)

    response = log_in(client, email, password)

    assert (response.status_code, response.json()) == (401, WRONG_LOGIN)
    assert "set-cookie" not in response.headers
    assert count(db, "sessions") == 0


def test_the_email_is_not_case_sensitive_at_login(client, db):
    sign_up(client)

    assert log_in(client, email=" ANA@Example.com ").status_code == 200


def test_a_disabled_account_cannot_log_in_and_gets_the_same_answer(client, db):
    sign_up(client)
    db.execute("UPDATE accounts.users SET disabled_at = now()")

    response = log_in(client)

    assert (response.status_code, response.json()) == (401, WRONG_LOGIN)


def test_an_unknown_email_costs_the_same_as_a_wrong_password(client, db, counting):
    sign_up(client)
    counting.checks = 0

    log_in(client, password="wrong-password-1")
    after_wrong_password = counting.checks
    log_in(client, email="nobody@example.com")

    assert after_wrong_password == 1
    assert counting.checks == 2


def test_every_login_gets_a_fresh_token(client, db):
    sign_up(client)
    log_in(client)
    first = client.cookies.get("mx_session")

    log_in(client)  # the same browser, still holding the first token
    second = client.cookies.get("mx_session")

    assert second != first
    assert session_hashes(db) == [auth.hash_token(second)]  # the old session is gone


def test_logging_in_elsewhere_does_not_end_the_other_session(client, db):
    sign_up(client)
    log_in(client)
    other = new_browser()

    log_in(other)

    assert len(session_hashes(db)) == 2
    assert other.get("/auth/me").status_code == client.get("/auth/me").status_code == 200


def test_a_token_from_before_a_login_is_not_adopted(client, db):
    sign_up(client)
    chosen = "attacker-chosen-token-value-0123456789abcdefghijk"

    response = client.post("/auth/login", json={"email": "ana@example.com", "password": GOOD},
                           headers={"Cookie": f"mx_session={chosen}"})

    assert response.status_code == 200
    assert client.cookies.get("mx_session") != chosen
    assert auth.hash_token(chosen) not in session_hashes(db)


def test_an_older_password_hash_is_replaced_at_login(client, db):
    sign_up(client)
    db.execute("UPDATE accounts.users SET password_hash = %s", (WEAK_HASHER.hash(GOOD),))

    assert log_in(client).status_code == 200

    stored = db.execute("SELECT password_hash FROM accounts.users").fetchone()[0]
    assert stored.startswith("$argon2id$v=19$m=65536,t=3,p=4$")
    assert passwords.verify_password(GOOD, stored)


def test_old_unusable_sessions_are_tidied_up_at_login(client, db):
    sign_up(client)
    log_in(client)
    db.execute("UPDATE accounts.sessions SET expires_at = now() - interval '1 day'")
    other = new_browser()

    log_in(other)

    assert session_hashes(db) == [auth.hash_token(other.cookies.get("mx_session"))]


# --- /auth/me --------------------------------------------------------------


def test_me_says_who_is_signed_in(client, db):
    signed_in(client, db)

    response = client.get("/auth/me")

    assert response.status_code == 200
    assert response.json() == {"display_name": "Ana Invented", "role": "player",
                               "email_verified": False, "email": "ana@example.com"}
    assert response.headers["cache-control"] == "no-store"
    for private in ("1990", "argon2", "password", "date_of_birth", "user_id"):
        assert private not in response.text


def test_the_email_address_is_sent_by_me_and_nowhere_else(client, db):
    sent = [sign_up(client).text, sign_up(client).text,  # the second: address already taken
            sign_up(client, email="b@example.com", password="short").text,  # refused
            log_in(client).text, log_in(client, password="wrong-password-1").text,
            client.post("/auth/logout").text,
            client.get("/auth/me").text]  # signed out now

    assert all("example.com" not in text for text in sent)
    log_in(client)
    assert client.get("/auth/me").json()["email"] == "ana@example.com"


def test_me_shows_a_verified_email(client, db):
    signed_in(client, db)
    db.execute("UPDATE accounts.users SET email_verified_at = now()")

    assert client.get("/auth/me").json()["email_verified"] is True


@pytest.mark.parametrize("cookie", [None, "", "garbage", "x" * 5000, "a=b; mx_session="])
def test_me_needs_a_valid_session(client, db, cookie):
    headers = {} if cookie is None else {"Cookie": f"mx_session={cookie}"}

    response = TestClient(app).get("/auth/me", headers=headers)

    assert (response.status_code, response.json()) == (401, {"detail": "Not signed in."})


def test_a_session_unused_for_a_week_ends(client, db):
    signed_in(client, db)
    db.execute("UPDATE accounts.sessions SET last_seen_at = now() - interval '7 days 1 minute'")

    assert client.get("/auth/me").status_code == 401


def test_using_a_session_keeps_it_going(client, db):
    signed_in(client, db)
    db.execute("UPDATE accounts.sessions SET last_seen_at = now() - interval '6 days'")

    assert client.get("/auth/me").status_code == 200

    idle = db.execute("SELECT now() - last_seen_at FROM accounts.sessions").fetchone()[0]
    assert idle.total_seconds() < 60


def test_no_session_lasts_more_than_thirty_days(client, db):
    signed_in(client, db)
    db.execute("UPDATE accounts.sessions SET created_at = now() - interval '30 days', "
               "expires_at = now() - interval '1 minute'")

    assert client.get("/auth/me").status_code == 401  # even though it was used a moment ago


def test_a_disabled_account_loses_its_session(client, db):
    signed_in(client, db)
    db.execute("UPDATE accounts.users SET disabled_at = now()")

    assert client.get("/auth/me").status_code == 401


# --- Log-out ---------------------------------------------------------------


def test_logging_out_ends_the_session_on_the_server(client, db):
    token = signed_in(client, db)

    response = client.post("/auth/logout")

    assert response.status_code == 204 and response.content == b""
    assert "max-age=0" in response.headers["set-cookie"].lower()
    assert session_hashes(db) == []
    # Even a copy of the token, kept by someone else, no longer works.
    stolen = TestClient(app).get("/auth/me", headers={"Cookie": f"mx_session={token}"})
    assert stolen.status_code == 401
    assert client.get("/auth/me").status_code == 401


def test_logging_out_only_ends_this_browsers_session(client, db):
    signed_in(client, db)
    other = new_browser()
    log_in(other)

    client.post("/auth/logout")

    assert other.get("/auth/me").status_code == 200
    assert len(session_hashes(db)) == 1


def test_logging_out_when_not_signed_in_is_fine(client, db):
    assert client.post("/auth/logout").status_code == 204
    assert client.post("/auth/logout", headers={"Cookie": "mx_session=garbage"}).status_code == 204


def test_a_logout_from_another_origin_ends_nothing(client, db):
    token = signed_in(client, db)

    response = TestClient(app).post(
        "/auth/logout", headers={"Origin": "https://evil.example", "Cookie": f"mx_session={token}"}
    )

    assert response.status_code == 403
    assert len(session_hashes(db)) == 1


# --- Nothing here weakens the rest -----------------------------------------


def test_the_pro_api_still_needs_no_login(client, db):
    assert TestClient(app).get("/health").status_code == 200


def test_the_pro_api_422_keeps_its_shape_without_the_input(client, db):
    response = TestClient(app).get("/players", params={"page": "oops"})

    assert response.status_code == 422
    assert all(set(problem) == {"loc", "msg", "type"} for problem in response.json()["detail"])
