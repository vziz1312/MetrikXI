"""Contact requests: a verified scout sends one, the player answers or reports it
and, after accepting, may share a contact.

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

The scout's own routes (scout_router, under /scout): 401, then 403 unless they are
a verified scout. Someone else's request is the same 404 as one that does not exist.
"""

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Body, Depends, Request, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app import settings
from app.schemas import Message
from app.security import (
    Connection, check_origin, client_ip, current_user, require_json, require_role,
)
from app.services import mailer, rate_limit
from app.talents import (
    access, age, errors, limits, request_contact_repository, request_repository, request_rules,
)
from app.talents.public import PUBLIC_ID, ReadConnection
from app.talents.reports import RECEIVED, ReportIn, clean_note
from app.talents.schemas import LongestText, NoBody

router = APIRouter(prefix="/talents", tags=["talents"], dependencies=[Depends(check_origin)])
# Reading only, so no Origin check. The headers come from app.talents.routing.
scout_router = APIRouter(prefix="/scout", tags=["scout"])

SignedIn = Annotated[dict, Depends(current_user)]
Sender = Annotated[mailer.EmailSender, Depends(mailer.get_sender)]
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
    has_contact: bool  # is something shared with the scout now? never what


class InboxCounts(BaseModel):
    pending: int
    accepted: int
    declined: int


class Inbox(BaseModel):
    items: list[InboxItem]
    counts: InboxCounts  # of everything shown, whatever the filter


class ContactItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal[request_rules.KINDS]
    value: LongestText


class ContactIn(BaseModel):
    """Everything to be shared, one to three items. It replaces what was there."""

    model_config = ConfigDict(extra="forbid")

    items: Annotated[list[ContactItem], Field(min_length=1, max_length=request_rules.MOST_CONTACTS)]


class ContactSaved(BaseModel):
    items: list[ContactItem]  # as saved, from what was just sent


class SentItem(BaseModel):
    """One request, as the scout who sent it sees it. No contact, no date of the
    answer (it would say when the wait after a Decline ends) and no block."""

    request_id: UUID
    talent_name: str | None  # null while the profile cannot be opened
    reason: str
    note: str
    status: Literal["pending", "accepted", "declined", "expired"]
    created_at: datetime
    has_contact: bool


class SentList(BaseModel):
    items: list[SentItem]


class SharedContact(BaseModel):
    kind: str
    value: str


class SentDetail(SentItem):
    contact: list[SharedContact] | None  # null unless every condition holds today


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


def address_to_tell(connection, profile_id):
    """Where to send "you have a new request", or None. Call inside the sending
    transaction: the lock on the profile lets one request at a time ask.

    Only to a confirmed address, at most once in 24 hours, and for now only when
    email stays on this computer: real email waits for the lawyer's answer.
    """
    if not settings.mail_is_local():
        return None
    player = request_repository.player_to_email(connection, profile_id=profile_id)
    if player is None:
        return None
    user_id, address = player
    if not rate_limit.once_in(connection, limits.REQUEST_MAIL_BY_PLAYER, str(user_id)):
        return None
    return address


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
                 background: BackgroundTasks, sender: Sender,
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
        address = address_to_tell(connection, profile_id)
    if address:  # sent after the reply, so a failure cannot show in it
        background.add_task(
            mailer.send_safely, sender, mailer.new_request_mail(address), "new_request"
        )
    return RequestSent(request_id=request_id)


@router.get("/me/requests", response_model=Inbox)
def my_requests(user: Player, connection: ReadConnection, status: Shown | None = None):
    """The player's inbox, newest first. ?status= filters the items, not the counts."""
    rows = request_repository.inbox(connection, owner_user_id=user["user_id"])
    counts = {name: 0 for name in InboxCounts.model_fields}
    for row in rows:
        counts[row["status"]] += 1
    shared = request_contact_repository.requests_player_shares(
        connection, owner_user_id=user["user_id"]
    )
    items = [
        InboxItem(**row, has_contact=row["request_id"] in shared)
        for row in rows if status is None or row["status"] == status
    ]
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
        return InboxItem(**row, has_contact=False)  # nothing can be shared before accepting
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


@router.put("/me/requests/{request_id}/contact", response_model=ContactSaved,
            dependencies=ANSWERING)
def share_contact(request_id: str, body: ContactIn, user: SignedIn, connection: Connection):
    """Share up to three contacts with an accepted request, in place of any before."""
    cleaned, problems = [], []
    for index, item in enumerate(body.items):
        value, problem = request_rules.clean_contact(item.kind, item.value)
        if problem:
            problems.append((index, *problem))
        cleaned.append((item.kind, value))
    if problems:
        raise errors.bad_contacts(problems)

    with connection.transaction():
        row_number, status = locked_request(connection, user, request_id)
        if status != "accepted":
            raise errors.request_not_accepted()
        request_contact_repository.replace_contact(
            connection, request_id=row_number, items=cleaned
        )
    return ContactSaved(items=[ContactItem(kind=kind, value=value) for kind, value in cleaned])


def locked_request(connection, user, request_id):
    """(row number, status) of a request in this player's inbox, or the one 404."""
    found = None
    if PUBLIC_ID.fullmatch(request_id):
        found = request_repository.lock_in_inbox(
            connection, owner_user_id=user["user_id"], request_id=UUID(request_id)
        )
    if found is None:
        raise errors.request_not_found()
    return found


@router.delete("/me/requests/{request_id}/contact", status_code=204,
               dependencies=[Depends(count_answer), Depends(require_role("player"))])
def stop_sharing(request_id: str, user: SignedIn, connection: Connection):
    """Stop sharing. Nothing to remove is fine: the answer is the same."""
    with connection.transaction():
        row_number, _ = locked_request(connection, user, request_id)
        request_contact_repository.remove_contact(connection, request_id=row_number)
    return Response(status_code=204)


@router.post("/me/requests/{request_id}/report", status_code=202, response_model=Message,
             dependencies=ANSWERING)
def report_request(request_id: str, body: ReportIn, user: SignedIn, connection: Connection):
    """Report it: the request is declined and this scout can never ask this player
    again. The scout sees "Declined" and nothing else. All of it or none of it."""
    note = clean_note(body.note)  # before the lookup, so a bad note says nothing
    with connection.transaction():
        request_repository.lock_own_profile(connection, owner_user_id=user["user_id"])
        row_number, _ = locked_request(connection, user, request_id)
        for changed in request_repository.block_scout(connection, request_id=row_number):
            request_contact_repository.remove_contact(connection, request_id=changed)
        request_repository.add_report(
            connection, request_id=row_number, reporter_user_id=user["user_id"], note=note
        )
    return Message(message=RECEIVED)


# --- The scout's own requests ------------------------------------------------

VERIFIED_SCOUT = [Depends(require_role("scout")), Depends(require_verified_scout)]


def born_by():
    return age.latest_birth_date(age.ADULT_AGE, age.today())


@scout_router.get("/requests", response_model=SentList, dependencies=VERIFIED_SCOUT)
def my_sent_requests(user: SignedIn, connection: ReadConnection):
    """Newest first. It says whether a contact is there, never what it is."""
    mine = {"scout_user_id": user["user_id"], "born_by": born_by()}
    rows = request_repository.sent_requests(connection, **mine)
    with_contact = request_contact_repository.requests_with_contact(connection, **mine)
    return SentList(items=[
        SentItem(**row, has_contact=row["request_id"] in with_contact) for row in rows
    ])


@scout_router.get("/requests/{request_id}", response_model=SentDetail,
                  dependencies=VERIFIED_SCOUT)
def my_sent_request(request_id: str, user: SignedIn, connection: ReadConnection):
    """One request, with the contact while every condition for reading it holds."""
    if not PUBLIC_ID.fullmatch(request_id):
        raise errors.request_not_found()
    mine = {"scout_user_id": user["user_id"], "born_by": born_by(),
            "request_id": UUID(request_id)}
    rows = request_repository.sent_requests(connection, **mine)
    if not rows:
        raise errors.request_not_found()
    contact = request_contact_repository.read_contact(connection, **mine)
    return SentDetail(**rows[0], has_contact=bool(contact), contact=contact or None)
