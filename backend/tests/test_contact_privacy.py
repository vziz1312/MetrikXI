"""A shared contact is read in one place and appears nowhere else.

Every person here is invented. The API tests run only against metrikxi_test.
"""

import ast
import logging
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from auth_helpers import new_browser
from request_helpers import scout, send
from talent_helpers import browser_for, make_talent, user_id

from app import cli
from app.repositories import accounts
from app.security import COOKIE_NAME
from app.services import auth

BACKEND = Path(__file__).resolve().parents[1]
ONLY = "app/talents/request_contact_repository.py"
TABLE = "request_contacts"

# Distinctive enough that finding one anywhere means it came from the table.
SECRETS = [
    {"kind": "email", "value": "zzsecret.mail@example.com"},
    {"kind": "phone", "value": "+216 99 888 777"},
    {"kind": "link", "value": "https://zzsecret.example/link"},
]


def python_files():
    for folder in ("app", "scripts"):
        yield from sorted((BACKEND / folder).rglob("*.py"))


def test_the_contact_table_is_named_in_exactly_one_file():
    found = [p.relative_to(BACKEND).as_posix() for p in python_files() if TABLE in p.read_text(encoding="utf-8")]

    assert found == [ONLY]


def parsed(path):
    return ast.parse((BACKEND / path).read_text(encoding="utf-8"))


def functions_using(tree, name):
    return [
        function.name for function in ast.walk(tree) if isinstance(function, ast.FunctionDef)
        if any(getattr(node, "id", getattr(node, "attr", None)) == name
               for node in ast.walk(function))
    ]


def test_in_that_file_exactly_one_statement_selects_a_value_and_one_function_runs_it():
    tree = parsed(ONLY)
    selecting = [
        node.value for node in ast.walk(tree)
        if isinstance(node, ast.Constant) and isinstance(node.value, str)
        and "SELECT" in node.value and ("value" in node.value or "*" in node.value)
    ]

    assert selecting == ["SELECT c.kind, c.value "]  # shared_kinds selects the kind alone
    assert functions_using(tree, "_VALUES") == ["read_contact"]


def test_the_one_function_serves_only_the_scouts_detail():
    """No route, tool or command reads a value but the scout's own request."""
    used_by = {
        path.relative_to(BACKEND).as_posix(): functions_using(parsed(path), "read_contact")
        for path in python_files()
    }

    assert {path: names for path, names in used_by.items() if names} == {
        "app/talents/request_router.py": ["my_sent_request"]}


def test_no_other_file_calls_it_but_the_scout_detail():
    callers = [
        p.relative_to(BACKEND).as_posix() for p in python_files()
        if "read_contact(" in p.read_text(encoding="utf-8")
    ]

    assert callers == [ONLY, "app/talents/request_router.py"]


def session_for(db, email):
    token = uuid4().hex
    accounts.create_session(db, token_hash=auth.hash_token(token), user_id=user_id(db, email),
                            lifetime=timedelta(days=1))
    browser = new_browser()
    browser.cookies.set(COOKIE_NAME, token)
    return browser


def dump_of_every_table_but_one(db):
    tables = db.execute(
        "SELECT table_schema || '.' || table_name FROM information_schema.tables "
        "WHERE table_schema IN ('accounts', 'talents') AND table_name <> %s", (TABLE,)
    ).fetchall()
    return "".join(str(db.execute(f"SELECT * FROM {name}").fetchall()) for (name,) in tables)


def assert_no_secret(text, where):
    for item in SECRETS:
        assert item["value"] not in text, where
    assert "zzsecret" not in text and "99 888 777" not in text, where


def test_a_shared_contact_appears_nowhere_but_the_scouts_detail(db, client, mailbox, caplog,
                                                                capsys, monkeypatch):
    caplog.set_level(logging.DEBUG)
    public_id = make_talent(db, "Ziad H.", email="ziad.owner@example.com", position="LW",
                            pace=80, passing=70, finishing=60)
    player = session_for(db, "ziad.owner@example.com")
    sender = scout(db, email="sami@example.com")[0]
    request_id = send(sender, public_id).json()["request_id"]
    assert player.post(f"/talents/me/requests/{request_id}/accept", json={}).status_code == 200
    assert player.put(f"/talents/me/requests/{request_id}/contact",
                      json={"items": SECRETS}).status_code == 200

    # A report of the profile, which copies what is public about it.
    reporter = browser_for(db, "player")
    assert reporter.post(f"/talents/{public_id}/reports",
                         json={"note": "Invented complaint."}).status_code == 202
    admin = browser_for(db, "admin")

    # Every other thing there is to read, by everyone who is around.
    answers = {
        "the player's inbox": player.get("/talents/me/requests"),
        "the player's profile": player.get("/talents/me"),
        "the player's account": player.get("/auth/me"),
        "the scout's list": sender.get("/scout/requests"),
        "the scout's account": sender.get("/auth/me"),
        "the public list": sender.get("/talents"),
        "a name search": sender.get("/talents", params={"q": "Ziad"}),
        "the public profile": sender.get(f"/talents/{public_id}"),
        "the profile for an admin": admin.get(f"/talents/{public_id}"),
        "the twins": sender.get(f"/talents/{public_id}/twins"),
        "another scout": scout(db)[0].get(f"/scout/requests/{request_id}"),
        "an admin": admin.get(f"/scout/requests/{request_id}"),
        "a signed-out visitor": client.get(f"/talents/{public_id}"),
        "a second request": send(sender, public_id),
        "a refused replacement": player.put(
            f"/talents/me/requests/{request_id}/contact",
            json={"items": SECRETS + SECRETS[:1]}),
    }
    for where, response in answers.items():
        assert_no_secret(response.text, where)

    # The owner's tool: what it prints and what it logs.
    monkeypatch.setattr("builtins.input", lambda prompt: "sami@example.com")
    number = db.execute("SELECT request_id FROM talents.contact_requests").fetchone()[0]
    for lines in (cli.list_reports(db), cli.show_report(db, 1), cli.list_requests(db),
                  cli.list_requests(db, "sami@example.com"),
                  cli.list_requests(db, "ziad.owner@example.com"), cli.show_request(db, number)):
        print("\n".join(lines))
    cli.unverify_scout(db, "sami@example.com")
    print(cli.verify_scout(db, "sami@example.com"))
    print("\n".join(cli.show_log(db)))
    printed = capsys.readouterr()
    assert "Invented complaint." in printed.out  # the commands really ran
    assert "Shared:   email, phone, link" in printed.out
    assert_no_secret(printed.out + printed.err, "the owner's tool")

    assert_no_secret(dump_of_every_table_but_one(db), "another table, admin_log included")
    assert_no_secret(caplog.text, "the logs")
    assert_no_secret(str(mailbox.__dict__), "an email")

    # And it is there for the one person it was shared with.
    assert sender.get(f"/scout/requests/{request_id}").json()["contact"] == SECRETS


@pytest.mark.parametrize("value", ["zzsecret.not-an-address", "http://zzsecret.example"])
def test_a_refused_value_is_not_logged_or_repeated(db, client, caplog, value):
    caplog.set_level(logging.DEBUG)
    public_id = make_talent(db, email="ziad.owner@example.com")
    player = session_for(db, "ziad.owner@example.com")

    for kind in ("email", "link"):
        response = player.put(f"/talents/me/requests/{public_id}/contact",
                              json={"items": [{"kind": kind, "value": value}]})
        assert "zzsecret" not in response.text

    assert "zzsecret" not in caplog.text
