"""Account rules that need no database: email, age and session tokens."""

import hashlib
import re
import secrets
import unicodedata
from datetime import date, datetime, timedelta, timezone

IDLE_LIMIT = timedelta(days=7)  # a session unused for this long ends
ABSOLUTE_LIMIT = timedelta(days=30)  # and no session lasts longer than this

ADULT_AGE = 18
OLDEST_AGE = 120  # anything older is a typing mistake

# Plain letters, digits and the usual symbols only. Accented or look-alike
# letters are refused, so two people cannot sign up as near-identical addresses.
EMAIL_PART = r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?"
EMAIL = re.compile(rf"[A-Za-z0-9.!#$%&'*+/=?^_`{{|}}~-]+@{EMAIL_PART}(?:\.{EMAIL_PART})+")
LONGEST_EMAIL = 254


def today():
    return datetime.now(timezone.utc).date()


def normalize_email(raw):
    """One address, one spelling: trimmed and in lower case."""
    return unicodedata.normalize("NFKC", raw).strip().lower()


def is_valid_email(email):
    """For an address already put through normalize_email."""
    return len(email) <= LONGEST_EMAIL and EMAIL.fullmatch(email) is not None


def age_on(born, on):
    """Whole years. Someone born on 29 February turns a year older on 1 March."""
    return on.year - born.year - ((on.month, on.day) < (born.month, born.day))


def date_of_birth_problem(born, on):
    """Why this date of birth cannot sign up, or None. The date is never kept or shown."""
    if born > on or age_on(born, on) > OLDEST_AGE:
        return "Enter a valid date of birth."
    if age_on(born, on) < ADULT_AGE:
        return f"MetrikXI is for people aged {ADULT_AGE} and over for now."
    return None


def new_session_token():
    """The secret kept in the cookie. 256 random bits."""
    return secrets.token_urlsafe(32)


def new_email_token():
    """The secret in a link we email. 256 random bits, safe to put in a web address."""
    return secrets.token_urlsafe(32)


EMAIL_TOKEN_LIFETIME = timedelta(minutes=30)


def hash_token(token):
    """What the database keeps instead of the token."""
    return hashlib.sha256(token.encode("utf-8")).digest()
