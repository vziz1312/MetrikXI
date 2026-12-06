"""Checking and hashing passwords. A password is never logged, printed or stored.

The rules: 10 to 128 characters after Unicode normalisation (NFKC), no other
composition rules, and not in the list of common passwords. Hashes are Argon2id.
"""

import contextlib
import functools
import secrets
import threading
import unicodedata
from pathlib import Path

from argon2 import PasswordHasher, profiles
from argon2.exceptions import InvalidHashError, VerificationError

MIN_LENGTH = 10
MAX_LENGTH = 128  # also keeps a huge password from costing us time and memory

COMMON_PASSWORDS = Path(__file__).resolve().parents[1] / "data" / "common-passwords.txt"

# Argon2id with the RFC 9106 low-memory profile: 3 passes over 64 MiB, 4 lanes.
_hasher = PasswordHasher.from_parameters(profiles.RFC_9106_LOW_MEMORY)


# Each hash or check takes 64 MiB, so only a few may run at once; the rest wait
# a little, then are turned away. Otherwise a burst of requests could use all
# the memory. (The limit is per server process.)
MAX_AT_ONCE = 4
WAIT_SECONDS = 5
_slots = threading.BoundedSemaphore(MAX_AT_ONCE)


class PasswordRejected(ValueError):
    """The message is safe to show to the person. It never contains the password."""


class TooBusy(Exception):
    """Every hashing slot stayed taken for WAIT_SECONDS. Nothing was checked."""


@contextlib.contextmanager
def _slot():
    if not _slots.acquire(timeout=WAIT_SECONDS):
        raise TooBusy
    try:
        yield
    finally:
        _slots.release()


def _hash(text):
    with _slot():
        return _hasher.hash(text)


def normalize(password):
    """The same text typed in different ways (full-width letters, accents) hashes alike."""
    return unicodedata.normalize("NFKC", password)


@functools.cache
def _common_passwords():
    lines = COMMON_PASSWORDS.read_text(encoding="utf-8").splitlines()
    return frozenset(line.strip().casefold() for line in lines if line.strip())


def password_problem(password, email=None):
    """Why this password cannot be used, or None if it can.

    email, if given, is the person's address: the password must not be that.
    """
    password = normalize(password)
    if len(password) < MIN_LENGTH:
        return f"Use at least {MIN_LENGTH} characters."
    if len(password) > MAX_LENGTH:
        return f"Use at most {MAX_LENGTH} characters."
    if password.casefold() in _common_passwords():
        return "That password is too common. Choose another one."
    if email and password.casefold() == normalize(email).strip().casefold():
        return "Use a password that is different from your email address."
    return None


def hash_password(password):
    """The Argon2id hash to store. Raises PasswordRejected if the password breaks a rule."""
    problem = password_problem(password)
    if problem:
        raise PasswordRejected(problem)
    return _hash(normalize(password))


def needs_rehash(stored_hash):
    """True if the hash was made with older settings than ours."""
    return _hasher.check_needs_rehash(stored_hash)


def verify_password(password, stored_hash):
    """True only if the password matches. Never raises for a wrong or unusable input."""
    password = normalize(password)
    if len(password) > MAX_LENGTH:
        return False  # no real password is this long, and we will not spend time on it
    try:
        with _slot():
            return _hasher.verify(stored_hash, password)
    except (VerificationError, InvalidHashError):  # wrong password, or a hash we cannot read
        return False


@functools.cache
def _dummy_hash():
    """A hash nobody knows the password for. Made with our current settings."""
    return _hash(secrets.token_urlsafe(32))


def verify_login(password, stored_hash):
    """Check a log-in and say whether the stored hash should be replaced.

    Pass stored_hash=None for an email with no account: the same work is done
    against a dummy hash, so the time taken does not reveal whether the account
    exists. Returns (matched, new_hash): new_hash is a fresh hash to save, or
    None when nothing needs saving.
    """
    matched = verify_password(password, stored_hash or _dummy_hash())
    if stored_hash is None or not matched:
        return False, None
    if needs_rehash(stored_hash):
        # Not hash_password: someone who signed up under older rules must still get in.
        try:
            return True, _hash(normalize(password))
        except TooBusy:
            return True, None  # a correct password still gets in; the hash is replaced next time
    return True, None
