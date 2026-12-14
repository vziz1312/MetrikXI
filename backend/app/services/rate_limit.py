"""Counting attempts in the database, so limits survive a restart and hold across workers.

A limit is a number of attempts per fixed time window, for one key (an address
and/or a network address). The key is stored only as a hash, so the table holds
no email address or IP address. Counters are deleted once they are old.

Nothing is ever stored on the account itself: a limit stops one source for a
while, it never locks the owner out of their account.
"""

import hashlib
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone


@dataclass(frozen=True)
class Rule:
    action: str
    limit: int
    window: timedelta


# Only failed log-ins count: a correct one gives its attempt back.
LOGIN_BY_IP = Rule("login_ip", 20, timedelta(minutes=15))
LOGIN_BY_EMAIL_AND_IP = Rule("login_email_ip", 5, timedelta(minutes=15))
SIGN_UP_BY_IP = Rule("sign_up_ip", 5, timedelta(hours=1))

# Emails with a secret link. Counted whether or not the address has an account.
RESET_BY_EMAIL = Rule("reset_email", 3, timedelta(hours=1))
RESET_BY_IP = Rule("reset_ip", 10, timedelta(hours=1))
VERIFY_BY_USER = Rule("verify_user", 3, timedelta(hours=1))
VERIFY_BY_IP = Rule("verify_ip", 10, timedelta(hours=1))
# Links that did not work (unknown, used or expired). A link that works gives its attempt back.
LINK_FAILURES_BY_IP = Rule("link_failures_ip", 10, timedelta(hours=1))
# Wrong passwords when deleting one's own account. The right one gives its attempt back.
DELETE_FAILURES_BY_USER = Rule("delete_failures_user", 5, timedelta(minutes=15))

KEEP_FOR = timedelta(hours=2)  # longer than any window above

# Counters with a window of a day are kept longer, or the sweep in attempt()
# would empty them after two hours and the day would start again. A rule with
# such a window must list its action here.
DAY_ACTIONS = ("contact_request_day", "contact_request_mail", "shadow_save_day")
KEEP_DAY_FOR = timedelta(hours=25)  # longer than a day


@dataclass(frozen=True)
class Attempt:
    """One counted attempt, so that it can be given back."""

    rule: Rule
    key_hash: bytes
    window_start: datetime


class Limited(Exception):
    def __init__(self, retry_after):
        super().__init__("Too many attempts.")
        self.retry_after = retry_after  # whole seconds until the window ends


def now():
    return datetime.now(timezone.utc)


def key_hash(rule, *parts):
    """A hash of the rule and the parts. Each part is length-prefixed, so
    ("a", "bc") and ("ab", "c") are different keys."""
    text = "".join(f"{len(part)}:{part}" for part in (rule.action, *parts))
    return hashlib.sha256(text.encode("utf-8")).digest()


def window_start(rule, moment):
    """Windows are fixed slots counted from 1970, so every worker agrees on them."""
    seconds = int(rule.window.total_seconds())
    epoch = int(moment.timestamp())
    return datetime.fromtimestamp(epoch - epoch % seconds, tz=timezone.utc)


def attempt(connection, rule, *parts):
    """Count one attempt. Raises Limited if that is more than the rule allows.

    The count is made first and in one step, so attempts made at the same
    moment cannot slip past the limit together.
    """
    moment = now()
    start = window_start(rule, moment)
    key = key_hash(rule, *parts)
    connection.execute(
        "DELETE FROM accounts.auth_attempts WHERE window_start < %s "
        "AND (action <> ALL(%s) OR window_start < %s)",
        (moment - KEEP_FOR, list(DAY_ACTIONS), moment - KEEP_DAY_FOR),
    )
    counted = connection.execute(
        "INSERT INTO accounts.auth_attempts (action, key_hash, window_start, attempts) "
        "VALUES (%s, %s, %s, 1) ON CONFLICT (action, key_hash, window_start) "
        "DO UPDATE SET attempts = accounts.auth_attempts.attempts + 1 RETURNING attempts",
        (rule.action, key, start),
    ).fetchone()[0]
    if counted > rule.limit:
        raise Limited(max(1, math.ceil((start + rule.window - moment).total_seconds())))
    return Attempt(rule, key, start)


def once_in(connection, rule, *parts):
    """True, and remembered, if nothing was counted for this key in the last rule.window.

    A sliding window, unlike attempt(): two True answers are never closer together
    than the window. The caller must already hold something that lets only one
    run at a time for this key, or two could both be told True.
    """
    moment = now()
    key = key_hash(rule, *parts)
    recent = connection.execute(
        "SELECT 1 FROM accounts.auth_attempts "
        "WHERE action = %s AND key_hash = %s AND window_start > %s",
        (rule.action, key, moment - rule.window),
    ).fetchone()
    if recent:
        return False
    connection.execute(
        "INSERT INTO accounts.auth_attempts (action, key_hash, window_start, attempts) "
        "VALUES (%s, %s, %s, 1)",
        (rule.action, key, moment),
    )
    return True


def give_back(connection, *attempts):
    """Take back counted attempts: the person was not at fault."""
    for counted in attempts:
        where = "action = %s AND key_hash = %s AND window_start = %s"
        values = (counted.rule.action, counted.key_hash, counted.window_start)
        # A row cannot hold 0, so the last attempt removes the row instead.
        connection.execute(
            "WITH reduced AS (UPDATE accounts.auth_attempts SET attempts = attempts - 1 "
            f"WHERE {where} AND attempts > 1 RETURNING 1) "
            f"DELETE FROM accounts.auth_attempts WHERE {where} "
            "AND NOT EXISTS (SELECT 1 FROM reduced)",
            values + values,
        )


def forget(connection, rule, *parts):
    """Clear every counter for this key, in every window."""
    connection.execute(
        "DELETE FROM accounts.auth_attempts WHERE action = %s AND key_hash = %s",
        (rule.action, key_hash(rule, *parts)),
    )


def attempt_all(connection, *checks):
    """Count one attempt for each (rule, *key parts) given, in order.

    If one of them is over its limit, the ones already counted are given back
    (a blocked attempt uses no other budget) and Limited is raised. Returns the
    counted attempts, in the same order.
    """
    counted = []
    try:
        for rule, *parts in checks:
            counted.append(attempt(connection, rule, *parts))
    except Limited:
        give_back(connection, *counted)
        raise
    return counted
