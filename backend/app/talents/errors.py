"""The error answers the talent endpoints give. None of them contains what was sent."""

from fastapi import HTTPException

TOO_MANY_MESSAGE = "Too many attempts. Try again later."


def too_many(limited):
    """429, with the time to wait. It does not say which limit was reached."""
    return HTTPException(
        status_code=429, detail=TOO_MANY_MESSAGE, headers={"Retry-After": str(limited.retry_after)}
    )


EMAIL_NOT_VERIFIED = "email_not_verified"
NOT_ADULT = "not_adult"
MISSING_FIELDS = "missing_fields"


def cannot_publish(email_verified, adult, missing):
    """422 for a profile that is not ready to be public: one item per failed gate.

    It says which gate failed and which fields are missing. It never says the age
    or the date of birth.
    """
    items = []
    if not email_verified:
        items.append({"loc": ["body", "email"], "type": "value_error", "code": EMAIL_NOT_VERIFIED,
                      "msg": "Verify your email address before you go public."})
    if not adult:
        items.append({"loc": ["body", "age"], "type": "value_error", "code": NOT_ADULT,
                      "msg": "Only players aged 18 or over can go public."})
    if missing:
        items.append({"loc": ["body", "profile"], "type": "value_error", "code": MISSING_FIELDS,
                      "msg": "Fill in the missing details first.", "fields": list(missing)})
    return HTTPException(status_code=422, detail=items)


def profile_not_found():
    """404 for the public detail. The same for every reason, so it tells nothing."""
    return HTTPException(status_code=404, detail="Profile not found.")


def confirm_email_first():
    """403 for a report from someone whose email address is not confirmed."""
    return HTTPException(status_code=403, detail="Confirm your email address first.")


def _refused(status, loc, kind, code, message):
    """One item in the shape of a 422, so a page can act on the code."""
    return HTTPException(
        status_code=status, detail=[{"loc": [loc], "type": kind, "code": code, "msg": message}]
    )


SCOUT_NOT_VERIFIED = "scout_not_verified"
REQUEST_OPEN = "request_open"
REQUEST_NOT_POSSIBLE = "request_not_possible"


def request_email_not_verified():
    """403 before any profile is looked up, so it is the same for every address."""
    return _refused(403, "account", "forbidden", EMAIL_NOT_VERIFIED,
                    "Confirm your email address first.")


def scout_not_verified():
    """403 before any profile is looked up, so it is the same for every address."""
    return _refused(403, "account", "forbidden", SCOUT_NOT_VERIFIED,
                    "MetrikXI has not verified your scout account yet.")


NOT_PENDING = "not_pending"


def request_not_found():
    """404 for a request that is not in this person's inbox, whatever the reason."""
    return HTTPException(status_code=404, detail="Request not found.")


def request_not_pending():
    """409: it is in the inbox, but it was answered already or has expired."""
    return _refused(409, "request", "conflict", NOT_PENDING,
                    "This request can no longer be answered.")


NOT_ACCEPTED = "not_accepted"


def request_not_accepted():
    """409: contact details can be shared only with a request that was accepted."""
    return _refused(409, "request", "conflict", NOT_ACCEPTED,
                    "Accept this request before you share a contact.")


def bad_contacts(problems):
    """422 for the contact list. Each item says which place and why, never the value.

    `problems` are (index, code, message).
    """
    return HTTPException(status_code=422, detail=[
        {"loc": ["body", "items", index, "value"], "msg": message, "type": "value_error",
         "code": code}
        for index, code, message in problems
    ])


def request_open():
    """409: this scout already has a pending or accepted request to this player."""
    return _refused(409, "request", "conflict", REQUEST_OPEN,
                    "You already have an open request to this player.")


def request_not_possible():
    """409 for every other refusal. One body, with no reason and no date: a scout
    must not learn whether they were declined or reported, or whether the player is
    full or not looking."""
    return _refused(409, "request", "conflict", REQUEST_NOT_POSSIBLE,
                    "You cannot send a request to this player now.")


UNKNOWN_SLOT = "unknown_slot"
SHADOW_XI_FULL = "shadow_xi_full"


def unknown_slot():
    """422 for a slot that the person's formation does not have."""
    return _refused(422, "slot", "value_error", UNKNOWN_SLOT,
                    "Choose a position from this formation.")


def shadow_xi_full():
    """409: the most players are saved already. Only visible ones are counted."""
    return _refused(409, "shadow_xi", "conflict", SHADOW_XI_FULL,
                    "Your Shadow XI is full. Remove a player to save another.")


PROFILE_REQUIRED = "profile_required"


def profile_required():
    """409: the signal and the clips belong to a profile, and this person has none yet."""
    return HTTPException(status_code=409, detail=[{
        "loc": ["profile"], "type": "conflict", "code": PROFILE_REQUIRED,
        "msg": "Start your profile first.",
    }])


def bad_clips(problems, message):
    """422 for the clip list. Each item says which link (by place) and why, never the link.

    `problems` are clips.ClipProblem values; `message` turns a code into a sentence.
    """
    return HTTPException(status_code=422, detail=[
        {"loc": ["body", "urls"] if p.index is None else ["body", "urls", p.index],
         "msg": message(p.code), "type": "value_error", "code": p.code}
        for p in problems
    ])


def unprocessable(problems):
    """422 in the shape the rest of the API uses, plus a short `code` for each field.

    `problems` are profile_rules.Problem values: the field, the code and a plain sentence.
    """
    return HTTPException(
        status_code=422,
        detail=[
            {"loc": ["body", problem.field], "msg": problem.message, "type": "value_error",
             "code": problem.code}
            for problem in problems
        ],
    )
