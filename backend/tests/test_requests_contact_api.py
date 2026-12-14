"""Sharing a contact and reading it: the player's PUT and DELETE, the scout's GETs,
and what the database itself holds to.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

from datetime import timedelta
from uuid import uuid4

import psycopg
import pytest
from auth_helpers import new_browser
from request_helpers import add_request, scout, send, set_signal
from talent_helpers import browser_for, make_talent, user_id

from app.main import app
from app.repositories import accounts
from app.security import COOKIE_NAME
from app.services import auth
from app.talents import request_contact_repository

INBOX = "/talents/me/requests"
SENT = "/scout/requests"
UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
NOT_FOUND = {"detail": "Request not found."}
EMAIL = {"kind": "email", "value": "shared.ziad@example.com"}
PHONE = {"kind": "phone", "value": "+216 55 000 111"}
LINK = {"kind": "link", "value": "https://example.com/shared-ziad"}
ITEMS = [EMAIL, PHONE, LINK]
SENT_KEYS = {"request_id", "talent_name", "reason", "note", "status", "created_at", "has_contact"}


class Pair:
    """A player, a scout, and one request between them."""

    def __init__(self, db, status="accepted"):
        email = f"{uuid4().hex}@example.com"
        self.profile = make_talent(db, "Ziad H.", email=email)
        self.player_id = user_id(db, email)
        token = uuid4().hex
        accounts.create_session(db, token_hash=auth.hash_token(token), user_id=self.player_id,
                                lifetime=timedelta(days=1))
        self.player = new_browser()
        self.player.cookies.set(COOKIE_NAME, token)
        self.scout, self.scout_id = scout(db)
        self.id = send(self.scout, self.profile).json()["request_id"]
        if status in ("accepted", "declined"):
            what = "accept" if status == "accepted" else "decline"
            assert self.player.post(f"{INBOX}/{self.id}/{what}", json={}).status_code == 200

    def share(self, *items):
        return self.player.put(f"{INBOX}/{self.id}/contact", json={"items": list(items or ITEMS)})

    def stop(self, **options):
        return self.player.delete(f"{INBOX}/{self.id}/contact", **options)

    def listed(self):
        response = self.scout.get(SENT)
        assert response.status_code == 200
        [item] = response.json()["items"]
        return item

    def detail(self):
        response = self.scout.get(f"{SENT}/{self.id}")
        assert response.status_code == 200
        return response.json()


@pytest.fixture
def pair(client, db):
    return Pair(db)


def code(response):
    return response.json()["detail"][0]["code"]


def stored(db):
    return db.execute(
        "SELECT slot, kind, value FROM talents.request_contacts ORDER BY request_id, slot"
    ).fetchall()


# --- Sharing -------------------------------------------------------------------


def test_share_read_and_replace(db, pair):
    response = pair.share()

    assert (response.status_code, response.json()) == (200, {"items": ITEMS})
    assert response.headers["cache-control"] == "no-store"
    assert stored(db) == [(1, "email", EMAIL["value"]), (2, "phone", PHONE["value"]),
                          (3, "link", LINK["value"])]
    assert pair.detail()["contact"] == ITEMS
    assert pair.detail()["has_contact"] is True

    note = {"kind": "text", "value": "Ask at the club desk"}
    assert pair.share(note).status_code == 200

    assert stored(db) == [(1, "text", "Ask at the club desk")]
    assert pair.detail()["contact"] == [note]


@pytest.mark.parametrize("items", [[], ITEMS + [EMAIL]])
def test_one_to_three_items(db, pair, items):
    response = pair.player.put(f"{INBOX}/{pair.id}/contact", json={"items": items})

    assert response.status_code == 422
    assert EMAIL["value"] not in response.text
    assert stored(db) == []


@pytest.mark.parametrize("body", [
    {}, {"items": None}, {"items": [{"kind": "fax", "value": "1234567"}]},
    {"items": [{"kind": "email"}]}, {"items": [{"value": "a@example.com"}]},
    {"items": [{**EMAIL, "slot": 1}]}, {"items": [EMAIL], "request_id": 1},
    {"items": [{"kind": "email", "value": 5}]},
])
def test_only_a_list_of_kinds_and_values_is_taken(db, pair, body):
    response = pair.player.put(f"{INBOX}/{pair.id}/contact", json=body)

    assert response.status_code == 422
    assert stored(db) == []


def test_each_bad_value_is_named_by_its_place_and_never_repeated(db, pair):
    pair.share(EMAIL)

    response = pair.share(PHONE, {"kind": "link", "value": "http://secret.example"},
                          {"kind": "email", "value": "secret-not-an-address"})

    assert response.status_code == 422
    assert [(i["loc"], i["code"]) for i in response.json()["detail"]] == [
        (["body", "items", 1, "value"], "invalid_link"),
        (["body", "items", 2, "value"], "invalid_email"),
    ]
    assert "secret" not in response.text
    assert stored(db) == [(1, "email", EMAIL["value"])]  # what was there stays


@pytest.mark.parametrize("status", ["pending", "declined"])
def test_only_an_accepted_request_takes_a_contact(db, client, status):
    pair = Pair(db, status=status)

    response = pair.share()

    assert (response.status_code, code(response)) == (409, "not_accepted")
    assert stored(db) == []


def test_an_expired_request_takes_no_contact(db, pair):
    db.execute("UPDATE talents.contact_requests SET status = 'expired'")

    assert code(pair.share()) == "not_accepted"


def test_every_request_not_in_the_inbox_is_the_identical_404(db, pair):
    other = Pair(db)
    other.share()
    before = stored(db)
    answers = []
    for request_id in (UNKNOWN_ID, other.id, "nonsense", "1"):
        url = f"{INBOX}/{request_id}/contact"
        answers.append(pair.player.put(url, json={"items": [EMAIL]}))
        answers.append(pair.player.delete(url))

    assert {a.status_code for a in answers} == {404}
    assert len({a.content for a in answers}) == 1
    assert answers[0].json() == NOT_FOUND
    assert stored(db) == before


def test_a_scout_who_is_no_longer_shown_is_404_to_the_player_too(db, pair):
    db.execute("UPDATE accounts.users SET scout_verified_at = NULL WHERE user_id = %s",
               (pair.scout_id,))

    assert pair.share().status_code == 404
    assert pair.stop().status_code == 404


# --- Stopping ------------------------------------------------------------------


def test_stopping_removes_access_at_once(db, pair):
    pair.share()
    assert pair.detail()["contact"] == ITEMS

    response = pair.stop()

    assert (response.status_code, response.content) == (204, b"")
    assert stored(db) == []  # deleted, not marked
    assert pair.detail()["contact"] is None
    assert pair.detail()["has_contact"] is False
    assert pair.listed()["has_contact"] is False
    assert pair.detail()["status"] == "accepted"
    assert pair.share().status_code == 200  # they may share again
    assert pair.detail()["contact"] == ITEMS


def test_stopping_with_nothing_shared_is_the_same_answer(db, client):
    for status in ("pending", "accepted", "declined"):
        assert Pair(db, status=status).stop().status_code == 204, status


def test_stopping_is_refused_from_another_site(db, pair):
    pair.share()

    assert pair.stop(headers={"Origin": "https://evil.example"}).status_code == 403
    assert len(stored(db)) == 3


# --- Who may share -------------------------------------------------------------


def test_only_the_player_may_share_or_stop(db, pair):
    pair.share()
    url = f"{INBOX}/{pair.id}/contact"

    assert new_browser().put(url, json={"items": [EMAIL]}).status_code == 401
    assert new_browser().delete(url).status_code == 401
    for browser in (pair.scout, browser_for(db, "admin")):
        assert browser.put(url, json={"items": [EMAIL]}).status_code == 403
        assert browser.delete(url).status_code == 403
    assert len(stored(db)) == 3


def test_sharing_and_stopping_use_the_talent_action_limit(db, clock, pair):
    # Accepting it was the first of the sixty.
    for number in range(59):
        response = pair.share(EMAIL) if number % 2 else pair.stop()
        assert response.status_code in (200, 204), number

    for response in (pair.share(EMAIL), pair.stop(),
                     pair.player.post(f"{INBOX}/{pair.id}/decline", json={})):
        assert (response.status_code, response.json()) == (
            429, {"detail": "Too many attempts. Try again later."})
    clock.advance(hours=1)
    assert pair.stop().status_code == 204


# --- The scout's list and detail -------------------------------------------------


def test_the_list_says_that_a_contact_is_there_and_never_what(db, pair):
    pair.share()

    response = pair.scout.get(SENT)

    [item] = response.json()["items"]
    assert set(item) == SENT_KEYS
    assert (item["request_id"], item["talent_name"], item["status"], item["has_contact"]) == (
        pair.id, "Ziad H.", "accepted", True)
    for value in (EMAIL["value"], PHONE["value"], LINK["value"]):
        assert value not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex"


def test_the_detail_adds_only_the_contact(db, pair):
    pair.share()
    response = pair.scout.get(f"{SENT}/{pair.id}")

    assert set(response.json()) == SENT_KEYS | {"contact"}
    assert response.headers["cache-control"] == "no-store"


# Each one of the conditions for reading, broken and then put back.
BREAKS = {
    "profile unpublished": (
        "UPDATE talents.profiles SET status = 'draft', published_at = NULL WHERE public_id = '{profile}'",
        "UPDATE talents.profiles SET status = 'published', published_at = now() WHERE public_id = '{profile}'"),
    "player disabled": (
        "UPDATE accounts.users SET disabled_at = now() WHERE user_id = {player_id}",
        "UPDATE accounts.users SET disabled_at = NULL WHERE user_id = {player_id}"),
    "player under 18": (
        "UPDATE accounts.users SET date_of_birth = '2020-01-01' WHERE user_id = {player_id}",
        "UPDATE accounts.users SET date_of_birth = '2000-01-01' WHERE user_id = {player_id}"),
    "no longer a player": (
        "UPDATE accounts.users SET role = 'admin' WHERE user_id = {player_id}",
        "UPDATE accounts.users SET role = 'player' WHERE user_id = {player_id}"),
}


@pytest.mark.parametrize("break_it, put_back", BREAKS.values(), ids=BREAKS)
def test_a_player_who_cannot_be_opened_hides_the_name_and_the_contact(db, pair, break_it,
                                                                      put_back):
    pair.share()
    values = {"profile": pair.profile, "player_id": pair.player_id}

    db.execute(break_it.format(**values))

    assert pair.listed()["talent_name"] is None
    assert pair.listed()["has_contact"] is False
    detail = pair.detail()
    assert (detail["talent_name"], detail["contact"], detail["has_contact"]) == (None, None, False)

    db.execute(put_back.format(**values))
    assert pair.detail()["contact"] == ITEMS


@pytest.mark.parametrize("status", ["pending", "declined", "expired"])
def test_a_contact_is_read_only_while_the_request_is_accepted(db, pair, status):
    pair.share()

    # Nothing in the API does this; the read still asks every time.
    db.execute("UPDATE talents.contact_requests SET status = %s, decided_at = "
               "CASE WHEN %s <> 'pending' THEN now() END", (status, status))

    assert pair.detail()["contact"] is None
    assert pair.listed()["has_contact"] is False


@pytest.mark.parametrize("change, status", [
    ("scout_verified_at = NULL", 403), ("email_verified_at = NULL", 403),
    ("disabled_at = now()", 401), ("role = 'player'", 403),
])
def test_a_scout_who_lost_their_standing_reads_nothing(db, pair, change, status):
    pair.share()

    db.execute(f"UPDATE accounts.users SET {change} WHERE user_id = %s", (pair.scout_id,))

    for url in (SENT, f"{SENT}/{pair.id}", f"{SENT}/{UNKNOWN_ID}"):
        response = pair.scout.get(url)
        assert response.status_code == status, url
        assert EMAIL["value"] not in response.text


def test_someone_elses_request_and_a_missing_one_are_the_identical_404(db, pair):
    pair.share()
    stranger = scout(db)[0]

    answers = [stranger.get(f"{SENT}/{request_id}")
               for request_id in (pair.id, UNKNOWN_ID, "nonsense", "1")]

    assert {a.status_code for a in answers} == {404}
    assert len({a.content for a in answers}) == 1
    headers = [{k: v for k, v in a.headers.items() if k != "date"} for a in answers]
    assert all(one == headers[0] for one in headers)
    assert answers[0].json() == NOT_FOUND
    assert stranger.get(SENT).json() == {"items": []}


def test_the_scout_list_shows_every_state_newest_first_and_no_reason(db, client):
    browser, who = scout(db)
    states = [("declined", 3, True), ("accepted", 2, False), ("pending", 31, False),
              ("pending", 1, False)]
    for status, days_old, blocked in states:
        add_request(db, who, make_talent(db, f"{status} {days_old}"), status=status,
                    days_old=days_old, blocked=blocked)

    items = browser.get(SENT).json()["items"]

    assert [(i["talent_name"], i["status"]) for i in items] == [
        ("pending 1", "pending"), ("accepted 2", "accepted"), ("declined 3", "declined"),
        ("pending 31", "expired")]
    assert all(set(i) == SENT_KEYS for i in items)  # no date of the answer, no block


@pytest.mark.parametrize("role", ["player", "admin"])
def test_only_a_scout_has_a_sent_list(db, client, role):
    browser = browser_for(db, role)

    assert browser.get(SENT).status_code == 403
    assert browser.get(f"{SENT}/{UNKNOWN_ID}").status_code == 403
    assert new_browser().get(SENT).status_code == 401


def test_the_scout_routes_are_exactly_these_and_only_read():
    """All but the Shadow XI, which changes the person's own squad and reads no contact:
    its routes are listed in test_shadow_pitch_api.py."""
    found = [(path, sorted(methods)) for path, methods in app.openapi()["paths"].items()
             if path.startswith("/scout") and not path.startswith("/scout/shadow-xi")]

    assert found == [("/scout/requests", ["get"]), ("/scout/requests/{request_id}", ["get"])]


# --- The database itself ---------------------------------------------------------


def insert(db, request_id, *, slot=1, kind="text", value="hello"):
    db.execute("INSERT INTO talents.request_contacts (request_id, slot, kind, value) "
               "VALUES (%s, %s, %s, %s)", (request_id, slot, kind, value))


@pytest.fixture
def row_number(db, pair):
    return db.execute("SELECT request_id FROM talents.contact_requests").fetchone()[0]


@pytest.mark.parametrize("options", [
    {"slot": 0}, {"slot": 4}, {"kind": "fax"}, {"value": ""}, {"value": "   "},
    {"value": "a" * 121}, {"value": "a<b"}, {"value": "a\nb"},
    {"kind": "email", "value": "no-at.example.com"}, {"kind": "email", "value": "a b@c.de"},
    {"kind": "phone", "value": "123456"}, {"kind": "phone", "value": "1" * 21},
    {"kind": "phone", "value": "20-123-456"}, {"kind": "phone", "value": "+++++++"},
    {"kind": "link", "value": "http://example.com"}, {"kind": "link", "value": "https://a b"},
    {"kind": "link", "value": "https://" + "a" * 200},
])
def test_the_database_refuses_it(db, row_number, options):
    with pytest.raises(psycopg.errors.CheckViolation):
        insert(db, row_number, **options)


@pytest.mark.parametrize("kind, value", [
    ("email", "a.b+c@example.co.tn"), ("phone", "+216 55 000 111"),
    ("link", "https://example.com/x"), ("text", "a" * 120),
])
def test_the_database_takes_it(db, row_number, kind, value):
    insert(db, row_number, kind=kind, value=value)


def test_one_row_for_each_slot(db, row_number):
    insert(db, row_number)

    with pytest.raises(psycopg.errors.UniqueViolation):
        insert(db, row_number)


@pytest.mark.parametrize("table, column", [
    ("talents.contact_requests", "request_id"), ("accounts.users", "scout"),
    ("accounts.users", "player"),
])
def test_it_goes_with_the_request_and_with_either_account(db, pair, row_number, table, column):
    pair.share()
    who = {"request_id": row_number, "scout": pair.scout_id, "player": pair.player_id}[column]
    key = "request_id" if column == "request_id" else "user_id"

    db.execute(f"DELETE FROM {table} WHERE {key} = %s", (who,))

    assert stored(db) == []


# --- The player's own yes or no ----------------------------------------------


def shared_flags(browser):
    response = browser.get(INBOX)
    assert response.status_code == 200
    return {item["request_id"]: item["has_contact"] for item in response.json()["items"]}


def test_the_inbox_says_whether_something_is_shared_and_never_what(db, pair):
    assert shared_flags(pair.player) == {pair.id: False}

    pair.share()

    assert shared_flags(pair.player) == {pair.id: True}
    text = pair.player.get(INBOX).text
    assert not any(item["value"] in text for item in ITEMS)

    pair.stop()
    assert shared_flags(pair.player) == {pair.id: False}


def test_each_request_has_its_own_answer(db, pair):
    other_scout = scout(db)[0]
    second = send(other_scout, pair.profile).json()["request_id"]
    pair.player.post(f"{INBOX}/{second}/accept", json={})

    pair.share()

    assert shared_flags(pair.player) == {pair.id: True, second: False}


def test_one_players_inbox_never_shows_anothers(db, pair):
    other = Pair(db)
    other.share()

    assert shared_flags(pair.player) == {pair.id: False}
    assert shared_flags(other.player) == {other.id: True}
    mine = request_contact_repository.requests_player_shares(db, owner_user_id=pair.player_id)
    assert mine == set()


def test_a_scout_cannot_tell_from_the_players_flag(db, pair):
    pair.share()

    assert pair.scout.get(INBOX).status_code == 403


# --- After the player chose "Not right now" ----------------------------------


def test_the_contact_of_an_accepted_request_is_still_managed(db, pair):
    set_signal(db, pair.profile, "not")

    assert pair.share(EMAIL).status_code == 200
    assert pair.detail()["contact"] == [EMAIL]
    assert pair.stop().status_code == 204
    assert pair.detail()["contact"] is None
