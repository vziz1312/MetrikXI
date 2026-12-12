"""Contact requests: a verified scout sends one, the player answers it.

The order of the checks is the point of the send route, so that no answer says
more than it should:
1. 401, not signed in.
2. 429, the count. It is made before anything is looked up.
3. 403, not a scout.
4. 403, the email address is not confirmed, or MetrikXI has not verified the
   scout. Both come before any profile is read: every address gets the same answer.
5. 422, the shape of the request. It gives the day's count back.
6. The player: 404 for every profile that cannot be asked, then 409.

The player's own routes: 401, then the count (answers only), then 403 for anyone
who is not a player. A request that is not in their inbox is one 404, whatever
the reason. The "/me/..." paths cannot be read as a profile's ID.
"""

from datetime import datetime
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
from app.talents.public import PUBLIC_ID, ReadConnection
from app.talents.schemas import LongestText, NoBody

router = APIRouter(prefix="/talents", tags=["talents"], dependencies=[Depends(check_origin)])

SignedIn = Annotated[dict, Depends(current_user)]
Player = Annotated[dict, Depends(require_role("player"))]

Shown = Literal["pending", "accepted", "declined"]  # an expired request is never shown


class RequestIn(BaseModel):
    """A reason and a message. Who sends it and who gets it are never in the body."""

    model_config = ConfigDict(extra="forbid")

    reason: Literal[request_rules.REASONS]
    note: LongestText


class RequestSent(BaseModel):
    request_id: UUID
    status: Literal["pending"] = "pending"


class InboxItem(BaseModel):
    """One request, as the player sees it. Never the scout's email or account ID."""

    request_id: UUID
    scout_name: str  # as given by the scout
    reason: str
    note: str
    status: Shown
    created_at: datetime
    decided_at: datetime | None


class InboxCounts(BaseModel):
    pending: int
    accepted: int
    declined: int


class Inbox(BaseModel):
    items: list[InboxItem]
    counts: InboxCounts  # of everything shown, whatever the filter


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


@router.get("/me/requests", response_model=Inbox)
def my_requests(user: Player, connection: ReadConnection, status: Shown | None = None):
    """The player's inbox, newest first. ?status= filters the items, not the counts."""
    rows = request_repository.inbox(connection, owner_user_id=user["user_id"])
    counts = {name: 0 for name in InboxCounts.model_fields}
    for row in rows:
        counts[row["status"]] += 1
    items = [InboxItem(**row) for row in rows if status is None or row["status"] == status]
    return Inbox(items=items, counts=InboxCounts(**counts))


def count_answer(user: SignedIn, connection: Connection):
    """Counted before anything is looked up, so that guessing IDs is limited too."""
    try:
        rate_limit.attempt(connection, limits.REQUEST_ANSWER_BY_USER, str(user["user_id"]))
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)


ANSWERING = [Depends(count_answer), Depends(require_role("player")), Depends(require_json)]


def answer_request(connection, user, request_id, status):
    if not PUBLIC_ID.fullmatch(request_id):
        raise errors.request_not_found()
    mine = {"owner_user_id": user["user_id"], "request_id": UUID(request_id)}
    row = request_repository.answer(connection, **mine, status=status)
    if row is not None:
        return InboxItem(**row)
    if request_repository.in_inbox(connection, **mine):
        raise errors.request_not_pending()
    raise errors.request_not_found()


@router.post("/me/requests/{request_id}/accept", response_model=InboxItem,
             dependencies=ANSWERING)
def accept_request(request_id: str, body: NoBody, user: SignedIn, connection: Connection):
    """Accept. Nothing is shared by this: choosing a contact is a separate step."""
    return answer_request(connection, user, request_id, "accepted")


@router.post("/me/requests/{request_id}/decline", response_model=InboxItem,
             dependencies=ANSWERING)
def decline_request(request_id: str, body: NoBody, user: SignedIn, connection: Connection):
    """Decline. The same scout cannot ask again for 90 days."""
    return answer_request(connection, user, request_id, "declined")
