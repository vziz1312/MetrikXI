"""Checks shared by the routes that change accounts."""

import ipaddress
from typing import Annotated

import psycopg
from fastapi import Depends, HTTPException, Request

from app import settings
from app.database import get_write_connection
from app.repositories import accounts as repository
from app.services import auth

COOKIE_NAME = "mx_session"
ROLES = {"scout", "player", "admin"}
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
    """Only JSON, with a length we can see, and not a huge body.

    A plain form cannot send this without our page's say-so. A request that does
    not say how long it is (no Content-Length, or sent in chunks) is refused with
    411: otherwise the size cap below could be skipped. Browsers always send the
    length for a JSON body, so our own pages are not affected.
    """
    if not request.headers.get("content-type", "").lower().startswith("application/json"):
        raise HTTPException(status_code=415, detail="Send JSON.")
    length = request.headers.get("content-length")
    if "transfer-encoding" in request.headers or length is None:
        raise HTTPException(status_code=411, detail="Length required.")
    if not length.isdigit():
        raise HTTPException(status_code=400, detail="Bad request.")
    if int(length) > LARGEST_BODY:
        raise HTTPException(status_code=413, detail="Request too large.")


def _address(text):
    try:
        address = ipaddress.ip_address(text.strip())
    except ValueError:
        return None
    return address.ipv4_mapped or address if address.version == 6 else address


def client_ip(request: Request):
    """Who is calling, as text, for counting attempts.

    X-Forwarded-For is believed only when the connection comes from a proxy
    listed in TRUSTED_PROXIES, and then only as far as the proxies we trust:
    read from the right, the first address that is not one of ours. Anything
    the caller put further left is ignored. IPv6 callers are grouped by /64,
    since one person controls a whole /64.
    """
    address = _address(request.client.host) if request.client else None
    trusted = settings.trusted_proxies()

    def is_ours(candidate):
        return any(candidate in network for network in trusted)

    if address is not None and is_ours(address):
        forwarded = ",".join(request.headers.getlist("x-forwarded-for"))
        for entry in reversed(forwarded.split(",")):
            candidate = _address(entry)
            if candidate is None:
                break  # not an address: trust nothing further left
            address = candidate
            if not is_ours(candidate):
                break
    if address is None:
        return "unknown"
    if address.version == 6:
        return str(ipaddress.ip_network(f"{address}/64", strict=False))
    return str(address)


def optional_user(request: Request, connection: Connection):
    """The signed-in person for this request, or None. For routes strangers may use too."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return None
    return repository.user_for_session(connection, auth.hash_token(token), auth.IDLE_LIMIT)


def current_user(request: Request, connection: Connection):
    """The signed-in person for this request, or a 401."""
    user = optional_user(request, connection)
    if user is None:
        raise HTTPException(status_code=401, detail="Not signed in.")
    return user


def require_role(*roles):
    """A dependency that lets only these roles through: 401 if not signed in, 403 if not allowed.

    The role is read from the database on every request, never from the cookie
    or anything the caller sends, so a change of role takes effect at once and
    nobody can claim one.
    """
    if not roles or not set(roles) <= ROLES:
        raise ValueError(f"Roles must be some of {sorted(ROLES)}.")

    def check(user: Annotated[dict, Depends(current_user)]):
        if user["role"] not in roles:
            raise HTTPException(status_code=403, detail="You do not have access to this.")
        return user

    return check


require_admin = require_role("admin")
