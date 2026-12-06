"""Sign-up, log-in, log-out and who-am-I. Sessions are kept in the database."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app import settings
from app.repositories import accounts as repository
from app.schemas import CurrentUser, Message, SessionUser
from app.security import COOKIE_NAME, Connection, check_origin, current_user, require_json
from app.services import auth, passwords

# check_origin guards every change made through this router.
router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_origin)])

# Said for every sign-up, whether or not the address already has an account.
CHECK_YOUR_EMAIL = "Check your email for the next step. You can log in now."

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


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, Field(max_length=500)]
    password: SecretText


def refuse(problems):
    """422 in the same shape FastAPI uses, without ever repeating what was sent."""
    raise HTTPException(
        status_code=422,
        detail=[{"loc": ["body", field], "msg": text, "type": "value_error"}
                for field, text in problems],
    )


@router.post("/register", status_code=202, response_model=Message,
             dependencies=[Depends(require_json)])
def register(body: RegisterRequest, connection: Connection):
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
    if problems:
        refuse(problems)

    # Hash even if the address is taken, so both cases take the same time.
    password_hash = passwords.hash_password(body.password)
    repository.create_user(
        connection, email=email, password_hash=password_hash, role=body.role,
        display_name=body.display_name, date_of_birth=born,
    )
    return Message(message=CHECK_YOUR_EMAIL)


@router.post("/login", response_model=SessionUser, dependencies=[Depends(require_json)])
def login(body: LoginRequest, request: Request, response: Response, connection: Connection):
    email = auth.normalize_email(body.email)
    user = repository.user_for_login(connection, email) if auth.is_valid_email(email) else None

    # An unknown email is checked against a dummy hash, so it takes as long.
    matched, new_hash = passwords.verify_login(
        body.password, user["password_hash"] if user else None
    )
    if not matched or user["disabled_at"] is not None:
        raise HTTPException(status_code=401, detail="Wrong email or password.")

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
    response = Response(status_code=204)
    response.delete_cookie(
        COOKIE_NAME, path="/", httponly=True, samesite="lax", secure=settings.cookie_secure()
    )
    return response


@router.get("/me", response_model=CurrentUser)
def me(user: Annotated[dict, Depends(current_user)], response: Response):
    response.headers["Cache-Control"] = "no-store"
    return user
