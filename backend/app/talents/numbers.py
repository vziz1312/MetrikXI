"""Rules for the numbers on a profile: the five skills and the height. Pure.

Both match the CHECKs in db/migrations/002_talents.sql. A missing number is
None, which the app shows as Unknown. It is never 0: 0 is not a valid skill.
"""

from app.talents.checked import Checked

SKILLS = ("pace", "dribbling", "passing", "finishing", "physical")
SKILL_MIN, SKILL_MAX = 1, 99
HEIGHT_MIN, HEIGHT_MAX = 120, 230

NOT_A_NUMBER = "not_a_number"
OUT_OF_RANGE = "out_of_range"

MESSAGES = {
    "skill": {
        NOT_A_NUMBER: f"Enter a whole number from {SKILL_MIN} to {SKILL_MAX}, or leave it empty.",
        OUT_OF_RANGE: f"Enter a whole number from {SKILL_MIN} to {SKILL_MAX}, or leave it empty.",
    },
    "height": {
        NOT_A_NUMBER: f"Enter a height in cm from {HEIGHT_MIN} to {HEIGHT_MAX}.",
        OUT_OF_RANGE: f"Enter a height in cm from {HEIGHT_MIN} to {HEIGHT_MAX}.",
    },
}


def message(field, code):
    """The plain sentence for an error on a skill or on height_cm."""
    return MESSAGES["height" if field == "height_cm" else "skill"][code]


def _whole_number(value, low, high):
    if value is None:
        return Checked(None, None)  # clears it: Unknown
    # True and False are numbers to Python, and 1.0 is not a whole number to us.
    if isinstance(value, bool) or not isinstance(value, int):
        return Checked(None, NOT_A_NUMBER)
    if not low <= value <= high:
        return Checked(None, OUT_OF_RANGE)
    return Checked(value, None)


def clean_skill(value):
    """A self-reported skill, 1 to 99. None clears it."""
    return _whole_number(value, SKILL_MIN, SKILL_MAX)


def clean_height(value):
    """Height in cm, 120 to 230. None clears it."""
    return _whole_number(value, HEIGHT_MIN, HEIGHT_MAX)
