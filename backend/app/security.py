"""Checks shared by the routes that change accounts."""

from typing import Annotated

import psycopg
from fastapi import Depends, HTTPException, Request

from app import settings
from app.database import get_write_connection
from app.repositories import accounts as repository
from app.services import auth

COOKIE_NAME = "mx_session"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
LARGEST_BODY = 16 * 1024  # bytes; no account request comes near this

Connection = Annotated[psycopg.Connection, Depends(get_write_connection)]


def check_origin(request: Request):
    """Cross-site request forgery: a change must come from one of our own pages.

    Browsers always say where a POST came from. A missing or foreign Origin is refused.
    """
    if request.method in SAFE_METHODS:
        return
    if request.headers.get("origin") not in settings.allowed_origins():
        raise HTTPException(status_code=403, detail="Origin not allowed.")


def require_json(request: Request):
    """Only JSON, and not a huge body. A plain form cannot send this without our page's say-so."""
    if not request.headers.get("content-type", "").lower().startswith("application/json"):
        raise HTTPException(status_code=415, detail="Send JSON.")
    length = request.headers.get("content-length", "0")
    if not length.isdigit():
        raise HTTPException(status_code=400, detail="Bad request.")
    if int(length) > LARGEST_BODY:
        raise HTTPException(status_code=413, detail="Request too large.")


def current_user(request: Request, connection: Connection):
    """The signed-in person for this request, or a 401."""
    token = request.cookies.get(COOKIE_NAME)
    user = None
    if token:
        user = repository.user_for_session(connection, auth.hash_token(token), auth.IDLE_LIMIT)
    if user is None:
        raise HTTPException(status_code=401, detail="Not signed in.")
    return user
