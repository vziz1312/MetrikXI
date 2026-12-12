"""Settings for sign-in. Read from the environment, or from backend/.env.

Read each time they are needed, so a test can change them.
"""

import ipaddress
import os
from urllib.parse import urlsplit

from app import database

DEFAULT_ORIGINS = "http://localhost:4200,http://127.0.0.1:4200"  # the Angular dev server


def read_setting(name, default):
    value = os.environ.get(name)
    env_file = database.BACKEND / ".env"
    if value is None and env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            key, _, text = line.partition("=")
            if key.strip() == name:
                value = text.strip()
    return default if value is None else value


def allowed_origins():
    """The web addresses that may send changes to the API (the Origin check)."""
    text = read_setting("ALLOWED_ORIGINS", DEFAULT_ORIGINS)
    return {origin.strip() for origin in text.split(",") if origin.strip()}


def trusted_proxies():
    """Networks of the reverse proxies we sit behind. Empty means none: X-Forwarded-For is ignored."""
    text = read_setting("TRUSTED_PROXIES", "")
    networks = []
    for entry in (part.strip() for part in text.split(",")):
        if entry:
            try:
                networks.append(ipaddress.ip_network(entry, strict=False))
            except ValueError:
                # Say so loudly: guessing would let anyone choose the address we count.
                raise ValueError(f"TRUSTED_PROXIES has an entry that is not an address: {entry!r}")
    return networks


def cookie_secure():
    """The session cookie is only sent over https, unless COOKIE_SECURE=false."""
    return read_setting("COOKIE_SECURE", "true").lower() not in ("false", "0", "no")


LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def app_base_url():
    """Where the web pages live. Links in emails are built from this and nothing else.

    Never from the Host header, which the sender of a request can choose. Plain
    http is allowed only for this computer.
    """
    text = read_setting("APP_BASE_URL", "http://localhost:4200").strip().rstrip("/")
    parts = urlsplit(text)
    problem = None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        problem = "must start with http:// or https:// and name a host"
    elif parts.query or parts.fragment or parts.username or parts.password:
        problem = "must be just an address, with no query, fragment or login"
    elif parts.scheme == "http" and parts.hostname not in LOCAL_HOSTS:
        problem = "must use https, except for this computer"
    if problem:
        raise ValueError(f"APP_BASE_URL {problem}.")
    return text


def mail_settings():
    """How to reach the mail server. The password, if any, is never printed."""
    port = read_setting("SMTP_PORT", "1025")
    if not port.isdigit() or not 0 < int(port) < 65536:
        raise ValueError("SMTP_PORT must be a port number.")
    return {
        "host": read_setting("SMTP_HOST", "127.0.0.1"),
        "port": int(port),
        "sender": read_setting("MAIL_FROM", "MetrikXI <no-reply@metrikxi.local>"),
        "username": read_setting("SMTP_USER", "") or None,
        "password": read_setting("SMTP_PASSWORD", "") or None,
    }


def mail_is_local():
    """True if email goes to a mail server on this computer (the development inbox)."""
    return mail_settings()["host"] in LOCAL_HOSTS


def mail_configured():
    """True if someone chose a mail server. Using only the built-in default (the local
    development inbox) does not count."""
    return bool(read_setting("SMTP_HOST", "").strip())
