"""POST /talents/{public_id}/requests: who may send, to whom, and what is answered.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import threading
from datetime import date
from uuid import UUID

import pytest
from auth_helpers import new_browser
from request_helpers import (
    NOT_FOUND, NOTE, UNKNOWN_ID, add_request, address, post_json, profile_id, scout, send,
    set_signal, stored, url,
)
from talent_helpers import browser_for, make_talent, user_id

from app.database import connect
from app.talents import repository, request_repository

NOT_POSSIBLE = {"detail": [{
    "loc": ["request"], "type": "conflict", "code": "request_not_possible",
    "msg": "You cannot send a request to this player now.",
}]}


@pytest.fixture
def target(client, db):
    return make_talent(db, "Target T.", email="target@example.com")


def code(response):
    return response.json()["detail"][0]["code"]


def answer(response):
    """Everything a caller can tell two answers apart by."""
    headers = {name: value for name, value in response.headers.items() if name != "date"}
    return response.status_code, response.content, headers


def fill(db, public_id, how_many, **options):
    """Requests to one player, each from a different scout."""
    for _ in range(how_many):
        add_request(db, scout(db)[1], public_id, **options)


# --- A request that is sent --------------------------------------------------


def test_a_verified_scout_can_send(db, target):
    browser, who = scout(db)

    response = send(browser, target, "  Trial on   Friday.\r\nBring boots.  ")

    assert response.status_code == 201
    [(scout_id, profile, reason, note, status, blocked, decided)] = stored(db)
    assert (scout_id, profile) == (who, profile_id(db, target))
    assert (reason, note) == ("trial", "Trial on Friday.\nBring boots.")
    assert (status, blocked, decided) == ("pending", False, None)
    # The random ID and the status, and nothing else: no row number, no contact.
    public = db.execute("SELECT public_id FROM talents.contact_requests").fetchone()[0]
    assert response.json() == {"request_id": str(public), "status": "pending"}
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex"


@pytest.mark.parametrize("reason", ["trial", "watch_match", "more_clips", "hello"])
def test_each_reason_is_taken(db, target, reason):
    assert send(scout(db)[0], target, reason=reason).status_code == 201


def test_a_verified_scout_can_ask_a_player_whose_public_link_is_off(db, client):
    public_id = make_talent(db, public_link=False)

    assert send(scout(db)[0], public_id).status_code == 201


# --- Who is refused, before any profile is read ------------------------------


@pytest.fixture
def no_lookup(monkeypatch):
    """Makes the test fail if a profile is looked up."""
    def looked(*args, **kwargs):
        raise AssertionError("a profile was looked up")

    monkeypatch.setattr(request_repository, "lock_target", looked)


def every_address(target):
    return (target, UNKNOWN_ID, "nonsense")


def test_signed_out_is_401_for_any_address(db, target, no_lookup):
    for public_id in every_address(target):
        assert send(new_browser(), public_id).status_code == 401, public_id


@pytest.mark.parametrize("role", ["player", "admin"])
def test_players_and_admins_get_403_before_any_lookup(db, target, no_lookup, role):
    answers = [send(browser_for(db, role, client=address()), p) for p in every_address(target)]

    assert {a.status_code for a in answers} == {403}
    assert {a.text for a in answers} == {'{"detail":"You do not have access to this."}'}
    assert stored(db) == []


@pytest.mark.parametrize("options, expected", [
    ({"verified": False}, "email_not_verified"),
    ({"checked": False}, "scout_not_verified"),
    ({"verified": False, "checked": False}, "email_not_verified"),
])
def test_an_unverified_scout_gets_the_same_answer_for_every_target(db, target, no_lookup,
                                                                   options, expected):
    targets = [*every_address(target), make_talent(db, status="draft"),
               make_talent(db, born="2020-01-01"), make_talent(db, public_link=False)]

    answers = [send(scout(db, **options)[0], public_id) for public_id in targets]

    assert {a.status_code for a in answers} == {403}
    assert len({a.content for a in answers}) == 1
    assert code(answers[0]) == expected
    assert stored(db) == []


def test_a_bad_body_from_the_wrong_person_is_still_403(db, target, no_lookup):
    player = browser_for(db, "player", client=address())

    assert player.post(url(target), json={}).status_code == 403
    assert scout(db, checked=False)[0].post(url(target), json={}).status_code == 403


def test_a_foreign_origin_is_refused(db, target):
    response = send(scout(db)[0], target, headers={"Origin": "https://evil.example"})

    assert response.status_code == 403
    assert stored(db) == []


# --- The shape of the request -------------------------------------------------


@pytest.mark.parametrize("note, problem", [
    ("", "required"), ("   \n  ", "required"), ("a" * 301, "too_long"),
    ("<b>x</b>", "html_characters"), ("bell\x07", "hidden_characters"),
])
def test_a_bad_note_is_422_and_is_not_repeated(db, target, note, problem):
    response = send(scout(db)[0], target, note)

    assert response.status_code == 422
    [item] = response.json()["detail"]
    assert (item["loc"], item["code"]) == (["body", "note"], problem)
    assert "<b>" not in response.text and "aaaa" not in response.text
    assert stored(db) == []


@pytest.mark.parametrize("body, loc, problem", [
    ({"note": NOTE}, ["body", "reason"], "required"),
    ({"reason": "trial"}, ["body", "note"], "required"),
    ({"reason": "money", "note": NOTE}, ["body", "reason"], "invalid_value"),
    ({"reason": "trial", "note": 5}, ["body", "note"], "invalid_value"),
    ({"reason": "trial", "note": NOTE, "status": "accepted"}, ["body", "status"],
     "unknown_field"),
    ([], ["body"], "invalid_body"),
    (None, ["body"], "invalid_body"),
])
def test_only_a_reason_and_a_note_are_taken(db, target, body, loc, problem):
    response = post_json(scout(db)[0], target, body)

    assert response.status_code == 422
    assert [(i["loc"], i["code"]) for i in response.json()["detail"]] == [(loc, problem)]
    assert "money" not in response.text and "accepted" not in response.text
    assert stored(db) == []


@pytest.mark.parametrize("note", [
    "coach@example.com", "See www.example.org", "Call 20 123 456", "@invented_scout",
    "Add me on Snapchat",
])
def test_contact_details_in_a_message_are_422_and_not_repeated(db, target, note):
    response = send(scout(db)[0], target, note)

    assert response.status_code == 422
    [item] = response.json()["detail"]
    assert (item["loc"], item["code"]) == (["body", "note"], "contact_details")
    assert note not in response.text
    assert stored(db) == []


def test_a_message_with_a_date_and_a_time_is_sent(db, target):
    note = "U19 match on 14 March at 16:00"

    assert send(scout(db)[0], target, note).status_code == 201
    assert stored(db)[0][3] == note


def test_a_422_is_the_same_whether_or_not_the_profile_exists(db, target):
    assert send(scout(db)[0], UNKNOWN_ID, "").content == send(scout(db)[0], target, "").content


def test_only_json_of_a_modest_size_is_taken(db, target):
    browser = scout(db)[0]

    assert browser.post(url(target), data={"note": "x"}).status_code == 415
    assert send(browser, target, "a" * 20_000).status_code == 413


# --- One 404 for every player who cannot be asked ------------------------------


def test_every_target_that_cannot_be_asked_gives_the_identical_404(db, target):
    admin_owned = make_talent(db, email="boss@example.com")
    db.execute("UPDATE accounts.users SET role = 'admin' WHERE email = 'boss@example.com'")
    cases = {
        "malformed": "nonsense",
        "braces": "{" + target + "}",
        "no dashes": target.replace("-", ""),
        "draft": make_talent(db, status="draft"),
        "minor": make_talent(db, born="2020-01-01"),
        "disabled account": make_talent(db, disabled=True),
        "not a player any more": admin_owned,
    }

    # An unknown ID is the model; every other answer must match it to the byte.
    first = answer(send(scout(db)[0], UNKNOWN_ID))
    assert first[0] == 404
    for case, public_id in cases.items():
        response = send(scout(db)[0], public_id)
        assert response.json() == NOT_FOUND, case
        assert answer(response) == first, case
    assert stored(db) == []


# --- One open request for each pair --------------------------------------------


@pytest.mark.parametrize("status, days_old", [("pending", 0), ("pending", 29), ("accepted", 400)])
def test_an_open_request_is_409_request_open(db, target, status, days_old):
    browser, who = scout(db)
    add_request(db, who, target, status=status, days_old=days_old)

    response = send(browser, target)

    assert (response.status_code, code(response)) == (409, "request_open")
    assert len(stored(db)) == 1


def test_a_second_send_is_409(db, target):
    browser = scout(db)[0]

    assert send(browser, target).status_code == 201
    assert code(send(browser, target)) == "request_open"


@pytest.mark.parametrize("days_old", [30, 45])
def test_an_unanswered_request_expires_after_30_days(db, target, days_old):
    browser, who = scout(db)
    add_request(db, who, target, days_old=days_old)

    assert send(browser, target).status_code == 201
    assert [row[4] for row in stored(db)] == ["expired", "pending"]
    assert stored(db)[0][6] is not None  # when it was marked


def test_another_scout_is_not_stopped_by_it(db, target):
    add_request(db, scout(db)[1], target)

    assert send(scout(db)[0], target).status_code == 201


# --- request_not_possible: one body for four different reasons -------------------


def test_cooldown_block_full_inbox_and_not_looking_give_the_identical_409(db, target):
    cooling, cooling_id = scout(db)
    add_request(db, cooling_id, target, status="declined", decided_days_ago=1)
    reported, reported_id = scout(db)
    add_request(db, reported_id, target, status="declined", decided_days_ago=400, blocked=True)
    full = make_talent(db, "Full F.")
    fill(db, full, 20)
    away = make_talent(db, "Away A.", signal="not")

    answers = [send(cooling, target), send(reported, target), send(scout(db)[0], full),
               send(scout(db)[0], away)]

    assert [a.json() for a in answers] == [NOT_POSSIBLE] * 4
    assert answer(answers[0]) == answer(answers[1]) == answer(answers[2]) == answer(answers[3])
    assert len(stored(db)) == 22  # nothing was added


@pytest.mark.parametrize("decided_days_ago, status", [(0, 409), (89, 409), (90, 201), (200, 201)])
def test_after_a_decline_the_wait_is_90_days(db, target, decided_days_ago, status):
    browser, who = scout(db)
    add_request(db, who, target, status="declined", days_old=300,
                decided_days_ago=decided_days_ago)

    assert send(browser, target).status_code == status


def test_a_decline_stops_only_that_scout_and_that_player(db, target):
    browser, who = scout(db)
    add_request(db, who, target, status="declined", decided_days_ago=1)

    assert send(browser, make_talent(db, "Other O.")).status_code == 201
    assert send(scout(db)[0], target).status_code == 201


def test_the_twentieth_pending_request_is_the_last(db, target):
    fill(db, target, 19)

    assert send(scout(db)[0], target).status_code == 201
    assert send(scout(db)[0], target).json() == NOT_POSSIBLE


def test_only_unanswered_requests_fill_the_inbox(db, target):
    fill(db, target, 19)
    fill(db, target, 5, days_old=31)  # expired, though nobody has marked them
    fill(db, target, 2, status="accepted")
    fill(db, target, 2, status="declined")

    assert send(scout(db)[0], target).status_code == 201


@pytest.mark.parametrize("hide", [
    "scout_verified_at = NULL", "disabled_at = now()", "role = 'admin'",
])
def test_a_request_the_player_cannot_see_takes_no_place(db, target, hide):
    fill(db, target, 19)
    hidden = scout(db)[1]
    add_request(db, hidden, target)
    assert send(scout(db)[0], target).json() == NOT_POSSIBLE  # twenty that are seen

    db.execute(f"UPDATE accounts.users SET {hide} WHERE user_id = %s", (hidden,))

    assert send(scout(db)[0], target).status_code == 201
    assert send(scout(db)[0], target).json() == NOT_POSSIBLE


def test_a_send_waits_for_the_one_before_it(db, target):
    """Two sends for the last free place cannot both get it."""
    fill(db, target, 19)
    browser = scout(db)[0]
    earlier = scout(db)[1]
    result = []
    worker = threading.Thread(target=lambda: result.append(send(browser, target)))

    with connect("metrikxi_test") as other, other.transaction():
        # The same hold a send takes while it decides.
        request_repository.lock_target(
            other, public_id=UUID(target), born_by=date(2012, 1, 1), discoverer=True)
        worker.start()
        worker.join(1)
        assert worker.is_alive()  # it is waiting, not deciding on old numbers
        add_request(other, earlier, target)
    worker.join(10)

    assert result[0].json() == NOT_POSSIBLE


# --- A player who is not looking ---------------------------------------------


@pytest.mark.parametrize("signal", ["trials", "abroad", None])
def test_every_other_signal_can_be_asked(db, target, signal):
    set_signal(db, target, signal)

    assert send(scout(db)[0], target).status_code == 201


def test_a_later_available_from_stops_nothing(db, client):
    public_id = make_talent(db, signal="trials", available_from="2099-01-01")

    assert send(scout(db)[0], public_id).status_code == 201


def test_the_signal_saved_by_the_player_stops_requests_until_it_is_changed(db, client):
    """Through the real route, so that what it stores is what the send reads."""
    owner = browser_for(db, "player", "owner@example.com", client=address())
    public_id = make_talent(db, "Spare S.")
    db.execute("UPDATE talents.profiles SET user_id = %s WHERE public_id = %s",
               (user_id(db, "owner@example.com"), public_id))
    browser = scout(db)[0]

    def choose(status):
        body = {"status": status, "play_areas": [], "available_from": None}
        assert owner.put("/talents/me/signal", json=body).status_code == 200

    choose("not")
    assert send(browser, public_id).json() == NOT_POSSIBLE
    assert stored(db) == []

    choose("trials")
    assert send(browser, public_id).status_code == 201


def test_a_refusal_for_it_uses_up_the_allowance(db, target):
    set_signal(db, target, "not")
    browser = scout(db)[0]

    assert [send(browser, target).status_code for _ in range(3)] == [409] * 3
    assert send(browser, target).status_code == 429


def test_a_refusal_for_it_sends_no_email(db, target, monkeypatch):
    asked = []
    monkeypatch.setattr(request_repository, "player_to_email",
                        lambda *args, **kwargs: asked.append(kwargs))
    set_signal(db, target, "not")

    assert send(scout(db)[0], target).status_code == 409
    assert asked == []


def test_a_profile_that_cannot_be_asked_is_still_404(db, client):
    hidden = make_talent(db, status="draft", signal="not")

    response = send(scout(db)[0], hidden)

    assert (response.status_code, response.json()) == (404, NOT_FOUND)


@pytest.mark.parametrize("status", ["pending", "accepted"])
def test_an_open_request_is_still_said_first(db, target, status):
    browser, who = scout(db)
    add_request(db, who, target, status=status)
    set_signal(db, target, "not")

    assert code(send(browser, target)) == "request_open"


def test_a_send_waits_for_a_signal_being_saved(db, target):
    """The signal is read after the lock, so a change made while waiting counts."""
    set_signal(db, target, "trials")
    owner = db.execute("SELECT user_id FROM talents.profiles WHERE public_id = %s",
                       (target,)).fetchone()[0]
    browser = scout(db)[0]
    result = []
    worker = threading.Thread(target=lambda: result.append(send(browser, target)))

    with connect("metrikxi_test") as other, other.transaction():
        # The same hold saving a signal takes.
        repository.lock_profile(other, owner)
        set_signal(other, target, "not")
        worker.start()
        worker.join(1)
        assert worker.is_alive()
    worker.join(10)

    assert result[0].json() == NOT_POSSIBLE
    assert stored(db) == []


def test_a_scout_who_is_deleted_takes_the_request_with_them(db, target):
    send(scout(db, email="gone@example.com")[0], target)

    db.execute("DELETE FROM accounts.users WHERE user_id = %s",
               (user_id(db, "gone@example.com"),))

    assert stored(db) == []
