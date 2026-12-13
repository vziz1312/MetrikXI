"""Shared by the contact request API tests. Every person here is invented."""

import json
from itertools import count
from uuid import uuid4

from talent_helpers import browser_for, user_id

UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
NOT_FOUND = {"detail": "Profile not found."}
NOTE = "We would like to watch you play."

_addresses = count(1)


def url(public_id):
    return f"/talents/{public_id}/requests"


def send(browser, public_id, note=NOTE, reason="trial", **options):
    return browser.post(url(public_id), json={"reason": reason, "note": note}, **options)


def post_json(browser, public_id, body):
    """Send any JSON value, null included (json=None would send no body at all)."""
    return browser.post(url(public_id), content=json.dumps(body),
                        headers={"Content-Type": "application/json"})


def address(number=None):
    """A network address. Each call without a number gives a new one."""
    number = next(_addresses) if number is None else number
    return (f"198.51.{number // 250}.{number % 250 + 1}", 50000)


def scout(db, **options):
    """A signed-in verified scout on their own network address: (browser, user_id)."""
    email = options.pop("email", f"{uuid4().hex}@example.com")
    options.setdefault("client", address())
    browser = browser_for(db, "scout", email, **options)
    return browser, user_id(db, email)


def profile_id(db, public_id):
    return db.execute("SELECT profile_id FROM talents.profiles WHERE public_id = %s",
                      (public_id,)).fetchone()[0]


def add_request(db, scout_user_id, public_id, *, status="pending", days_old=0,
                decided_days_ago=None, blocked=False):
    """A request written straight to the table, made in the past."""
    if status != "pending" and decided_days_ago is None:
        decided_days_ago = days_old
    db.execute(
        "INSERT INTO talents.contact_requests (scout_user_id, profile_id, reason, note, status, "
        "blocked, created_at, decided_at) VALUES (%s, %s, 'hello', 'Earlier.', %s, %s, "
        "now() - make_interval(days => %s), now() - make_interval(days => %s))",
        (scout_user_id, profile_id(db, public_id), status, blocked,
         max(days_old, decided_days_ago or 0), decided_days_ago),
    )


def set_signal(db, public_id, status):
    """The player's choice, written straight to the table. None is "not chosen"."""
    db.execute(
        "INSERT INTO talents.signals (profile_id, status, open_to_trials) VALUES (%s, %s, %s) "
        "ON CONFLICT (profile_id) DO UPDATE SET status = EXCLUDED.status, "
        "open_to_trials = EXCLUDED.open_to_trials",
        (profile_id(db, public_id), status, status in ("trials", "abroad")),
    )


def stored(db):
    return db.execute(
        "SELECT scout_user_id, profile_id, reason, note, status, blocked, decided_at "
        "FROM talents.contact_requests ORDER BY request_id").fetchall()
