"""Password hashing tests. Every password here is invented. No database is used."""

import logging
import threading
import time

import pytest
from argon2 import PasswordHasher

from app.services import passwords
from app.services.passwords import PasswordRejected

GOOD = "kV9#xQ2$pL-fish"  # long enough, and in no list
WEAK_HASHER = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)  # cheap, older settings


# --- The hash --------------------------------------------------------------


def test_the_hash_is_argon2id_with_the_chosen_settings():
    stored = passwords.hash_password(GOOD)

    assert stored.startswith("$argon2id$v=19$m=65536,t=3,p=4$")
    assert GOOD not in stored


def test_the_same_password_gets_a_different_hash_each_time():
    assert passwords.hash_password(GOOD) != passwords.hash_password(GOOD)


def test_the_right_password_matches_and_a_wrong_one_does_not():
    stored = passwords.hash_password(GOOD)

    assert passwords.verify_password(GOOD, stored)
    assert not passwords.verify_password(GOOD.upper(), stored)
    assert not passwords.verify_password(GOOD + " ", stored)  # spaces count


def test_spaces_are_allowed_and_kept():
    phrase = " correct horse battery staple "
    stored = passwords.hash_password(phrase)

    assert passwords.verify_password(phrase, stored)
    assert not passwords.verify_password(phrase.strip(), stored)


# --- Normalisation ---------------------------------------------------------


def test_the_same_text_typed_differently_matches():
    stored = passwords.hash_password("Café-Noir-2030")  # one é character

    assert passwords.verify_password("Café-Noir-2030", stored)  # e plus an accent mark
    assert passwords.verify_password("Ｃａｆé-Ｎｏｉｒ-２０３０", stored)  # full-width letters


# --- Length ----------------------------------------------------------------


@pytest.mark.parametrize("password, allowed", [
    ("x" * 9, False),
    ("kV9#xQ2$pL", True),  # exactly 10
    ("🙂" * 10, True),  # characters, not bytes
    ("🙂" * 9, False),
    ("kV9#" * 32, True),  # exactly 128
    ("kV9#" * 32 + "x", False),
])
def test_length_limits(password, allowed):
    assert (passwords.password_problem(password) is None) is allowed


def test_the_length_is_counted_after_normalisation():
    # Ten "ﬁ" ligatures are 10 characters, but become 20 letters, so they pass.
    # Sixty-five of them become 130 letters, so they do not.
    assert passwords.password_problem("ﬁ" * 10) is None
    assert "at most" in passwords.password_problem("ﬁ" * 65)


def test_a_password_over_the_cap_is_never_hashed_or_checked(counting):
    stored = passwords.hash_password(GOOD)

    assert not passwords.verify_password("kV9#" * 40, stored)
    assert counting.checks == 0
    with pytest.raises(PasswordRejected):
        passwords.hash_password("kV9#" * 40)


# --- Common passwords ------------------------------------------------------


def test_the_common_password_list_is_loaded():
    common = passwords._common_passwords()

    assert len(common) > 2000
    assert all(len(word) >= passwords.MIN_LENGTH for word in common)


@pytest.mark.parametrize("password", [
    "ana.invented@example.com",
    "Ana.Invented@Example.com",  # case is ignored
    "ＡＮＡ.ＩＮＶＥＮＴＥＤ@example.com",  # so are full-width letters
])
def test_the_email_address_is_not_a_password(password):
    assert "different from your email" in passwords.password_problem(
        password, email="ana.invented@example.com"
    )
    assert passwords.password_problem(password) is None  # fine for anyone else
    assert passwords.password_problem(password + "x", email="ana.invented@example.com") is None


@pytest.mark.parametrize("password", [
    "1234567890",
    "QWERTYUIOP",  # case is ignored
    "１２３４５６７８９０",  # full-width digits become 1234567890
])
def test_a_common_password_is_refused(password):
    assert "too common" in passwords.password_problem(password)
    with pytest.raises(PasswordRejected, match="too common"):
        passwords.hash_password(password)


def test_the_licence_note_stays_with_the_list():
    note = (passwords.COMMON_PASSWORDS.parent / "SecLists-LICENSE.txt").read_text(encoding="utf-8")

    assert "MIT License" in note
    assert "Daniel Miessler" in note
    assert "SecLists" in note


# --- Log-in checks, the dummy hash and rehashing ---------------------------


def test_a_correct_login_needs_no_new_hash_when_the_settings_are_current():
    stored = passwords.hash_password(GOOD)

    assert passwords.verify_login(GOOD, stored) == (True, None)


def test_a_wrong_password_fails_with_no_new_hash():
    assert passwords.verify_login("wrong-password-1", passwords.hash_password(GOOD)) == (False, None)


def test_an_unknown_email_does_the_same_work_as_a_wrong_password(counting):
    stored = passwords.hash_password(GOOD)

    assert passwords.verify_login("wrong-password-1", stored) == (False, None)
    assert counting.checks == 1
    assert passwords.verify_login(GOOD, None) == (False, None)  # no account

    assert counting.checks == 2  # the unknown email cost one hash check too


def test_the_dummy_hash_never_matches_and_matches_our_settings():
    dummy = passwords._dummy_hash()

    assert dummy.startswith("$argon2id$v=19$m=65536,t=3,p=4$")
    assert not passwords.needs_rehash(dummy)
    assert passwords.verify_login("", None) == (False, None)


def test_an_older_hash_is_replaced_after_a_correct_login():
    old = WEAK_HASHER.hash(GOOD)
    assert passwords.needs_rehash(old)

    matched, new_hash = passwords.verify_login(GOOD, old)

    assert matched
    assert passwords.verify_password(GOOD, new_hash)
    assert not passwords.needs_rehash(new_hash)


def test_an_older_hash_is_kept_after_a_wrong_password():
    assert passwords.verify_login("wrong-password-1", WEAK_HASHER.hash(GOOD)) == (False, None)


def test_a_password_that_is_now_refused_can_still_log_in_and_is_rehashed():
    old = WEAK_HASHER.hash("1234567890")  # chosen before the common-password rule

    matched, new_hash = passwords.verify_login("1234567890", old)

    assert matched
    assert passwords.verify_password("1234567890", new_hash)


@pytest.mark.parametrize("stored", ["", "not a hash", "$argon2id$garbage"])
def test_an_unreadable_stored_hash_fails_quietly(stored):
    assert passwords.verify_password(GOOD, stored) is False
    assert passwords.verify_login(GOOD, stored) == (False, None)


# --- A password is never shown ---------------------------------------------


def test_nothing_is_logged_or_printed(caplog, capsys):
    secret = "Zq7!unique-secret-phrase"
    caplog.set_level(logging.DEBUG)

    stored = passwords.hash_password(secret)
    passwords.verify_login(secret, stored)
    passwords.verify_login("another-secret-9", stored)
    passwords.verify_login(secret, None)
    with pytest.raises(PasswordRejected):
        passwords.hash_password("short")

    output = capsys.readouterr()
    assert secret not in caplog.text
    assert secret not in output.out + output.err


def test_a_refusal_message_does_not_contain_the_password():
    secret = "1234567890"

    with pytest.raises(PasswordRejected) as refused:
        passwords.hash_password(secret)

    assert secret not in str(refused.value)
    assert secret not in repr(refused.value)


# --- Only a few hashes at once ---------------------------------------------


class SlowHasher:
    """Pretends to hash, slowly, and notes how many were running together."""

    def __init__(self):
        self.running = 0
        self.most = 0
        self.lock = threading.Lock()

    def work(self):
        with self.lock:
            self.running += 1
            self.most = max(self.most, self.running)
        time.sleep(0.05)
        with self.lock:
            self.running -= 1

    def hash(self, text):
        self.work()
        return "$argon2id$fake"

    def verify(self, *arguments):
        self.work()
        return True


def test_only_a_few_hashes_run_at_once(monkeypatch):
    slow = SlowHasher()
    monkeypatch.setattr(passwords, "_hasher", slow)
    monkeypatch.setattr(passwords, "_slots", threading.BoundedSemaphore(2))

    threads = [threading.Thread(target=passwords.verify_password, args=(GOOD, "stored"))
               for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert slow.most == 2  # as many as allowed, never more


def test_the_limit_is_four_by_default():
    assert passwords.MAX_AT_ONCE == 4
    assert passwords.WAIT_SECONDS == 5


@pytest.fixture
def full(monkeypatch):
    slots = threading.BoundedSemaphore(1)
    slots.acquire()
    monkeypatch.setattr(passwords, "_slots", slots)
    monkeypatch.setattr(passwords, "WAIT_SECONDS", 0.05)
    return slots


def test_when_every_slot_is_taken_the_caller_is_turned_away(full):
    stored = WEAK_HASHER.hash(GOOD)

    with pytest.raises(passwords.TooBusy):
        passwords.hash_password(GOOD)
    with pytest.raises(passwords.TooBusy):
        passwords.verify_password(GOOD, stored)  # not a quiet "wrong password"
    with pytest.raises(passwords.TooBusy):
        passwords.verify_login(GOOD, None)


def test_a_waiting_caller_gets_in_once_a_slot_is_free(monkeypatch):
    stored = passwords.hash_password(GOOD)
    slots = threading.BoundedSemaphore(1)
    slots.acquire()
    monkeypatch.setattr(passwords, "_slots", slots)
    monkeypatch.setattr(passwords, "WAIT_SECONDS", 5)
    threading.Timer(0.1, slots.release).start()

    assert passwords.verify_password(GOOD, stored) is True  # it waited, then ran


def test_a_slot_is_given_back_after_a_wrong_password_and_after_an_unreadable_hash(monkeypatch):
    monkeypatch.setattr(passwords, "_slots", threading.BoundedSemaphore(1))
    stored = passwords.hash_password(GOOD)

    for _ in range(3):
        assert not passwords.verify_password("wrong-password-1", stored)
        assert not passwords.verify_password(GOOD, "not a hash")
    assert passwords.verify_password(GOOD, stored)  # still room


def test_a_correct_password_gets_in_even_if_there_is_no_room_to_rehash(monkeypatch):
    old = WEAK_HASHER.hash(GOOD)

    class OneSlot:  # lets the check through, then is full
        allowed = 1

        def acquire(self, timeout=None):
            self.allowed, was = max(0, self.allowed - 1), self.allowed
            return was > 0

        def release(self):
            pass

    monkeypatch.setattr(passwords, "_slots", OneSlot())

    assert passwords.verify_login(GOOD, old) == (True, None)
