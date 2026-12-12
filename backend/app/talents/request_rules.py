"""The rules of a contact request. Pure: no database, no web code.

The numbers live here. The database holds only what must be true of one row
(db/migrations/007_contact_requests.sql).
"""

from datetime import timedelta

from app.talents import profile_rules, text

# The four chips on the request form. The same list as the CHECK in 007.
REASONS = ("trial", "watch_match", "more_clips", "hello")

PENDING_EXPIRES_AFTER = timedelta(days=30)  # an unanswered request stops counting
WAIT_AFTER_DECLINE = timedelta(days=90)     # before the same scout may ask again
MOST_PENDING = 20                           # unanswered requests one player can hold

# Why a request is refused. A scout is told these two things and no more.
OPEN = "open"
NOT_POSSIBLE = "not_possible"


def refusal(*, open_request, declined_recently, blocked, pending):
    """None if a new request may be sent, else OPEN or NOT_POSSIBLE.

    open_request: this scout has a pending or accepted request to this player.
    declined_recently: one was declined less than WAIT_AFTER_DECLINE ago.
    blocked: the player reported one of this scout's requests, at any time.
    pending: how many unanswered requests the player holds, from anyone.
    """
    if open_request:
        return OPEN
    if declined_recently or blocked or pending >= MOST_PENDING:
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
