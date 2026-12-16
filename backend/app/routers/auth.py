"""Sign-up, log-in, log-out, who-am-I and deleting your own account. Sessions are kept in the database."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app import consent, settings
from app.problems import INVALID_VALUE
from app.repositories import accounts as repository
from app.schemas import CurrentUser, Message, SessionUser
from app.security import (
    COOKIE_NAME, Connection, check_origin, client_ip, current_user, require_json, require_role,
)
from app.services import account_deletion, auth, mail_links, mailer, passwords, rate_limit

# check_origin guards every change made through this router.
router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_origin)])

Sender = Annotated[mailer.EmailSender, Depends(mailer.get_sender)]

# Said for every sign-up, whether or not the address already has an account.
# Email is not switched on yet, so it says so (pre-launch list: change it back with real email).
ACCOUNT_REQUEST_RECEIVED = (
    "Your request was received. Email is not switched on yet, "
    "so no confirmation link was sent. You can log in now."
)

# After trimming; no control characters, which the database cannot store.
DisplayName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80,
                      pattern=r"^[^\x00-\x1f\x7f]+$"),
]
# Far above the real limit, so a huge value is cut off early; the real limits
# (and their messages) are in app/services/passwords.py.
SecretText = Annotated[str, Field(min_length=1, max_length=1000, repr=False)]


class RegisterRequest(BaseModel):
    # An unknown field is an error, and so is any role but these two.
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, Field(max_length=500)]
    password: SecretText
    role: Literal["scout", "player"]
    display_name: DisplayName
    # Written 2000-01-31. Read by hand below, so that only this form is accepted
    # (not a number or a date with a time).
    date_of_birth: Annotated[str, Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")]
    # The version of the privacy notice the person accepted. Required; checked against
    # the one list in app/consent.py below.
    consent_version: Annotated[str, Field(max_length=100)]


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, Field(max_length=500)]
    password: SecretText


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretText


def refuse(problems):
    """422 in the same shape FastAPI uses, without ever repeating what was sent."""
    raise HTTPException(
        status_code=422,
        detail=[{"loc": ["body", field], "msg": text, "type": "value_error", "code": INVALID_VALUE}
                for field, text in problems],
    )


def too_many(limited):
    """429. It does not say which limit was reached."""
    return HTTPException(
        status_code=429, detail="Too many attempts. Try again later.",
        headers={"Retry-After": str(limited.retry_after)},
    )


@router.post("/register", status_code=202, response_model=Message,
             dependencies=[Depends(require_json)])
def register(body: RegisterRequest, request: Request, connection: Connection,
             background: BackgroundTasks, sender: Sender):
    email = auth.normalize_email(body.email)
    problems = []
    if not auth.is_valid_email(email):
        problems.append(("email", "Enter a valid email address."))
    if problem := passwords.password_problem(body.password, email):
        problems.append(("password", problem))
    try:
        born = date.fromisoformat(body.date_of_birth)
    except ValueError:  # such as 2000-02-30
        born = None
        problems.append(("date_of_birth", "Enter a valid date of birth."))
    if born and (problem := auth.date_of_birth_problem(born, auth.today())):
        problems.append(("date_of_birth", problem))  # nothing about them is kept
    if not consent.is_known_privacy_version(body.consent_version):
        # Nothing of what was sent is repeated. The page is out of date, not the person wrong.
        problems.append(("consent_version", "Reload the page and try again."))
    if problems:
        refuse(problems)  # cheap and the same for everyone, so it is not counted

    # From here on each request costs a hash, and the address being taken
    # makes no difference to the count or the work.
    try:
        counted = rate_limit.attempt(connection, rate_limit.SIGN_UP_BY_IP, client_ip(request))
    except rate_limit.Limited as limited:
        raise too_many(limited)
    try:
        password_hash = passwords.hash_password(body.password)
    except passwords.TooBusy:
        rate_limit.give_back(connection, counted)  # not the person's fault
        raise
    # The account and its consent stand or fall together. A taken email makes no
    # account and so writes nothing: the answer is the same either way.
    with connection.transaction():
        user_id = repository.create_user(
            connection, email=email, password_hash=password_hash, role=body.role,
            display_name=body.display_name, date_of_birth=born,
        )
        if user_id is not None:
            repository.record_consent(
                connection, user_id, document=consent.PRIVACY, version=body.consent_version,
            )
    if user_id is not None:  # a new account: ask for the address to be confirmed
        mail_links.queue_link_email(
            connection, background, sender, user_id=user_id, to=email,
            purpose="email_verification",
        )
    return Message(message=ACCOUNT_REQUEST_RECEIVED)


@router.post("/login", response_model=SessionUser, dependencies=[Depends(require_json)])
def login(body: LoginRequest, request: Request, response: Response, connection: Connection):
    email = auth.normalize_email(body.email)
    ip = client_ip(request)

    # Count first, so a flood cannot get past the limit before it is noticed.
    # Slowing one source down is the only penalty: the account itself is never
    # locked, so its owner can still log in from anywhere else.
    counted = []
    try:
        counted.append(rate_limit.attempt(connection, rate_limit.LOGIN_BY_IP, ip))
        counted.append(rate_limit.attempt(connection, rate_limit.LOGIN_BY_EMAIL_AND_IP, email, ip))
    except rate_limit.Limited as limited:
        rate_limit.give_back(connection, *counted)  # a blocked attempt uses no other budget
        raise too_many(limited)

    user = repository.user_for_login(connection, email) if auth.is_valid_email(email) else None
    try:
        # An unknown email is checked against a dummy hash, so it takes as long.
        matched, new_hash = passwords.verify_login(
            body.password, user["password_hash"] if user else None
        )
    except passwords.TooBusy:
        rate_limit.give_back(connection, *counted)  # nothing was checked
        raise
    if not matched or user["disabled_at"] is not None:
        raise HTTPException(status_code=401, detail="Wrong email or password.")

    # A correct log-in is no sign of guessing: only failures count against the
    # network address, and the address-and-network counter starts again.
    rate_limit.give_back(connection, counted[0])
    rate_limit.forget(connection, rate_limit.LOGIN_BY_EMAIL_AND_IP, email, ip)

    token = auth.new_session_token()  # always a new one, never the one the browser sent
    with connection.transaction():
        if new_hash:
            repository.replace_password_hash(connection, user["user_id"], new_hash)
        repository.record_login(connection, user["user_id"])
        old_token = request.cookies.get(COOKIE_NAME)
        if old_token:
            repository.delete_session(connection, auth.hash_token(old_token))
        repository.delete_ended_sessions(connection, user["user_id"], auth.IDLE_LIMIT)
        repository.create_session(
            connection, token_hash=auth.hash_token(token), user_id=user["user_id"],
            lifetime=auth.ABSOLUTE_LIMIT,
        )

    response.set_cookie(
        COOKIE_NAME, token, max_age=int(auth.ABSOLUTE_LIMIT.total_seconds()), path="/",
        httponly=True, samesite="lax", secure=settings.cookie_secure(),
    )
    response.headers["Cache-Control"] = "no-store"
    return user


@router.post("/logout", status_code=204)
def logout(request: Request, connection: Connection):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        repository.delete_session(connection, auth.hash_token(token))
    return signed_out()


def signed_out():
    """An empty answer that takes the session cookie out of the browser."""
    response = Response(status_code=204)
    response.delete_cookie(
        COOKIE_NAME, path="/", httponly=True, samesite="lax", secure=settings.cookie_secure()
    )
    return response


@router.post("/me/delete", status_code=204, dependencies=[Depends(require_json)])
def delete_my_account(body: DeleteAccountRequest,
                      user: Annotated[dict, Depends(require_role("scout", "player"))],
                      connection: Connection, background: BackgroundTasks, sender: Sender):
    """Delete your own account, at once and for good.

    The password is asked again, so that an open browser is not enough. An admin
    gets a 403.
    """
    # Counted by account, not by network address: whoever holds the session
    # gets five guesses, wherever they call from.
    try:
        counted = rate_limit.attempt(
            connection, rate_limit.DELETE_FAILURES_BY_USER, str(user["user_id"])
        )
    except rate_limit.Limited as limited:
        raise too_many(limited)
    stored = repository.password_hash(connection, user["user_id"])
    if stored is None:  # deleted a moment ago, from somewhere else
        raise HTTPException(status_code=401, detail="Not signed in.")
    try:
        matched = passwords.verify_password(body.password, stored)
    except passwords.TooBusy:
        rate_limit.give_back(connection, counted)  # nothing was checked
        raise
    if not matched:
        refuse([("password", "Wrong password.")])  # 422: they are still signed in
    rate_limit.give_back(connection, counted)  # only wrong tries count

    try:
        deleted = account_deletion.delete_account(connection, user["user_id"])
    except account_deletion.AdminAccount:  # made an admin a moment ago
        raise HTTPException(status_code=403, detail="You do not have access to this.")
    if not deleted:
        raise HTTPException(status_code=401, detail="Not signed in.")
    # Only now that it is done. A mail server that fails changes nothing.
    background.add_task(
        mailer.send_safely, sender, mailer.account_deleted_mail(user["email"]), "account_deleted"
    )
    return signed_out()


@router.get("/me", response_model=CurrentUser)
def me(user: Annotated[dict, Depends(current_user)], response: Response):
    response.headers["Cache-Control"] = "no-store"
    return user
