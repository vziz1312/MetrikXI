"""Rules for the signal: where a player stands, where they can play, and from when.
Pure: no database.

The signal is self-reported, like the rest of the profile.
"""

import re
from datetime import date

from app.talents.checked import Checked

# The only places a player can say they would play, in the order they are stored and shown.
AREAS = ("city", "country", "region", "europe", "gulf")
MAX_MONTHS_AHEAD = 36

# The one choice. "abroad" is open to trials too.
STATUSES = ("trials", "abroad", "not")
OPEN_STATUSES = ("trials", "abroad")

UNKNOWN_STATUS = "unknown_status"
NOT_A_LIST = "not_a_list"
NOT_TEXT = "not_text"
UNKNOWN_AREA = "unknown_area"
NOT_A_MONTH = "not_a_month"
MONTH_IN_PAST = "month_in_past"
MONTH_TOO_FAR = "month_too_far"

MESSAGES = {
    UNKNOWN_STATUS: "Choose one of the three.",
    NOT_A_LIST: "Send the places as a list.",
    NOT_TEXT: "Choose a place from the list.",
    UNKNOWN_AREA: "Choose a place from the list.",
    NOT_A_MONTH: "Enter a month like 2031-01.",
    MONTH_IN_PAST: "Choose this month or a later one.",
    MONTH_TOO_FAR: f"Choose a month within the next {MAX_MONTHS_AHEAD} months.",
}

# "2031-01", or the stored form "2031-01-01" so that what we send can be sent back.
# [0-9] on purpose: \d would also accept digits from other scripts.
_MONTH = re.compile(r"([0-9]{4})-(0[1-9]|1[0-2])(?:-01)?")


def message(code):
    return MESSAGES[code]


def clean_status(value):
    """One of STATUSES, or None for "not chosen"."""
    if value is None or value in STATUSES:
        return Checked(value, None)
    return Checked(None, UNKNOWN_STATUS)


def is_open_to_trials(status):
    return status in OPEN_STATUSES


def month_has_passed(month, today):
    """Whether a stored month is before the current one."""
    return month is not None and month < today.replace(day=1)


def clean_play_areas(values):
    """Checked(list in the fixed order, None) or Checked(None, code). A repeat is dropped."""
    if not isinstance(values, (list, tuple)):
        return Checked(None, NOT_A_LIST)
    chosen = set()
    for value in values:
        if not isinstance(value, str):
            return Checked(None, NOT_TEXT)
        if value not in AREAS:
            return Checked(None, UNKNOWN_AREA)
        chosen.add(value)
    return Checked([area for area in AREAS if area in chosen], None)


def clean_available_from(value, today):
    """A month as the first day of that month, this month or up to 36 months ahead.

    None means "not set". `today` is passed in so that the rule can be tested.
    """
    if value is None:
        return Checked(None, None)
    if not isinstance(value, str):
        return Checked(None, NOT_A_MONTH)
    found = _MONTH.fullmatch(value)
    if not found or int(found.group(1)) < 1:
        return Checked(None, NOT_A_MONTH)
    year, month = int(found.group(1)), int(found.group(2))
    ahead = (year * 12 + month) - (today.year * 12 + today.month)
    if ahead < 0:
        return Checked(None, MONTH_IN_PAST)
    if ahead > MAX_MONTHS_AHEAD:
        return Checked(None, MONTH_TOO_FAR)
    return Checked(date(year, month, 1), None)
