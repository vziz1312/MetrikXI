"""Rules for the free text on a profile. Pure: no database, no web code.

Each field has a length cap that matches the CHECK in db/migrations/002_talents.sql.
Anything these rules accept, the database accepts too. The rules are a little
stricter in places (they also refuse invisible characters), never looser.

Nothing here ever returns the text it was given inside an error.
"""

import re
import unicodedata
from dataclasses import dataclass

from app.talents.checked import Checked

NOT_TEXT = "not_text"
TOO_LONG = "too_long"
HIDDEN_CHARACTERS = "hidden_characters"
HTML_CHARACTERS = "html_characters"
CONTACT_DETAILS = "contact_details"


@dataclass(frozen=True)
class Field:
    max_length: int
    multiline: bool = False  # line breaks allowed
    contact_check: bool = False  # refuse email addresses, links and phone numbers
    handle_check: bool = False   # refuse social media handles too


FIELDS = {
    "display_name": Field(80, contact_check=True),
    "city": Field(80),
    "current_club": Field(80, contact_check=True),
    "bio": Field(500, multiline=True, contact_check=True),
    # What a person tells us when they report a profile. It may have to quote a
    # contact detail to explain the report, so it is not checked for them.
    "report_note": Field(300, multiline=True),
    # What a scout writes with a contact request (db/migrations/007).
    "request_note": Field(300, multiline=True, contact_check=True, handle_check=True),
    # What a talent shares after accepting (db/migrations/008). Contact details
    # are the point of these, so they are not refused. "contact_text" is the
    # shorter cap for the free-text kind.
    "contact_value": Field(200),
    "contact_text": Field(120),
}

# Nobody types a field this long by hand. Cut off before any slower work is done.
SANITY_LIMIT = 10_000

# Invisible and direction-changing characters can make one name look like another.
# Only the two joiners that real scripts need (Persian, Hindi and others) are kept.
KEPT_FORMAT_CHARACTERS = {"‌", "‍"}
REFUSED_CATEGORIES = {"Cc", "Cs", "Co", "Cn", "Zl", "Zp"}

EMAIL = re.compile(r"[\w.+%'-]+@[\w-]+(?:\.[\w-]+)+")
# A scheme, www, one of the chat-link sites, or a word followed by a common ending.
LINK = re.compile(
    r"[a-z][a-z0-9+.-]*://|\bwww\.|\b(?:wa\.me|t\.me|bit\.ly)\b"
    r"|\b[a-z0-9-]+\.(?:com|net|org|info|io|me|tv|co|app|link|ly|gl|tn|fr|de|uk|ae|sa|qa)\b"
)
# A run of 8 digits or more. Between two digits, any number of these signs counts
# as ONE gap: a space, a dash, a dot, a slash, a bracket or a plus. So
# "+216 20 - 123 - 456" and "06/12/2026" are runs, and a date of birth in a bio
# (private) is caught. \d also matches digits written in other scripts, such as
# the Arabic-Indic ones. Letters, commas and every other sign end the run, so
# "180 cm 75 kg 19" is fine.
SEPARATORS = r"[ .\-‐-―−/()+]"
DIGIT_RUN = re.compile(rf"\d(?:{SEPARATORS}*\d){{7,}}")

# Two years from 1950 to 2100 joined by one dash or en dash ("2019-2024",
# "2019 - 2024") are a season, not a number, and are taken out before counting.
# Not taken out: a range touching another digit, or chained to another number by
# a dash ("2012-2013-2014-2015"), so a phone number cannot hide in year-like groups.
YEAR = r"(?:19[5-9]\d|20\d\d|2100)"
YEAR_RANGE = re.compile(
    rf"(?<!\d)(?<!\d[-–]){YEAR} *[-–] *{YEAR}(?!\d)(?![-–]\d)"
)

# Social media handles, for a scout's message. Naming a site is allowed ("I saw
# your clips on Instagram"); giving or asking for an account on it is not.
PLATFORM = (
    r"(?:instagram|insta|ig|snapchat|snap|tiktok|telegram|whatsapp|facebook|fb"
    r"|messenger|discord|skype|viber|twitter|linkedin)"
)
HANDLE = re.compile("|".join((
    # @name. "@ 16:00" and "@16h" are times, not names.
    r"@[^\W\d]",
    # "insta: name"
    rf"\b{PLATFORM}\s*[:=]\s*@?\w",
    # "my insta", "mon whatsapp"
    rf"\b(?:my|our|mon|ma|notre)\s+{PLATFORM}\b",
    # "add me on snapchat"
    rf"\b(?:add|dm|message|msg|text|contact|find|follow|write|reach)\s+(?:me|us)"
    rf"\s+(?:on|via|at)\s+{PLATFORM}\b",
    # "insta ziad_h", "snap ziad99", "ig ziad.h": a word only an account would be.
    # "Instagram U19" is not: it takes three letters before the digits.
    rf"\b{PLATFORM}\s+(?:(?:is|handle|id|username)\s+)?"
    r"(?:\w*_\w+|[^\W\d_]{3,}\d+|[^\W\d_]{2,}\.[^\W_])",
)))

MESSAGES = {
    NOT_TEXT: "Enter text.",
    HTML_CHARACTERS: "Do not use < or >.",
    CONTACT_DETAILS: "Do not put contact details in your profile.",
}


def message(field, code):
    """The plain sentence for an error code. Same for every caller; no value in it."""
    spec = FIELDS[field]
    if code == TOO_LONG:
        return f"Use {spec.max_length} characters or fewer."
    if code == CONTACT_DETAILS and field == "request_note":
        return "Do not put contact details in your message."
    if code == HIDDEN_CHARACTERS:
        return "Remove hidden characters." if spec.multiline else "Remove line breaks and hidden characters."
    return MESSAGES[code]


def has_contact_details(text):
    """True for an email address, a link, or a run of 8 or more digits.

    A determined person can still hide a number in words. Reports cover that.
    """
    # NFKC turns full-width letters, digits and signs into plain ones, so
    # "ａ＠ｂ．ｃｏｍ" is read as the address it is.
    plain = unicodedata.normalize("NFKC", text).lower()
    plain = re.sub(r" {2,}", " ", plain)
    if EMAIL.search(plain) or LINK.search(plain):
        return True
    # "|" ends any run of digits, so what stood next to a season cannot join up.
    return bool(DIGIT_RUN.search(YEAR_RANGE.sub("|", plain)))


def has_social_handle(text):
    """True for @name, or an account on a social site. See HANDLE."""
    return bool(HANDLE.search(unicodedata.normalize("NFKC", text).lower()))


def _hidden(character, multiline):
    category = unicodedata.category(character)
    if character == "\n":
        return not multiline
    if category == "Cf":
        return character not in KEPT_FORMAT_CHARACTERS
    return category in REFUSED_CATEGORIES


def clean_text(field, value):
    """Clean one field. Empty text gives (None, None), which clears the field.

    The order matters: length last, since trimming and joining spaces can change it.
    """
    spec = FIELDS[field]
    if value is None:
        return Checked(None, None)
    if not isinstance(value, str):
        return Checked(None, NOT_TEXT)
    if len(value) > SANITY_LIMIT:
        return Checked(None, TOO_LONG)

    text = unicodedata.normalize("NFC", value).replace("\r\n", "\n")
    text = "".join(" " if unicodedata.category(c) == "Zs" else c for c in text)
    if any(_hidden(c, spec.multiline) for c in text):
        return Checked(None, HIDDEN_CHARACTERS)
    if "<" in text or ">" in text:
        return Checked(None, HTML_CHARACTERS)

    text = re.sub(r" {2,}", " ", text)
    if spec.multiline:
        text = re.sub(r" ?\n ?", "\n", text)
        text = re.sub(r"\n{3,}", "\n\n", text)
    text = text.strip()

    if not text:
        return Checked(None, None)
    if len(text) > spec.max_length:
        return Checked(None, TOO_LONG)
    if spec.contact_check and has_contact_details(text):
        return Checked(None, CONTACT_DETAILS)
    if spec.handle_check and has_social_handle(text):
        return Checked(None, CONTACT_DETAILS)
    return Checked(text, None)
