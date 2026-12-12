"""Asking a player for contact. Verified scouts only.

The order of the checks is the point of this file, so that no answer says more
than it should:
1. 401, not signed in.
2. 429, the count. It is made before anything is looked up.
3. 403, not a scout.
4. 403, the email address is not confirmed, or MetrikXI has not verified the
   scout. Both come before any profile is read: every address gets the same answer.
5. 422, the shape of the request. It gives the day's count back.
6. The player: 404 for every profile that cannot be asked, then 409.
"""

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, ValidationError

from app.security import (
    Connection, check_origin, client_ip, current_user, require_json, require_role,
)
from app.services import rate_limit
from app.talents import access, age, errors, limits, request_repository, request_rules
from app.talents.public import PUBLIC_ID
from app.talents.schemas import LongestText

router = APIRouter(prefix="/talents", tags=["talents"], dependencies=[Depends(check_origin)])

SignedIn = Annotated[dict, Depends(current_user)]


class RequestIn(BaseModel):
    """A reason and a message. Who sends it and who gets it are never in the body."""

    model_config = ConfigDict(extra="forbid")

    reason: Literal[request_rules.REASONS]
    note: LongestText


class RequestSent(BaseModel):
    request_id: UUID
    status: Literal["pending"] = "pending"


def count_request(request: Request, user: SignedIn, connection: Connection):
    """Count one attempt. Returns the day's count, so that a 422 can give it back."""
    who = str(user["user_id"])
    try:
        day, *_ = rate_limit.attempt_all(
            connection,
            # The day first: when it is used up, Retry-After says tomorrow.
            (limits.REQUEST_BY_USER_DAY, who),
            (limits.REQUEST_BY_USER_HOUR, who),
            (limits.REQUEST_BY_IP, client_ip(request)),
        )
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)
    return day


def require_verified_scout(user: SignedIn):
    if access.can_request(user):
        return
    if not user["email_verified"]:
        raise errors.request_email_not_verified()
    raise errors.scout_not_verified()


def checked(body):
    """The reason and the cleaned note, or a 422 that never repeats what was sent.

    The body is checked here and not by FastAPI, so that the route can give the
    day's count back when it is wrong.
    """
    try:
        sent = RequestIn.model_validate(body)
    except ValidationError as error:
        raise RequestValidationError(
            [{**problem, "loc": ("body", *problem["loc"])} for problem in error.errors()]
        )
    note, problem = request_rules.clean_note(sent.note)
    if problem:
        raise errors.unprocessable([problem])
    return sent.reason, note


# The dependencies run in this order, before the function itself.
@router.post(
    "/{public_id}/requests", status_code=201, response_model=RequestSent,
    dependencies=[
        Depends(count_request), Depends(require_role("scout")),
        Depends(require_verified_scout), Depends(require_json),
    ],
)
def send_request(public_id: str, user: SignedIn, connection: Connection,
                 day: Annotated[rate_limit.Attempt, Depends(count_request)],
                 body: Annotated[Any, Body()] = None):
    try:
        reason, note = checked(body)
    except Exception:
        rate_limit.give_back(connection, day)
        raise
    if not PUBLIC_ID.fullmatch(public_id):
        raise errors.profile_not_found()

    with connection.transaction():
        profile_id = request_repository.lock_target(
            connection, public_id=UUID(public_id),
            born_by=age.latest_birth_date(age.ADULT_AGE, age.today()),
            discoverer=access.can_discover(user),
        )
        if profile_id is None:
            raise errors.profile_not_found()
        pair = {"scout_user_id": user["user_id"], "profile_id": profile_id}
        request_repository.expire_old(connection, **pair)
        refused = request_rules.refusal(**request_repository.standing(connection, **pair))
        if refused == request_rules.OPEN:
            raise errors.request_open()
        if refused:
            raise errors.request_not_possible()
        request_id = request_repository.add_request(
            connection, **pair, reason=reason, note=note
        )
    return RequestSent(request_id=request_id)
