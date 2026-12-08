"""Positions, groups and feet. Pure: no database, no web code.

The codes match the CHECK in db/migrations/002_talents.sql, and the group words
are the Pro database's own (Goalkeeper, Defender, Midfield, Attack), so a talent
group and a Pro position can be told apart and matched.
"""

from app.talents.checked import Checked

UNKNOWN_POSITION = "unknown_position"
UNKNOWN_FOOT = "unknown_foot"
NOT_A_LIST = "not_a_list"
TOO_MANY = "too_many"
SAME_AS_MAIN = "same_as_main"

GROUPS = {
    "Goalkeeper": ("GK",),
    "Defender": ("CB", "LB", "RB", "LWB", "RWB"),
    "Midfield": ("CDM", "CM", "CAM", "LM", "RM"),
    "Attack": ("LW", "RW", "CF", "ST"),
}
POSITIONS = tuple(code for codes in GROUPS.values() for code in codes)
GROUP_OF = {code: group for group, codes in GROUPS.items() for code in codes}

STRONG_FEET = ("left", "right", "both")
MAX_SECONDARY = 3

MESSAGES = {
    UNKNOWN_POSITION: "Choose a position from the list.",
    UNKNOWN_FOOT: "Choose left, right or both.",
    NOT_A_LIST: "Send the positions as a list.",
    TOO_MANY: f"Choose {MAX_SECONDARY} other positions at most.",
    SAME_AS_MAIN: "Your main position cannot also be an other position.",
}


def message(code):
    return MESSAGES[code]


def position_group(code):
    """Goalkeeper, Defender, Midfield or Attack. None for no position or an unknown one."""
    return GROUP_OF.get(code) if isinstance(code, str) else None


def clean_position(value):
    """The main position. None clears it. Codes are upper case exactly as listed."""
    if value is None:
        return Checked(None, None)
    if not isinstance(value, str) or value not in GROUP_OF:
        return Checked(None, UNKNOWN_POSITION)
    return Checked(value, None)


def clean_foot(value):
    if value is None:
        return Checked(None, None)
    if not isinstance(value, str) or value not in STRONG_FEET:
        return Checked(None, UNKNOWN_FOOT)
    return Checked(value, None)


def clean_secondary_positions(main, values):
    """Other positions: valid, repeats dropped, none equal to the main one, three at most.

    `main` is the profile's main position (or None). Checked(list, None) or
    Checked(None, code). None for `values` clears the list.
    """
    if values is None:
        return Checked([], None)
    if not isinstance(values, (list, tuple)):
        return Checked(None, NOT_A_LIST)
    if len(values) > 5 * len(POSITIONS):  # not a person: stop before doing the work
        return Checked(None, TOO_MANY)
    if any(not isinstance(code, str) or code not in GROUP_OF for code in values):
        return Checked(None, UNKNOWN_POSITION)
    unique = list(dict.fromkeys(values))  # repeats dropped, order kept
    if main is not None and main in unique:
        return Checked(None, SAME_AS_MAIN)
    if len(unique) > MAX_SECONDARY:
        return Checked(None, TOO_MANY)
    return Checked(unique, None)
