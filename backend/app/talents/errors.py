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
