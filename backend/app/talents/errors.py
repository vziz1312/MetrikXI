"""The error answers the talent endpoints give. None of them contains what was sent."""

from fastapi import HTTPException

TOO_MANY_MESSAGE = "Too many attempts. Try again later."


def too_many(limited):
    """429, with the time to wait. It does not say which limit was reached."""
    return HTTPException(
        status_code=429, detail=TOO_MANY_MESSAGE, headers={"Retry-After": str(limited.retry_after)}
    )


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
