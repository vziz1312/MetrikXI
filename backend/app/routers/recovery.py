"""Forgotten passwords and address confirmation, by emailed one-time links.

The secret in a link is 256 random bits, shown only in the email. Only its hash
is stored, it works once, and it lasts 30 minutes.
"""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.repositories import accounts as repository
from app.routers.auth import Sender, refuse, too_many
from app.schemas import Message
from app.security import Connection, check_origin, client_ip, current_user, require_json
from app.services import auth, mail_links, passwords, rate_limit

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_origin)])

# The same words whoever asks, and whether or not there is an account.
# Email is not switched on yet, so they say so and promise nothing. Change them back,
# with the pages, when real email works (design/APPROVED-DIFFERENCES.md, pre-launch
# list). They stay ONE sentence for every address: never say whether an account exists.
EMAIL_IS_OFF = "Request received. Email is not switched on yet, so no link was sent to your inbox."
RESET_REQUESTED = EMAIL_IS_OFF
VERIFICATION_REQUESTED = EMAIL_IS_OFF
PASSWORD_CHANGED = "Password changed. Log in with your new password."
EMAIL_CONFIRMED = "Email address confirmed."
LINK_FAILED = "This link has expired or has already been used."

# Far above any real token (43 characters), only to cut off a huge value early.
TokenText = Annotated[str, Field(min_length=1, max_length=300, repr=False)]


class EmailOnly(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, Field(max_length=500)]


class ConfirmResetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: TokenText
    password: Annotated[str, Field(min_length=1, max_length=1000, repr=False)]


class ConfirmEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: TokenText


def count_failed_link(connection, request):
    """Count an attempt to use a link, to be given back if the link works."""
    try:
        return rate_limit.attempt_all(
            connection, (rate_limit.LINK_FAILURES_BY_IP, client_ip(request))
        )
    except rate_limit.Limited as limited:
        raise too_many(limited)


# --- Forgotten password ----------------------------------------------------


@router.post("/password-reset/request", status_code=202, response_model=Message,
             dependencies=[Depends(require_json)])
def request_password_reset(body: EmailOnly, request: Request, connection: Connection,
                           background: BackgroundTasks, sender: Sender):
    email = auth.normalize_email(body.email)
    if not auth.is_valid_email(email):
        refuse([("email", "Enter a valid email address.")])  # the same for every address

    # Counted whether or not the address has an account, so the limit says nothing about it.
    try:
        rate_limit.attempt_all(
            connection,
            (rate_limit.RESET_BY_IP, client_ip(request)),
            (rate_limit.RESET_BY_EMAIL, email),
        )
    except rate_limit.Limited as limited:
        raise too_many(limited)

    user = repository.user_for_email_link(connection, email)
    if user:
        mail_links.queue_link_email(
            connection, background, sender, user_id=user["user_id"], to=user["email"],
            purpose="password_reset",
        )
    return Message(message=RESET_REQUESTED)


@router.post("/password-reset/confirm", response_model=Message,
             dependencies=[Depends(require_json)])
def confirm_password_reset(body: ConfirmResetRequest, request: Request, connection: Connection):
    counted = count_failed_link(connection, request)
    token_hash = auth.hash_token(body.token)

    user = repository.user_for_token(connection, token_hash, "password_reset")
    if user is None:
        raise HTTPException(status_code=400, detail=LINK_FAILED)
    # The link is good, so this attempt is not a failure, and a weak password
    # does not use the link up: the person can try again.
    rate_limit.give_back(connection, *counted)
    if problem := passwords.password_problem(body.password, user["email"]):
        refuse([("password", problem)])

    new_hash = passwords.hash_password(body.password)  # slow, so not inside the transaction
    with connection.transaction():
        user_id = repository.use_token(connection, token_hash, "password_reset")
        if user_id is None:  # used by someone else in the meantime
            raise HTTPException(status_code=400, detail=LINK_FAILED)
        repository.replace_password_hash(connection, user_id, new_hash)
        repository.delete_user_sessions(connection, user_id)  # everyone is logged out
        repository.delete_email_tokens(connection, user_id, "password_reset")
        # The link reached the inbox, so this person controls the address. An
        # unused confirmation link is no longer needed.
        repository.mark_email_verified(connection, user_id)
        repository.delete_email_tokens(connection, user_id, "email_verification")
    return Message(message=PASSWORD_CHANGED)


# --- Confirming the address ------------------------------------------------


@router.post("/email-verification/request", status_code=202, response_model=Message)
def request_email_verification(user: Annotated[dict, Depends(current_user)], request: Request,
                               connection: Connection, background: BackgroundTasks,
                               sender: Sender):
    """Send the link again. For the person signed in."""
    try:
        rate_limit.attempt_all(
            connection,
            (rate_limit.VERIFY_BY_IP, client_ip(request)),
            (rate_limit.VERIFY_BY_USER, str(user["user_id"])),
        )
    except rate_limit.Limited as limited:
        raise too_many(limited)

    if not user["email_verified"]:
        mail_links.queue_link_email(
            connection, background, sender, user_id=user["user_id"], to=user["email"],
            purpose="email_verification",
        )
    return Message(message=VERIFICATION_REQUESTED)


@router.post("/email-verification/confirm", response_model=Message,
             dependencies=[Depends(require_json)])
def confirm_email(body: ConfirmEmailRequest, request: Request, connection: Connection):
    counted = count_failed_link(connection, request)

    with connection.transaction():
        user_id = repository.use_token(
            connection, auth.hash_token(body.token), "email_verification"
        )
        if user_id is None:
            raise HTTPException(status_code=400, detail=LINK_FAILED)
        repository.mark_email_verified(connection, user_id)
    rate_limit.give_back(connection, *counted)
    return Message(message=EMAIL_CONFIRMED)
