"""Rate limits on sign-up and log-in, with a fake clock. Every person here is invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import threading

import pytest
from auth_helpers import GOOD, count, log_in, new_browser, sign_up

from app.services import passwords

TOO_MANY = {"detail": "Too many attempts. Try again later."}
BUSY = {"detail": "The server is busy. Try again in a moment."}
ATTACKER = ("198.51.100.66", 4000)
OWNER = ("203.0.113.5", 4001)


def fail(client, times, email="ana@example.com"):
    """Wrong passwords. Every answer must be a plain 401."""
    for _ in range(times):
        assert log_in(client, email, "wrong-password-1").status_code == 401


def attempts(db, kind=""):
    """What is counted, by rule. kind="login" keeps only the log-in rules."""
    rows = db.execute("SELECT action, sum(attempts)::int FROM accounts.auth_attempts "
                      "WHERE action LIKE %s GROUP BY action", (kind + "%",)).fetchall()
    return dict(rows)


# --- Log-in ----------------------------------------------------------------


def test_the_sixth_failed_login_is_refused_with_a_retry_time(client, db, clock):
    sign_up(client)
    fail(client, 5)

    response = log_in(client, password="wrong-password-1")

    assert response.status_code == 429
    assert response.json() == TOO_MANY
    assert response.headers["retry-after"] == str(15 * 60)  # to the end of the window


def test_the_retry_time_counts_down_with_the_clock(client, db, clock):
    sign_up(client)
    clock.advance(minutes=4, seconds=30)
    fail(client, 5)

    assert log_in(client).headers["retry-after"] == str(10 * 60 + 30)


def test_a_blocked_source_is_refused_even_with_the_right_password(client, db, clock):
    sign_up(client)
    fail(client, 5)

    response = log_in(client)  # the correct password

    assert response.status_code == 429
    assert "set-cookie" not in response.headers
    assert count(db, "sessions") == 0


def test_a_blocked_attempt_is_not_checked_at_all(client, db, clock, counting):
    sign_up(client)
    fail(client, 5)
    checked = counting.checks

    log_in(client)

    assert counting.checks == checked


def test_the_block_ends_with_the_window(client, db, clock):
    sign_up(client)
    fail(client, 5)
    assert log_in(client).status_code == 429

    clock.advance(minutes=15)

    assert log_in(client).status_code == 200


def test_nobody_is_locked_out_of_an_account_by_others_guessing_at_it(client, db, clock):
    sign_up(client)
    attacker, owner = new_browser(client=ATTACKER), new_browser(client=OWNER)
    fail(attacker, 5)
    assert log_in(attacker).status_code == 429

    assert log_in(owner).status_code == 200  # the owner, from somewhere else, is fine

    # Nothing is written to the account: there is no lock to set.
    assert db.execute("SELECT disabled_at FROM accounts.users").fetchone() == (None,)


def test_a_blocked_address_can_still_try_other_accounts_until_its_own_cap(client, db, clock):
    sign_up(client)
    fail(client, 5)

    assert log_in(client, "bob@example.com", "wrong-password-1").status_code == 401


def test_twenty_failures_from_one_address_block_it_for_every_email(client, db, clock):
    sign_up(client)
    for number in range(20):
        fail(client, 1, email=f"person{number}@example.com")

    assert log_in(client, "new@example.com", "wrong-password-1").status_code == 429
    assert log_in(client).status_code == 429  # the real account too, from this address
    assert log_in(new_browser(client=OWNER)).status_code == 200  # but not from elsewhere


def test_a_correct_login_starts_the_address_and_email_count_again(client, db, clock):
    sign_up(client)
    fail(client, 4)
    assert log_in(client).status_code == 200

    fail(client, 5)  # five more are allowed, as if the earlier four never happened

    assert log_in(client, password="wrong-password-1").status_code == 429


def test_correct_logins_never_use_up_the_address_budget(client, db, clock):
    sign_up(client)

    for _ in range(25):  # more than the 20 failures that would block the address
        assert log_in(client).status_code == 200

    assert attempts(db, "login") == {}


def test_failures_are_counted_in_both_places_and_a_blocked_attempt_costs_the_address_nothing(
        client, db, clock):
    sign_up(client)
    fail(client, 5)
    assert attempts(db, "login") == {"login_ip": 5, "login_email_ip": 5}

    for _ in range(3):
        assert log_in(client).status_code == 429

    assert attempts(db, "login") == {"login_ip": 5, "login_email_ip": 8}  # the address's count was given back each time


def test_an_email_is_counted_however_it_is_written(client, db, clock):
    sign_up(client)
    for email in ("ana@example.com", "ANA@example.com", " Ana@Example.com ",
                  "ａｎａ@example.com", "ana@example.com"):
        assert log_in(client, email, "wrong-password-1").status_code == 401

    assert log_in(client, "AnA@EXAMPLE.com", "wrong-password-1").status_code == 429


# --- Sign-up ---------------------------------------------------------------


def new_person(client, number):
    return sign_up(client, email=f"person{number}@example.com")


def test_the_sixth_sign_up_in_an_hour_is_refused(client, db, clock):
    for number in range(5):
        assert new_person(client, number).status_code == 202

    response = new_person(client, 5)

    assert response.status_code == 429
    assert response.json() == TOO_MANY
    assert response.headers["retry-after"] == str(60 * 60)
    assert count(db) == 5


def test_a_blocked_sign_up_hashes_nothing(client, db, clock, monkeypatch):
    for number in range(5):
        new_person(client, number)
    monkeypatch.setattr(passwords, "hash_password", pytest.fail)

    assert new_person(client, 5).status_code == 429


def test_a_taken_address_counts_like_any_other(client, db, clock):
    for _ in range(5):
        assert sign_up(client).status_code == 202  # the same address each time

    assert sign_up(client).status_code == 429


def test_a_refused_sign_up_is_not_counted(client, db, clock):
    for _ in range(10):
        assert sign_up(client, password="short").status_code == 422

    for number in range(5):
        assert new_person(client, number).status_code == 202
    assert attempts(db) == {"sign_up_ip": 5}


def test_sign_ups_open_again_after_an_hour(client, db, clock):
    for number in range(5):
        new_person(client, number)
    assert new_person(client, 5).status_code == 429

    clock.advance(hours=1)

    assert new_person(client, 5).status_code == 202


def test_another_address_has_its_own_sign_up_budget(client, db, clock):
    for number in range(5):
        new_person(client, number)

    assert new_person(new_browser(client=OWNER), 5).status_code == 202


def test_log_ins_and_sign_ups_are_counted_apart(client, db, clock):
    for number in range(5):
        new_person(client, number)
    fail(client, 1, email="person0@example.com")

    assert new_person(client, 5).status_code == 429
    assert log_in(client, "person0@example.com", GOOD).status_code == 200


# --- Nothing readable is kept ----------------------------------------------


def test_no_email_or_address_is_stored(client, db, clock):
    sign_up(new_browser(client=ATTACKER))
    fail(new_browser(client=ATTACKER), 2)

    dump = str(db.execute("SELECT * FROM accounts.auth_attempts").fetchall())

    assert dump  # something was counted
    for private in ("ana@example.com", "198.51.100.66", "198.51"):
        assert private not in dump


# --- The address that is counted -------------------------------------------


def test_a_forwarded_header_cannot_be_used_to_dodge_the_limit(client, db, clock, monkeypatch):
    sign_up(client)
    for number in range(5):  # a different claimed address each time
        response = client.post("/auth/login", headers={"X-Forwarded-For": f"9.9.9.{number}"},
                               json={"email": "ana@example.com", "password": "wrong-password-1"})
        assert response.status_code == 401

    response = client.post("/auth/login", headers={"X-Forwarded-For": "9.9.9.200"},
                           json={"email": "ana@example.com", "password": GOOD})

    assert response.status_code == 429  # no proxy is trusted, so the header meant nothing


def test_behind_a_trusted_proxy_each_real_caller_has_their_own_count(client, db, clock, monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXIES", "10.0.0.1")
    sign_up(client)
    proxy = new_browser(client=("10.0.0.1", 4000))

    def login_as(forwarded, password):
        return proxy.post("/auth/login", headers={"X-Forwarded-For": forwarded},
                          json={"email": "ana@example.com", "password": password})

    for number in range(5):  # the caller claims a different left-hand address each time
        assert login_as(f"{number}.1.1.1, 198.51.100.7", "wrong-password-1").status_code == 401

    assert login_as("8.8.8.8, 198.51.100.7", GOOD).status_code == 429
    assert login_as("198.51.100.8", GOOD).status_code == 200  # someone else behind the proxy


# --- A busy server ---------------------------------------------------------


@pytest.fixture
def fill_slots(monkeypatch):
    """Call it to use up every password slot. Waiting then gives up after a moment."""

    def fill():
        slots = threading.BoundedSemaphore(1)
        slots.acquire()
        monkeypatch.setattr(passwords, "_slots", slots)
        monkeypatch.setattr(passwords, "WAIT_SECONDS", 0.05)
        return slots

    return fill


def test_a_busy_server_says_so_and_does_not_count_the_login(client, db, clock, fill_slots,
                                                            monkeypatch):
    sign_up(client)
    original = passwords._slots
    full = fill_slots()

    response = log_in(client)

    assert response.status_code == 503
    assert response.json() == BUSY
    assert response.headers["retry-after"] == "5"
    assert attempts(db, "login") == {}  # the attempt left no trace
    monkeypatch.setattr(passwords, "_slots", original)  # room again
    assert log_in(client).status_code == 200
    full.release()


def test_a_busy_server_does_not_count_a_sign_up(client, db, clock, fill_slots):
    fill_slots()

    response = sign_up(client)

    assert response.status_code == 503
    assert response.json() == BUSY
    assert attempts(db) == {}
    assert count(db) == 0
