"""Rate limit counting, with a fake clock. Nothing real is stored: keys are made up.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import threading
from datetime import timedelta

import pytest
from conftest import NOON, TEST_DATABASE, require_test_database

from app import database
from app.services import rate_limit
from app.services.rate_limit import Limited, Rule

FIVE_PER_QUARTER = Rule("test_rule", 5, timedelta(minutes=15))
OTHER_RULE = Rule("other_rule", 5, timedelta(minutes=15))


def rows(db):
    return db.execute(
        "SELECT action, window_start, attempts FROM accounts.auth_attempts ORDER BY 1, 2"
    ).fetchall()


def try_n(db, times, rule=FIVE_PER_QUARTER, *key):
    for _ in range(times):
        rate_limit.attempt(db, rule, *(key or ("1.2.3.4",)))


# --- Counting --------------------------------------------------------------


def test_attempts_up_to_the_limit_are_allowed(migrated, clock):
    try_n(migrated, 5)

    assert rows(migrated) == [("test_rule", NOON, 5)]


def test_one_more_than_the_limit_is_refused_with_the_time_left(migrated, clock):
    clock.advance(minutes=4, seconds=30)
    try_n(migrated, 5)

    with pytest.raises(Limited) as limited:
        rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")

    assert limited.value.retry_after == 10 * 60 + 30  # until 12:15:00


def test_the_time_left_is_never_less_than_a_second(migrated, clock):
    clock.advance(minutes=14, seconds=59, microseconds=900_000)
    try_n(migrated, 5)

    with pytest.raises(Limited) as limited:
        rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")

    assert limited.value.retry_after == 1


def test_a_new_window_starts_fresh(migrated, clock):
    try_n(migrated, 5)
    clock.advance(minutes=15)  # exactly the next window

    try_n(migrated, 5)

    assert [r[2] for r in rows(migrated)] == [5, 5]


def test_the_last_second_of_a_window_still_belongs_to_it(migrated, clock):
    try_n(migrated, 5)
    clock.advance(minutes=14, seconds=59)

    with pytest.raises(Limited):
        rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")


def test_windows_are_fixed_slots_not_counted_from_the_first_attempt(migrated, clock):
    clock.advance(minutes=14)
    try_n(migrated, 5)
    clock.advance(minutes=1)  # 12:15, a new window, though only a minute has passed

    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")


def test_keys_and_rules_are_counted_apart(migrated, clock):
    try_n(migrated, 5)

    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "5.6.7.8")  # another key
    rate_limit.attempt(migrated, OTHER_RULE, "1.2.3.4")  # another rule
    with pytest.raises(Limited):
        rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")


def test_a_key_made_of_several_parts_is_not_confused_by_where_they_split():
    one = rate_limit.key_hash(FIVE_PER_QUARTER, "a", "bc")
    two = rate_limit.key_hash(FIVE_PER_QUARTER, "ab", "c")
    three = rate_limit.key_hash(FIVE_PER_QUARTER, "a\0bc")

    assert len({one, two, three}) == 3
    assert one == rate_limit.key_hash(FIVE_PER_QUARTER, "a", "bc")
    assert len(one) == 32


def test_the_real_rules_say_what_the_plan_says():
    assert (rate_limit.LOGIN_BY_EMAIL_AND_IP.limit, rate_limit.LOGIN_BY_EMAIL_AND_IP.window) == (
        5, timedelta(minutes=15))
    assert (rate_limit.LOGIN_BY_IP.limit, rate_limit.LOGIN_BY_IP.window) == (
        20, timedelta(minutes=15))
    assert (rate_limit.SIGN_UP_BY_IP.limit, rate_limit.SIGN_UP_BY_IP.window) == (
        5, timedelta(hours=1))
    assert rate_limit.KEEP_FOR > max(
        r.window for r in (rate_limit.LOGIN_BY_IP, rate_limit.SIGN_UP_BY_IP))


# --- Giving back and forgetting --------------------------------------------


def test_a_given_back_attempt_does_not_count(migrated, clock):
    counted = [rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4") for _ in range(5)]

    rate_limit.give_back(migrated, counted[0])

    assert rows(migrated) == [("test_rule", NOON, 4)]
    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")  # room for one more again


def test_giving_back_the_only_attempt_removes_the_row(migrated, clock):
    counted = rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")

    rate_limit.give_back(migrated, counted)
    rate_limit.give_back(migrated, counted)  # nothing left: still fine

    assert rows(migrated) == []


def test_giving_back_touches_only_its_own_window_and_key(migrated, clock):
    old = rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")
    clock.advance(minutes=15)
    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "1.2.3.4")
    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "5.6.7.8")

    rate_limit.give_back(migrated, old)

    assert [r[2] for r in rows(migrated)] == [1, 1]  # the earlier window is gone, the rest stays


def test_forgetting_clears_every_window_of_one_key(migrated, clock):
    try_n(migrated, 3)
    clock.advance(minutes=15)
    try_n(migrated, 2)
    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "5.6.7.8")

    rate_limit.forget(migrated, FIVE_PER_QUARTER, "1.2.3.4")

    assert [r[2] for r in rows(migrated)] == [1]


# --- What is stored --------------------------------------------------------


def test_only_hashes_are_stored(migrated, clock):
    rate_limit.attempt(migrated, FIVE_PER_QUARTER, "ana@example.com", "203.0.113.9")

    dump = str(migrated.execute("SELECT * FROM accounts.auth_attempts").fetchall())
    assert "ana@example.com" not in dump and "203.0.113.9" not in dump
    stored = migrated.execute("SELECT key_hash FROM accounts.auth_attempts").fetchone()[0]
    assert bytes(stored) == rate_limit.key_hash(
        FIVE_PER_QUARTER, "ana@example.com", "203.0.113.9")


def test_old_counters_are_deleted(migrated, clock):
    try_n(migrated, 2)
    clock.advance(hours=1, minutes=59)
    rate_limit.attempt(migrated, OTHER_RULE, "x")
    assert len(rows(migrated)) == 2  # not yet old enough

    clock.advance(minutes=2)  # more than two hours since the first window
    rate_limit.attempt(migrated, OTHER_RULE, "x")

    assert {r[0] for r in rows(migrated)} == {"other_rule"}


def test_a_day_counter_is_kept_for_its_whole_day(migrated, clock):
    day = Rule(rate_limit.DAY_ACTIONS[0], 5, timedelta(days=1))
    rate_limit.attempt(migrated, day, "x")  # at noon, in the window that began at 00:00
    clock.advance(hours=11, minutes=59)
    rate_limit.attempt(migrated, OTHER_RULE, "x")
    assert day.action in {r[0] for r in rows(migrated)}

    clock.advance(hours=2)  # more than 25 hours after the window began
    rate_limit.attempt(migrated, OTHER_RULE, "x")

    assert {r[0] for r in rows(migrated)} == {"other_rule"}


# --- Many at once ----------------------------------------------------------


def test_attempts_made_at_the_same_moment_cannot_slip_past_the_limit(migrated, clock):
    outcomes = []
    start = threading.Barrier(12)

    def one_attempt():
        with database.connect(TEST_DATABASE) as connection:
            require_test_database(connection)
            start.wait()
            try:
                rate_limit.attempt(connection, FIVE_PER_QUARTER, "1.2.3.4")
                outcomes.append("allowed")
            except Limited:
                outcomes.append("limited")

    threads = [threading.Thread(target=one_attempt) for _ in range(12)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(outcomes) == ["allowed"] * 5 + ["limited"] * 7


# --- Several counts at once ------------------------------------------------


def test_the_email_link_rules_say_what_the_plan_says():
    hour = timedelta(hours=1)
    assert (rate_limit.RESET_BY_EMAIL.limit, rate_limit.RESET_BY_EMAIL.window) == (3, hour)
    assert (rate_limit.RESET_BY_IP.limit, rate_limit.RESET_BY_IP.window) == (10, hour)
    assert (rate_limit.VERIFY_BY_USER.limit, rate_limit.VERIFY_BY_USER.window) == (3, hour)
    assert (rate_limit.VERIFY_BY_IP.limit, rate_limit.VERIFY_BY_IP.window) == (10, hour)
    assert (rate_limit.LINK_FAILURES_BY_IP.limit, rate_limit.LINK_FAILURES_BY_IP.window) == (10, hour)


def test_all_the_counts_are_made_in_order(migrated, clock):
    counted = rate_limit.attempt_all(
        migrated, (FIVE_PER_QUARTER, "a"), (OTHER_RULE, "b"), (FIVE_PER_QUARTER, "c"))

    assert [c.rule for c in counted] == [FIVE_PER_QUARTER, OTHER_RULE, FIVE_PER_QUARTER]
    assert len(rows(migrated)) == 3  # one row for each key


def test_when_one_count_is_over_the_others_are_given_back(migrated, clock):
    for _ in range(5):
        rate_limit.attempt(migrated, OTHER_RULE, "b")

    with pytest.raises(Limited):
        rate_limit.attempt_all(migrated, (FIVE_PER_QUARTER, "a"), (OTHER_RULE, "b"))

    assert [r[0] for r in rows(migrated)] == ["other_rule"]  # nothing is left of the first count


def test_once_in_is_a_sliding_window(migrated, clock):
    rule = Rule(rate_limit.DAY_ACTIONS[1], 1, timedelta(days=1))
    assert rate_limit.once_in(migrated, rule, "x") is True
    assert rate_limit.once_in(migrated, rule, "x") is False
    assert rate_limit.once_in(migrated, rule, "y") is True  # another key

    clock.advance(hours=23, minutes=59)  # past midnight, not yet a day
    rate_limit.attempt(migrated, OTHER_RULE, "x")  # the sweep runs, and keeps it
    assert rate_limit.once_in(migrated, rule, "x") is False

    clock.advance(minutes=1)
    assert rate_limit.once_in(migrated, rule, "x") is True
