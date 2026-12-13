"""The rules of a contact request. Pure: no database, no web code.

The numbers live here. The database holds only what must be true of one row
(db/migrations 007 and 008).
"""

import re
from datetime import timedelta
from urllib.parse import urlsplit

from app.services import auth
from app.talents import profile_rules, text

# The four chips on the request form. The same list as the CHECK in 007.
REASONS = ("trial", "watch_match", "more_clips", "hello")

PENDING_EXPIRES_AFTER = timedelta(days=30)  # an unanswered request stops counting
WAIT_AFTER_DECLINE = timedelta(days=90)     # before the same scout may ask again
MOST_PENDING = 20                           # unanswered requests one player can hold

# Why a request is refused. A scout is told these two things and no more.
OPEN = "open"
NOT_POSSIBLE = "not_possible"


def refusal(*, open_request, declined_recently, blocked, pending, not_looking):
    """None if a new request may be sent, else OPEN or NOT_POSSIBLE.

    open_request: this scout has a pending or accepted request to this player.
    declined_recently: one was declined less than WAIT_AFTER_DECLINE ago.
    blocked: the player reported one of this scout's requests, at any time.
    pending: how many unanswered requests the player holds, from anyone.
    not_looking: the player's signal says "not right now".
    """
    if open_request:
        return OPEN
    if declined_recently or blocked or pending >= MOST_PENDING or not_looking:
        return NOT_POSSIBLE
    return None


def clean_note(value):
    """(the note to save, None) or (None, the Problem to answer with)."""
    checked = text.clean_text("request_note", value)
    if checked.error:
        code, message = checked.error, text.message("request_note", checked.error)
    elif checked.value is None:
        code, message = "required", "Write a message."
    else:
        return checked.value, None
    return None, profile_rules.Problem("note", code, message)


# --- What a talent shares ------------------------------------------------------

# The same list as the CHECK in 008.
KINDS = ("email", "phone", "link", "text")
MOST_CONTACTS = 3

PHONE = re.compile(r"[0-9+ ]{7,20}")
HTTPS = "https://"

WRONG_VALUE = {
    "email": ("invalid_email", "Enter a valid email address."),
    "phone": ("invalid_phone", "Use 7 to 20 digits, spaces or +."),
    "link": ("invalid_link", "Enter a full link that starts with https://."),
}


def _is_web_link(value):
    """https, a host with a dot, and no name before it: in "https://bank.com@evil.net"
    the part that is read first is not where the link goes."""
    if not value.startswith(HTTPS) or any(c.isspace() for c in value):
        return False
    try:
        parts = urlsplit(value)
        host = parts.hostname
    except ValueError:
        return False
    return "@" not in parts.netloc and host is not None and "." in host.strip(".")


def clean_contact(kind, value):
    """(the value to save, None) or (None, (code, message)). Neither holds what was typed."""
    field = "contact_text" if kind == "text" else "contact_value"
    checked = text.clean_text(field, value)
    if checked.error:
        return None, (checked.error, text.message(field, checked.error))
    cleaned = checked.value
    if cleaned is None:
        return None, ("required", "Write something to share.")
    if kind == "email" and not auth.is_valid_email(cleaned):
        return None, WRONG_VALUE[kind]
    if kind == "phone" and not (PHONE.fullmatch(cleaned) and re.search("[0-9]", cleaned)):
        return None, WRONG_VALUE[kind]
    if kind == "link":
        if cleaned[:len(HTTPS)].lower() == HTTPS:  # phones like to capitalise it
            cleaned = HTTPS + cleaned[len(HTTPS):]
        if not _is_web_link(cleaned):
            return None, WRONG_VALUE[kind]
    return cleaned, None
