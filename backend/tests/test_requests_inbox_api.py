"""The player's inbox: GET /talents/me/requests, accept and decline.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

from datetime import timedelta
from uuid import uuid4

import pytest
from auth_helpers import new_browser
from request_helpers import add_request, scout, send, set_signal, stored
from talent_helpers import browser_for, make_talent, user_id

from app.repositories import accounts
from app.security import COOKIE_NAME
from app.services import auth

INBOX = "/talents/me/requests"
NOT_FOUND = {"detail": "Request not found."}
UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
ANSWERS = ["accept", "decline"]
ITEM_KEYS = {
    "request_id", "scout_name", "reason", "note", "status", "created_at", "decided_at",
    "has_contact",
}


def player(db, **profile):
    """A signed-in player with a profile: (browser, public_id of the profile)."""
    email = f"{uuid4().hex}@example.com"
    public_id = make_talent(db, email=email, **profile)
    token = uuid4().hex
    accounts.create_session(db, token_hash=auth.hash_token(token), user_id=user_id(db, email),
                            lifetime=timedelta(days=1))
    browser = new_browser()
    browser.cookies.set(COOKIE_NAME, token)
    return browser, public_id


@pytest.fixture
def owner(client, db):
    return player(db)


def request_from_a_scout(db, public_id, **options):
    """One request from a new scout: (request_id, the scout's user_id)."""
    who = scout(db)[1]
    add_request(db, who, public_id, **options)
    request_id = db.execute(
        "SELECT public_id FROM talents.contact_requests ORDER BY request_id DESC LIMIT 1"
    ).fetchone()[0]
    return str(request_id), who


def answer(browser, request_id, what, **options):
    options.setdefault("json", {})
    return browser.post(f"{INBOX}/{request_id}/{what}", **options)


def inbox(browser, status=None):
    response = browser.get(INBOX, params={"status": status} if status else {})
    assert response.status_code == 200
    return response.json()


def ids(listing):
    return [item["request_id"] for item in listing["items"]]


def counts(pending=0, accepted=0, declined=0):
    return {"pending": pending, "accepted": accepted, "declined": declined}


def change_user(db, who, change):
    db.execute(f"UPDATE accounts.users SET {change} WHERE user_id = %s", (who,))


# --- Reading -----------------------------------------------------------------


def test_the_inbox_shows_what_was_sent_and_never_the_email(db, owner):
    browser, public_id = owner
    sender = scout(db, email="secret.scout@example.com")[0]
    change_user(db, user_id(db, "secret.scout@example.com"), "display_name = 'Sami Invented'")
    sent = send(sender, public_id, "Come on Friday.", "watch_match").json()

    response = browser.get(INBOX)

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "secret.scout" not in response.text and "@" not in response.text
    [item] = response.json()["items"]
    assert set(item) == ITEM_KEYS
    assert (item["request_id"], item["scout_name"], item["reason"], item["note"],
            item["status"], item["decided_at"]) == (
        sent["request_id"], "Sami Invented", "watch_match", "Come on Friday.", "pending", None)
    assert response.json()["counts"] == counts(pending=1)


def test_counts_filter_and_order(db, owner):
    browser, public_id = owner
    old = request_from_a_scout(db, public_id, days_old=3)[0]
    new = request_from_a_scout(db, public_id)[0]
    yes = request_from_a_scout(db, public_id, status="accepted", days_old=2)[0]
    no = request_from_a_scout(db, public_id, status="declined", days_old=1)[0]
    total = counts(pending=2, accepted=1, declined=1)

    assert ids(inbox(browser)) == [new, no, yes, old]  # newest first
    assert inbox(browser)["counts"] == total
    for status, expected in (("pending", [new, old]), ("accepted", [yes]), ("declined", [no])):
        assert ids(inbox(browser, status)) == expected, status
        assert inbox(browser, status)["counts"] == total, status


@pytest.mark.parametrize("status", ["expired", "all", ""])
def test_another_status_is_422(db, owner, status):
    assert owner[0].get(INBOX, params={"status": status}).status_code == 422


def test_a_player_without_a_profile_has_an_empty_inbox(db, client):
    browser = browser_for(db, "player")

    assert inbox(browser) == {"items": [], "counts": counts()}


def test_a_player_sees_only_their_own(db, owner):
    other_browser, other_profile = player(db)
    mine = request_from_a_scout(db, owner[1])[0]
    theirs = request_from_a_scout(db, other_profile)[0]

    assert ids(inbox(owner[0])) == [mine]
    assert ids(inbox(other_browser)) == [theirs]


def test_a_hidden_profile_can_still_read_and_answer(db, client):
    browser, public_id = player(db, status="draft")
    request_id = request_from_a_scout(db, public_id)[0]

    assert ids(inbox(browser)) == [request_id]
    assert answer(browser, request_id, "accept").status_code == 200


def test_a_request_expires_on_read_after_30_days(db, owner):
    browser, public_id = owner
    fresh = request_from_a_scout(db, public_id, days_old=29)[0]
    old = request_from_a_scout(db, public_id, days_old=30)[0]
    marked = request_from_a_scout(db, public_id, status="expired", days_old=40)[0]
    # An answered one does not expire, however old.
    kept = request_from_a_scout(db, public_id, status="accepted", days_old=400)[0]

    listing = inbox(browser)

    assert ids(listing) == [fresh, kept]
    assert listing["counts"] == counts(pending=1, accepted=1)
    for request_id in (old, marked):
        response = answer(browser, request_id, "accept")
        assert (response.status_code, response.json()["detail"][0]["code"]) == (409, "not_pending")
    # Reading and refusing wrote nothing.
    assert [row[4] for row in stored(db)] == ["pending", "pending", "expired", "accepted"]


# --- Scouts who are no longer shown --------------------------------------------


@pytest.mark.parametrize("hide, show", [
    ("scout_verified_at = NULL", "scout_verified_at = now()"),
    ("disabled_at = now()", "disabled_at = NULL"),
])
def test_an_unverified_or_disabled_scout_is_hidden_until_put_back(db, owner, hide, show):
    browser, public_id = owner
    request_id, who = request_from_a_scout(db, public_id)

    change_user(db, who, hide)

    assert inbox(browser) == {"items": [], "counts": counts()}
    for what in ANSWERS:
        response = answer(browser, request_id, what)
        assert (response.status_code, response.json()) == (404, NOT_FOUND), what
    assert stored(db)[0][4] == "pending"

    change_user(db, who, show)
    assert ids(inbox(browser)) == [request_id]


# --- Answering ----------------------------------------------------------------


@pytest.mark.parametrize("what, status", [("accept", "accepted"), ("decline", "declined")])
def test_answering(db, owner, what, status):
    browser, public_id = owner
    request_id = request_from_a_scout(db, public_id)[0]

    response = answer(browser, request_id, what)

    assert response.status_code == 200
    assert set(response.json()) == ITEM_KEYS
    assert (response.json()["request_id"], response.json()["status"]) == (request_id, status)
    assert response.json()["decided_at"] is not None
    [(*_, saved, blocked, decided)] = stored(db)
    assert (saved, blocked) == (status, False) and decided is not None
    assert inbox(browser)["counts"] == counts(**{status: 1})


@pytest.mark.parametrize("first", ANSWERS)
@pytest.mark.parametrize("second", ANSWERS)
def test_a_second_answer_is_409_not_pending(db, owner, first, second):
    browser, public_id = owner
    request_id = request_from_a_scout(db, public_id)[0]
    answer(browser, request_id, first)
    before = stored(db)

    response = answer(browser, request_id, second)

    assert response.status_code == 409
    assert response.json()["detail"][0]["code"] == "not_pending"
    assert stored(db) == before


@pytest.mark.parametrize("what", ANSWERS)
def test_every_request_not_in_the_inbox_is_the_identical_404(db, owner, what):
    other_profile = player(db)[1]
    theirs = request_from_a_scout(db, other_profile)[0]
    answered = request_from_a_scout(db, other_profile, status="accepted")[0]
    gone, who = request_from_a_scout(db, owner[1])
    change_user(db, who, "scout_verified_at = NULL")
    before = stored(db)

    responses = [answer(owner[0], request_id, what)
                 for request_id in (UNKNOWN_ID, theirs, answered, gone, "nonsense", "1")]

    assert {r.status_code for r in responses} == {404}
    assert len({r.content for r in responses}) == 1
    assert responses[0].json() == NOT_FOUND
    assert stored(db) == before


# --- What the scout meets afterwards ------------------------------------------


def test_after_a_decline_the_scout_waits_90_days(db, owner):
    browser, public_id = owner
    sender = scout(db)[0]
    request_id = send(sender, public_id).json()["request_id"]
    answer(browser, request_id, "decline")

    refused = send(sender, public_id)

    assert refused.json()["detail"][0]["code"] == "request_not_possible"
    db.execute("UPDATE talents.contact_requests SET created_at = now() - interval '91 days', "
               "decided_at = now() - interval '90 days'")
    assert send(sender, public_id).status_code == 201


def test_after_an_accept_the_request_stays_open(db, owner):
    browser, public_id = owner
    sender = scout(db)[0]
    answer(browser, send(sender, public_id).json()["request_id"], "accept")

    assert send(sender, public_id).json()["detail"][0]["code"] == "request_open"


# --- Who may use it -----------------------------------------------------------


def test_signed_out_is_401(db, owner):
    request_id = request_from_a_scout(db, owner[1])[0]
    stranger = new_browser()

    assert stranger.get(INBOX).status_code == 401
    for what in ANSWERS:
        assert answer(stranger, request_id, what).status_code == 401


@pytest.mark.parametrize("role", ["scout", "admin"])
def test_only_players_have_an_inbox(db, owner, role):
    request_id = request_from_a_scout(db, owner[1])[0]
    browser = browser_for(db, role)

    assert browser.get(INBOX).status_code == 403
    for what in ANSWERS:
        assert answer(browser, request_id, what).status_code == 403
    assert stored(db)[0][4] == "pending"


@pytest.mark.parametrize("what", ANSWERS)
def test_an_answer_must_be_empty_json_from_our_own_pages(db, owner, what):
    browser, public_id = owner
    request_id = request_from_a_scout(db, public_id)[0]
    url = f"{INBOX}/{request_id}/{what}"

    assert browser.post(url, json={}, headers={"Origin": "https://evil.example"}).status_code == 403
    assert browser.post(url, data={"a": "b"}).status_code == 415
    assert browser.post(url, json={"status": "accepted"}).status_code == 422
    assert stored(db)[0][4] == "pending"


# --- The limit on answering ----------------------------------------------------


def test_sixty_answers_an_hour_whatever_they_meet(db, owner, clock):
    browser, public_id = owner
    request_id = request_from_a_scout(db, public_id)[0]
    for number in range(60):
        response = answer(browser, UNKNOWN_ID, ANSWERS[number % 2])
        assert response.status_code == 404, number

    refused = answer(browser, request_id, "accept")

    assert (refused.status_code, refused.json()) == (
        429, {"detail": "Too many attempts. Try again later."})
    assert int(refused.headers["retry-after"]) == 3600
    assert stored(db)[0][4] == "pending"
    assert browser.get(INBOX).status_code == 200  # reading is not counted
    assert player(db)[0].post(f"{INBOX}/{UNKNOWN_ID}/accept", json={}).status_code == 404
    clock.advance(hours=1)
    assert answer(browser, request_id, "accept").status_code == 200


# --- After the player chose "Not right now" ----------------------------------


@pytest.mark.parametrize("what, status", [("accept", "accepted"), ("decline", "declined")])
def test_an_older_request_can_still_be_answered(db, owner, what, status):
    browser, public_id = owner
    request_id, _ = request_from_a_scout(db, public_id)

    set_signal(db, public_id, "not")

    assert ids(inbox(browser)) == [request_id]
    assert answer(browser, request_id, what).json()["status"] == status
