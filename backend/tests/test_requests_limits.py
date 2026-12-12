"""The limits on sending contact requests: 3 an hour and 5 a day for a scout,
10 an hour for a network address.

Every person here is invented. The clock starts at noon UTC and is moved by hand.
"""

import pytest
from auth_helpers import new_browser
from request_helpers import UNKNOWN_ID, address, post_json, scout, send, stored
from talent_helpers import make_talent

from app.talents import errors

TOO_MANY = {"detail": errors.TOO_MANY_MESSAGE}


@pytest.fixture
def players(client, db):
    return [make_talent(db, f"Player {letter}.") for letter in "ABCDEFGHIJKL"]


def counted(db, action):
    return db.execute(
        "SELECT coalesce(sum(attempts), 0)::int FROM accounts.auth_attempts WHERE action = %s",
        (action,)).fetchone()[0]


def statuses(browser, public_ids):
    return [send(browser, public_id).status_code for public_id in public_ids]


def test_three_an_hour(db, players, clock):
    browser = scout(db)[0]

    assert statuses(browser, players[:4]) == [201, 201, 201, 429]
    clock.advance(hours=1)
    assert statuses(browser, players[3:4]) == [201]


def test_five_a_day_and_the_count_survives_the_hours(db, players, clock):
    browser = scout(db)[0]
    assert statuses(browser, players[:3]) == [201] * 3
    clock.advance(hours=1)
    assert statuses(browser, players[3:5]) == [201] * 2

    # Well past the two hours after which other counters are swept away.
    clock.advance(hours=9)  # 22:00
    refused = send(browser, players[5])

    assert (refused.status_code, refused.json()) == (429, TOO_MANY)
    assert int(refused.headers["retry-after"]) == 2 * 3600  # midnight UTC
    clock.advance(hours=2)
    assert send(browser, players[5]).status_code == 201


def test_another_network_does_not_help_and_another_scout_is_not_stopped(db, players, clock):
    browser = scout(db, client=address(1))[0]
    statuses(browser, players[:3])
    moved = new_browser(client=address(2))
    moved.cookies = browser.cookies

    assert send(moved, players[3]).status_code == 429
    assert send(scout(db, client=address(1))[0], players[3]).status_code == 201


def test_ten_an_hour_for_one_network_address(db, players, clock):
    for number in range(10):
        assert send(scout(db, client=address(7))[0], players[number]).status_code == 201

    assert send(scout(db, client=address(7))[0], players[10]).status_code == 429
    assert send(scout(db, client=address(8))[0], players[10]).status_code == 201


def test_no_429_says_which_limit_was_hit(db, players, clock):
    hourly = scout(db, client=address(1))[0]
    statuses(hourly, players[:3])
    by_hour = send(hourly, players[3])

    daily = scout(db, client=address(2))[0]
    statuses(daily, players[:3])
    clock.advance(hours=1)
    statuses(daily, players[3:5])
    by_day = send(daily, players[5])

    for number in range(10):
        send(scout(db, client=address(3))[0], players[number])
    by_address = send(scout(db, client=address(3))[0], players[11])

    answers = (by_hour, by_day, by_address)
    assert [a.status_code for a in answers] == [429] * 3
    assert len({a.content for a in answers}) == 1
    assert by_hour.json() == TOO_MANY
    assert len({tuple(sorted(a.headers)) for a in answers}) == 1


def test_probing_hidden_profiles_uses_up_the_allowance(db, players, clock):
    hidden = [make_talent(db, status="draft"), make_talent(db, born="2020-01-01"), UNKNOWN_ID,
              make_talent(db, disabled=True), "nonsense"]
    browser = scout(db)[0]

    assert statuses(browser, hidden[:3]) == [404] * 3
    assert send(browser, players[0]).status_code == 429  # the hour
    clock.advance(hours=1)
    assert statuses(browser, hidden[3:]) == [404] * 2
    assert send(browser, players[0]).status_code == 429  # the day
    assert stored(db) == []


def test_a_refused_request_counts_too(db, players, clock):
    browser = scout(db)[0]

    assert statuses(browser, [players[0]] * 3) == [201, 409, 409]
    assert send(browser, players[1]).status_code == 429


@pytest.mark.parametrize("body", [
    {"reason": "trial", "note": ""}, {"reason": "money", "note": "x"}, {}, None,
    {"reason": "trial", "note": "Call 20 123 456"},
    {"reason": "trial", "note": "insta: coachben"},
])
def test_a_422_gives_its_day_count_back(db, players, clock, body):
    browser = scout(db)[0]

    for _ in range(3):
        assert post_json(browser, players[0], body).status_code == 422
    assert counted(db, "contact_request_day") == 0
    # The hour and the address keep theirs, so a flood of typos is still stopped.
    assert counted(db, "contact_request_hour") == 3
    assert counted(db, "contact_request_ip") == 3
    assert send(browser, players[0]).status_code == 429

    clock.advance(hours=1)
    assert statuses(browser, players[:3]) == [201] * 3
    clock.advance(hours=1)
    assert statuses(browser, players[3:6]) == [201, 201, 429]  # all five were still there


def test_a_blocked_attempt_uses_no_other_budget(db, players, clock):
    browser = scout(db)[0]
    statuses(browser, players[:6])

    assert counted(db, "contact_request_day") == 3
    assert counted(db, "contact_request_ip") == 3


def test_no_address_or_account_is_stored_in_the_counters(db, players, clock):
    send(scout(db, email="seen@example.com", client=address(9))[0], players[0])

    dump = str(db.execute("SELECT * FROM accounts.auth_attempts").fetchall())
    assert "seen@example.com" not in dump and address(9)[0] not in dump
