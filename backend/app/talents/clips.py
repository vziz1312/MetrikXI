"""Rules for clip links. Pure: no database, no web code, and no network.

A clip is a link to a video the player already has on another site. We store the
link and show it as a plain link. The server never opens it, so a link cannot
make the server fetch anything.

These rules match the CHECK in db/migrations/002_talents.sql and are a little
stricter: they refuse any character outside ASCII and drop the part after "#".
"""

from typing import NamedTuple
from urllib.parse import urlsplit

from app.talents.checked import Checked

NOT_A_LIST = "not_a_list"
NOT_TEXT = "not_text"
TOO_LONG = "too_long"
INVALID_LINK = "invalid_link"
NOT_HTTPS = "not_https"
SITE_NOT_ALLOWED = "site_not_allowed"
TOO_MANY = "too_many"

MAX_LINKS = 3
MAX_LENGTH = 300

# The whole host, nothing before it and nothing after it: a look-alike such as
# "youtube.com.example.com" or "evil-youtube.com" is simply not in this table.
PLATFORMS = {
    "youtube.com": "youtube",
    "youtu.be": "youtube",
    "instagram.com": "instagram",
    "tiktok.com": "tiktok",
    "vimeo.com": "vimeo",
}
PREFIXES = ("", "www.", "m.")  # the mobile address of a site is the same site

MESSAGES = {
    NOT_A_LIST: "Send the links as a list.",
    NOT_TEXT: "Enter a link.",
    TOO_LONG: f"Use a link of {MAX_LENGTH} characters or fewer.",
    INVALID_LINK: "Enter a full link without spaces.",
    NOT_HTTPS: "Use a link that starts with https://.",
    SITE_NOT_ALLOWED: "Use a link from YouTube, Instagram, TikTok or Vimeo.",
    TOO_MANY: f"Add {MAX_LINKS} links at most.",
}


class Clip(NamedTuple):
    url: str  # normalised: lower-case scheme and host, no "#" part
    platform: str  # youtube, instagram, tiktok or vimeo


def message(code):
    return MESSAGES[code]


def _bare_host(host):
    """The site without www. or m., or None if it is not an allowed site."""
    for prefix in PREFIXES:
        if prefix and host.startswith(prefix):
            host = host[len(prefix):]
            break
    return host if host in PLATFORMS else None


def clean_clip_url(value):
    """One link: Checked(Clip, None) or Checked(None, code)."""
    if not isinstance(value, str):
        return Checked(None, NOT_TEXT)
    url = value.strip()
    if len(url) > MAX_LENGTH:
        return Checked(None, TOO_LONG)
    # Checked before parsing: urlsplit quietly deletes tabs and line breaks, which
    # would turn "you<tab>tube.com" into a real host.
    if not url or not url.isascii() or not url.isprintable():  # not printable: controls, DEL
        return Checked(None, INVALID_LINK)
    if any(c.isspace() or c in '\\<>"\'' for c in url):
        return Checked(None, INVALID_LINK)
    try:
        parts = urlsplit(url)
    except ValueError:
        return Checked(None, INVALID_LINK)

    if parts.scheme != "https":  # urlsplit lower-cases the scheme
        return Checked(None, NOT_HTTPS)
    # Anything but a plain host name in the host part: a user name ("a@b"), a
    # port, or an IPv6 address in brackets.
    if not parts.netloc or any(c in parts.netloc for c in "@:[]%"):
        return Checked(None, INVALID_LINK)
    host = parts.netloc.lower()
    bare = _bare_host(host)
    if bare is None:
        return Checked(None, SITE_NOT_ALLOWED)
    if parts.path and not parts.path.startswith("/"):
        return Checked(None, INVALID_LINK)

    # The database wants a "/" straight after the host, so an empty path becomes one.
    normal = f"https://{host}{parts.path or '/'}" + (f"?{parts.query}" if parts.query else "")
    if len(normal) > MAX_LENGTH:  # the "/" can push a link at the limit over it
        return Checked(None, TOO_LONG)
    return Checked(Clip(normal, PLATFORMS[bare]), None)


def _same_clip(clip):
    """Two links to one video are one clip, with or without www. or m."""
    parts = urlsplit(clip.url)
    return (_bare_host(parts.netloc), parts.path, parts.query)


class ClipProblem(NamedTuple):
    index: int | None  # the place in the list; None when it is about the list as a whole
    code: str


def check_clip_links(values):
    """Like clean_clip_links, but names every bad link by its place in the list.

    Returns (clips, []) or (None, problems). Nothing is half-accepted: one bad
    link refuses the lot. The problems carry codes and places, never the links.
    """
    if not isinstance(values, (list, tuple)):
        return None, [ClipProblem(None, NOT_A_LIST)]
    if len(values) > 10 * MAX_LINKS:
        return None, [ClipProblem(None, TOO_MANY)]
    clips, problems, seen = [], [], set()
    for index, value in enumerate(values):
        checked = clean_clip_url(value)
        if not checked.ok:
            problems.append(ClipProblem(index, checked.error))
            continue
        key = _same_clip(checked.value)
        if key not in seen:
            seen.add(key)
            clips.append(checked.value)
    if problems:
        return None, problems
    if len(clips) > MAX_LINKS:
        return None, [ClipProblem(None, TOO_MANY)]
    return clips, []


def clean_clip_links(values):
    """A list of links. Checked(list of Clip, None) or Checked(None, code).

    A repeated link is dropped before the count, so pasting one twice is no error.
    The order the person gave is kept.
    """
    if not isinstance(values, (list, tuple)):
        return Checked(None, NOT_A_LIST)
    if len(values) > 10 * MAX_LINKS:  # not a person: stop before doing the work
        return Checked(None, TOO_MANY)
    clips, seen = [], set()
    for value in values:
        checked = clean_clip_url(value)
        if not checked.ok:
            return Checked(None, checked.error)
        key = _same_clip(checked.value)
        if key not in seen:
            seen.add(key)
            clips.append(checked.value)
    if len(clips) > MAX_LINKS:
        return Checked(None, TOO_MANY)
    return Checked(clips, None)
