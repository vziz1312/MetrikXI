"""Deleting an account takes its contact requests, shared contacts and reports.

Real accounts, through the API and the owner's tool. Every person here is
invented. These tests need the local database and run only against metrikxi_test.
"""

import pytest
from auth_helpers import GOOD, log_in, new_browser, sign_up
from request_helpers import send
from talent_helpers import user_id

from app import cli

SHARED = [{"kind": "email", "value": "zzsecret.mail@example.com"}]
MESSAGE = "Message from the scout."
REPORT = "Words of the report."


def person(db, email, role):
    browser = new_browser()
    assert sign_up(browser, email=email, role=role).status_code == 202
    assert log_in(browser, email).status_code == 200
    db.execute("UPDATE accounts.users SET email_verified_at = now(), "
               "scout_verified_at = CASE WHEN role = 'scout' THEN now() END WHERE email = %s",
               (email,))
    return browser


def player(db, email):
    """A signed-in player with a published profile: (browser, public_id)."""
    browser = person(db, email, "player")
    public_id = db.execute(
        "INSERT INTO talents.profiles (user_id, display_name, position, strong_foot, city, "
        "country, status, published_at) VALUES (%s, 'Invented P.', 'CM', 'left', 'Tunis', 'TN', "
        "'published', now()) RETURNING public_id", (user_id(db, email),)).fetchone()[0]
    return browser, str(public_id)


def request(scout, public_id):
    response = send(scout, public_id, MESSAGE)
    assert response.status_code == 201
    return response.json()["request_id"]


def share(player_browser, request_id):
    url = f"/talents/me/requests/{request_id}"
    assert player_browser.post(f"{url}/accept", json={}).status_code == 200
    assert player_browser.put(f"{url}/contact", json={"items": SHARED}).status_code == 200


@pytest.fixture
def world(client, db):
    """Ziad and Lina are players, Sami and Rim scouts.

    Sami to Ziad: accepted, contact shared. Sami to Lina: reported.
    Rim to Ziad: accepted, contact shared.
    """
    ziad, ziad_profile = player(db, "ziad@example.com")
    lina, lina_profile = player(db, "lina@example.com")
    sami = person(db, "sami@example.com", "scout")
    rim = person(db, "rim@example.com", "scout")
    ids = {
        "sami-ziad": request(sami, ziad_profile),
        "sami-lina": request(sami, lina_profile),
        "rim-ziad": request(rim, ziad_profile),
    }
    share(ziad, ids["sami-ziad"])
    share(ziad, ids["rim-ziad"])
    assert lina.post(f"/talents/me/requests/{ids['sami-lina']}/report",
                     json={"note": REPORT}).status_code == 202
    return {"ziad@example.com": ziad, "lina@example.com": lina, "sami@example.com": sami,
            "rim@example.com": rim, "ids": ids}


def left(db, world):
    """What is in the three tables, by the names of the requests."""
    names = {request_id: name for name, request_id in world["ids"].items()}

    def names_in(table):
        join = "" if table == "contact_requests" else (
            f"JOIN talents.{table} t ON t.request_id = r.request_id")
        rows = db.execute(f"SELECT r.public_id FROM talents.contact_requests r {join}")
        return sorted(names[str(row[0])] for row in rows)

    totals = tuple(
        db.execute(f"SELECT count(*) FROM talents.{table}").fetchone()[0]
        for table in ("contact_requests", "request_contacts", "request_reports"))
    found = tuple(names_in(t) for t in ("contact_requests", "request_contacts", "request_reports"))
    assert totals == tuple(len(f) for f in found)  # no row points at nothing
    return found


def by_themself(db, world, email, monkeypatch):
    response = world[email].post("/auth/me/delete", json={"password": GOOD})
    assert response.status_code == 204


def by_the_owner(db, world, email, monkeypatch):
    monkeypatch.setattr("builtins.input", lambda prompt: email)
    cli.delete_account(db, email)


HOW = [by_themself, by_the_owner]


def test_before_anything_is_deleted(db, world):
    assert left(db, world) == (
        ["rim-ziad", "sami-lina", "sami-ziad"], ["rim-ziad", "sami-ziad"], ["sami-lina"])


@pytest.mark.parametrize("how", HOW)
def test_deleting_the_player(db, world, how, monkeypatch):
    how(db, world, "ziad@example.com", monkeypatch)

    assert left(db, world) == (["sami-lina"], [], ["sami-lina"])
    for email, expected in (("sami@example.com", ["sami-lina"]), ("rim@example.com", [])):
        response = world[email].get("/scout/requests")
        assert [i["request_id"] for i in response.json()["items"]] == [
            world["ids"][name] for name in expected]
        assert SHARED[0]["value"] not in response.text
    assert world["rim@example.com"].get(
        f"/scout/requests/{world['ids']['rim-ziad']}").status_code == 404


@pytest.mark.parametrize("how", HOW)
def test_deleting_the_scout(db, world, how, monkeypatch):
    how(db, world, "sami@example.com", monkeypatch)

    assert left(db, world) == (["rim-ziad"], ["rim-ziad"], [])
    [item] = world["ziad@example.com"].get("/talents/me/requests").json()["items"]
    assert (item["request_id"], item["has_contact"]) == (world["ids"]["rim-ziad"], True)
    assert world["lina@example.com"].get("/talents/me/requests").json()["items"] == []


@pytest.mark.parametrize("email", ["ziad@example.com", "sami@example.com"])
def test_the_deletion_email_says_nothing_about_requests(db, world, mailbox, email, monkeypatch):
    mailbox.outbox.clear()

    by_themself(db, world, email, monkeypatch)

    [mail] = mailbox.outbox  # to the person who left, and nobody else
    assert (mail.to, mail.subject) == (email, "Your MetrikXI account was deleted")
    said = f"{mail.subject}\n{mail.body}".lower()
    for word in ("request", "contact", "scout", "report", "shared", "zzsecret", "invented"):
        assert word not in said, word


@pytest.mark.parametrize("email", ["ziad@example.com", "sami@example.com"])
def test_nothing_of_them_stays_in_the_database(db, world, email, monkeypatch):
    number = user_id(db, email)
    cli.show_request(db, db.execute(
        "SELECT request_id FROM talents.contact_requests WHERE public_id = %s",
        (world["ids"]["sami-ziad"],)).fetchone()[0])

    by_themself(db, world, email, monkeypatch)

    tables = db.execute(
        "SELECT table_schema || '.' || table_name FROM information_schema.tables "
        "WHERE table_schema IN ('accounts', 'talents')").fetchall()
    everything = "".join(str(db.execute(f"SELECT * FROM {name}").fetchall()) for (name,) in tables)
    assert email not in everything
    # The line about the request stays, with the scout's number and no address.
    [(who, address)] = db.execute(
        "SELECT user_id, email FROM accounts.admin_log WHERE action = 'show_request'").fetchall()
    if email == "sami@example.com":
        assert (who, address) == (number, None)
    else:
        assert address == "sami@example.com"  # the scout is still there
