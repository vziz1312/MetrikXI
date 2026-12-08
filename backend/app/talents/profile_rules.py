"""What a change to a profile may do. Pure: no database, no web code.

`validate_patch` takes what the person sent and the profile as it is now, and
says what to write and what is wrong. Every field is checked, so the person
sees all the problems at once. Either nothing is written or all of it is.
"""

from typing import NamedTuple

from app.talents import countries, numbers, positions, text
from app.talents.checked import Checked

REQUIRED_WHILE_PUBLISHED = "required_while_published"
REQUIRED_MESSAGE = "This is needed while your profile is public. Unpublish it first."

# What a profile needs before it can be public. Same list as the CHECK in the migration.
REQUIRED_TO_PUBLISH = ("display_name", "position", "strong_foot", "city", "country")
TEXT_FIELDS = ("display_name", "city", "current_club", "bio")

NOT_ON_OR_OFF = "not_on_or_off"
NOT_ON_OR_OFF_MESSAGE = "Choose on or off."


class Problem(NamedTuple):
    field: str
    code: str
    message: str


class Outcome(NamedTuple):
    changes: dict  # column -> new value; only the fields that were sent
    problems: list  # of Problem


def missing_fields(profile):
    """The fields still needed to publish, in a fixed order."""
    return [field for field in REQUIRED_TO_PUBLISH if profile.get(field) is None]


def _problem(field, checked, message):
    return Problem(field, checked.error, message)


def validate_patch(sent, current):
    """Check the fields in `sent` (a dict of only what the person sent).

    `current` is the profile now: position, secondary_positions and status are used.
    """
    changes, problems = {}, []

    def take(field, checked, message_for):
        if checked.ok:
            changes[field] = checked.value
        else:
            problems.append(_problem(field, checked, message_for(checked.error)))

    for field in TEXT_FIELDS:
        if field in sent:
            take(field, text.clean_text(field, sent[field]), lambda c, f=field: text.message(f, c))
    if "country" in sent:
        take("country", countries.clean_country(sent["country"]),
             lambda c: countries.UNKNOWN_COUNTRY_MESSAGE)
    if "position" in sent:
        take("position", positions.clean_position(sent["position"]), positions.message)
    if "strong_foot" in sent:
        take("strong_foot", positions.clean_foot(sent["strong_foot"]), positions.message)
    if "height_cm" in sent:
        take("height_cm", numbers.clean_height(sent["height_cm"]),
             lambda c: numbers.message("height_cm", c))
    for skill in numbers.SKILLS:
        if skill in sent:
            take(skill, numbers.clean_skill(sent[skill]),
                 lambda c, s=skill: numbers.message(s, c))

    if "public_link" in sent:
        # A switch: it cannot be emptied. The request model has already refused non-booleans.
        if sent["public_link"] is None:
            problems.append(Problem("public_link", NOT_ON_OR_OFF, NOT_ON_OR_OFF_MESSAGE))
        else:
            changes["public_link"] = sent["public_link"]

    # The main position as it will be after this change. If it was sent but is wrong,
    # that is already a problem and there is nothing to compare with.
    position_ok = "position" not in sent or "position" in changes
    main = changes["position"] if "position" in changes else current.get("position")
    if "secondary_positions" in sent:
        compare_with = main if position_ok else None  # the list itself is checked either way
        take("secondary_positions",
             positions.clean_secondary_positions(compare_with, sent["secondary_positions"]),
             positions.message)
    elif position_ok and changes.get("position") in (current.get("secondary_positions") or []):
        # A new main position that is already one of the other positions.
        problems.append(Problem("position", positions.SAME_AS_MAIN,
                                positions.message(positions.SAME_AS_MAIN)))
        changes.pop("position", None)

    if current.get("status") == "published":
        for field in REQUIRED_TO_PUBLISH:
            if field in changes and changes[field] is None:
                problems.append(Problem(field, REQUIRED_WHILE_PUBLISHED, REQUIRED_MESSAGE))

    return Outcome(changes, problems)
