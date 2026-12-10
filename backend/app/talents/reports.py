"""Reporting a profile. One route, and nothing here ever gives a report back.

Who may report: a signed-in person with a confirmed email address, and only a
profile they can open. Every profile they cannot report gives the very same 404
as the profile page, their own included, so this route tells nothing about which
profiles exist.

A report hides nothing by itself. The owner reads it with app.cli.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict

from app.schemas import Message
from app.security import (
    Connection, check_origin, client_ip, current_user, require_json,
)
from app.services import rate_limit
from app.talents import access, age, errors, limits, profile_rules, report_repository, text
from app.talents.public import PUBLIC_ID, ReadConnection
from app.talents.schemas import LongestText

router = APIRouter(prefix="/talents", tags=["talents"], dependencies=[Depends(check_origin)])

SignedIn = Annotated[dict, Depends(current_user)]

RECEIVED = "Report received."


class ReportIn(BaseModel):
    """What the person writes, and nothing else: no reason, no name, no target."""

    model_config = ConfigDict(extra="forbid")

    note: LongestText


def count_report(request: Request, user: SignedIn, connection: Connection):
    """Counted before anything is checked, so refused and bad attempts count too."""
    try:
        rate_limit.attempt_all(
            connection,
            (limits.REPORT_BY_USER, str(user["user_id"])),
            (limits.REPORT_BY_IP, client_ip(request)),
        )
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)


def require_confirmed_email(user: SignedIn):
    # Asked before the profile is looked up, so the answer is the same for any address.
    if not user["email_verified"]:
        raise errors.confirm_email_first()


def clean_note(value):
    checked = text.clean_text("report_note", value)
    if checked.error:
        code, message = checked.error, text.message("report_note", checked.error)
    elif checked.value is None:
        code, message = "required", "Say what is wrong."
    else:
        return checked.value
    raise errors.unprocessable([profile_rules.Problem("note", code, message)])


# In this order: 401 and the count, then the email, then the shape of the request.
@router.post(
    "/{public_id}/reports", status_code=202, response_model=Message,
    dependencies=[Depends(count_report), Depends(require_confirmed_email), Depends(require_json)],
)
def report_profile(public_id: str, body: ReportIn, user: SignedIn, connection: Connection,
                   reading: ReadConnection):
    note = clean_note(body.note)
    if not PUBLIC_ID.fullmatch(public_id):
        raise errors.profile_not_found()
    profile = report_repository.reportable(
        reading, public_id=UUID(public_id),
        born_by=age.latest_birth_date(age.ADULT_AGE, age.today()),
        discoverer=access.can_discover(user),
    )
    if profile is None or profile["user_id"] == user["user_id"]:
        raise errors.profile_not_found()
    # A second open report is not saved, and gets the very same answer.
    report_repository.add_report(
        connection, profile=profile, reporter_user_id=user["user_id"], note=note
    )
    return Message(message=RECEIVED)
