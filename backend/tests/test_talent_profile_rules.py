"""What a change to a profile may do. Pure unit tests: no database."""

import re
from pathlib import Path

import pytest

from app.talents import positions, profile_rules, text
from app.talents.profile_rules import missing_fields, validate_patch

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "002_talents.sql"

DRAFT = {"status": "draft", "position": None, "secondary_positions": []}
PUBLISHED = {"status": "published", "position": "LW", "secondary_positions": ["RW"]}


def codes(outcome):
    return {(p.field, p.code) for p in outcome.problems}


def test_the_required_fields_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")
    block = re.search(r"status = 'draft' OR \((.*?)\)\s*\)", sql, re.S).group(1)

    assert re.findall(r"(\w+) IS NOT NULL", block) == list(profile_rules.REQUIRED_TO_PUBLISH)


def test_missing_fields_follow_a_fixed_order():
    assert missing_fields({}) == [
        "display_name", "position", "strong_foot", "city", "country",
    ]
    assert missing_fields({"position": "LW", "city": "Sfax"}) == [
        "display_name", "strong_foot", "country",
    ]


def test_nothing_is_missing_once_everything_is_set():
    full = {"display_name": "Z", "position": "LW", "strong_foot": "left", "city": "S", "country": "TN"}

    assert missing_fields(full) == []


def test_other_fields_are_never_required():
    assert "bio" not in profile_rules.REQUIRED_TO_PUBLISH
    assert "current_club" not in profile_rules.REQUIRED_TO_PUBLISH
    assert not any(skill in profile_rules.REQUIRED_TO_PUBLISH
                   for skill in ("pace", "dribbling", "passing", "finishing", "physical"))


def test_nothing_sent_changes_nothing():
    assert validate_patch({}, DRAFT) == ({}, [])


def test_only_the_fields_sent_are_in_the_changes():
    outcome = validate_patch({"city": "  Sfax  ", "pace": 80}, DRAFT)

    assert outcome.changes == {"city": "Sfax", "pace": 80}
    assert outcome.problems == []


def test_null_and_empty_text_both_clear_a_field():
    outcome = validate_patch({"bio": "   ", "current_club": None, "height_cm": None,
                              "pace": None, "secondary_positions": None}, DRAFT)

    assert outcome.changes == {
        "bio": None, "current_club": None, "height_cm": None, "pace": None,
        "secondary_positions": [],
    }


def test_every_problem_is_reported_at_once():
    outcome = validate_patch({"city": "<b>", "pace": 0, "country": "XX", "bio": "a" * 501}, DRAFT)

    assert codes(outcome) == {
        ("city", text.HTML_CHARACTERS), ("pace", "out_of_range"),
        ("country", "unknown_country"), ("bio", text.TOO_LONG),
    }


def test_a_message_is_given_with_each_problem_and_never_the_input():
    outcome = validate_patch({"city": "SECRET<b>", "country": "SECRET"}, DRAFT)

    assert len(outcome.problems) == 2
    for problem in outcome.problems:
        assert problem.message and "SECRET" not in problem.message


def test_the_contact_message_is_the_agreed_one():
    outcome = validate_patch({"bio": "write to me at ziad@example.com"}, DRAFT)

    assert outcome.problems[0].message == "Do not put contact details in your profile."


def test_the_secondary_positions_are_cleaned_against_the_new_main_position():
    outcome = validate_patch({"position": "RW", "secondary_positions": ["LW", "LW", "CF"]}, PUBLISHED)

    assert outcome.problems == []
    assert outcome.changes == {"position": "RW", "secondary_positions": ["LW", "CF"]}


def test_the_new_main_position_cannot_be_in_the_new_list():
    outcome = validate_patch({"position": "RW", "secondary_positions": ["RW"]}, DRAFT)

    assert codes(outcome) == {("secondary_positions", positions.SAME_AS_MAIN)}


def test_the_list_is_checked_against_the_main_position_already_saved():
    outcome = validate_patch({"secondary_positions": ["LW"]}, PUBLISHED)

    assert codes(outcome) == {("secondary_positions", positions.SAME_AS_MAIN)}


def test_a_new_main_position_cannot_be_one_of_the_saved_other_positions():
    outcome = validate_patch({"position": "RW"}, PUBLISHED)  # RW is already an other position

    assert codes(outcome) == {("position", positions.SAME_AS_MAIN)}
    assert "position" not in outcome.changes


def test_clearing_the_main_position_never_clashes():
    outcome = validate_patch({"position": None}, {**DRAFT, "secondary_positions": ["RW"]})

    assert outcome.problems == []
    assert outcome.changes == {"position": None}


def test_a_wrong_main_position_still_has_its_list_checked():
    outcome = validate_patch({"position": "XX", "secondary_positions": ["YY"]}, DRAFT)

    assert codes(outcome) == {("position", positions.UNKNOWN_POSITION),
                              ("secondary_positions", positions.UNKNOWN_POSITION)}


@pytest.mark.parametrize("field, value", [
    ("display_name", None), ("display_name", "  "), ("position", None), ("strong_foot", None),
    ("city", None), ("city", ""), ("country", None),
])
def test_a_published_profile_cannot_lose_a_field_it_needs(field, value):
    outcome = validate_patch({field: value}, PUBLISHED)

    assert codes(outcome) == {(field, profile_rules.REQUIRED_WHILE_PUBLISHED)}


@pytest.mark.parametrize("field, value", [
    ("display_name", None), ("position", None), ("city", None), ("country", None),
])
def test_a_draft_can_lose_any_field(field, value):
    assert validate_patch({field: value}, DRAFT).problems == []


def test_a_published_profile_can_change_what_it_needs_and_clear_what_it_does_not():
    outcome = validate_patch(
        {"city": "Tunis", "bio": None, "pace": None, "current_club": None, "height_cm": None},
        PUBLISHED,
    )

    assert outcome.problems == []
    assert outcome.changes["city"] == "Tunis"


def test_the_published_message_says_what_to_do():
    outcome = validate_patch({"city": None}, PUBLISHED)

    assert outcome.problems[0].message == (
        "This is needed while your profile is public. Unpublish it first."
    )
