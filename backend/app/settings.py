"""Settings for sign-in. Read from the environment, or from backend/.env.

Read each time they are needed, so a test can change them.
"""

import ipaddress
import os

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
