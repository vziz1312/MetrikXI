"""Skill and height rules. Pure unit tests: no database."""

import re
from pathlib import Path

import pytest

from app.talents import numbers
from app.talents.numbers import clean_height, clean_skill

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "002_talents.sql"


def test_the_five_skills_are_these():
    assert numbers.SKILLS == ("pace", "dribbling", "passing", "finishing", "physical")


def test_the_limits_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")

    for skill in numbers.SKILLS:
        assert f"{skill} BETWEEN {numbers.SKILL_MIN} AND {numbers.SKILL_MAX}" in sql
    assert f"height_cm BETWEEN {numbers.HEIGHT_MIN} AND {numbers.HEIGHT_MAX}" in sql


@pytest.mark.parametrize("value", [1, 2, 50, 98, 99])
def test_a_skill_from_1_to_99_is_accepted(value):
    assert clean_skill(value) == (value, None)


def test_no_skill_means_unknown():
    assert clean_skill(None) == (None, None)


@pytest.mark.parametrize("value", [0, -1, 100, 101, 1000, 10**30, -(10**30)])
def test_a_skill_outside_1_to_99_is_refused_and_zero_is_not_unknown(value):
    assert clean_skill(value) == (None, numbers.OUT_OF_RANGE)


@pytest.mark.parametrize("value", ["50", "", "fifty", 50.0, 49.5, True, False, [50], {"v": 50},
                                   b"50", float("nan")])
def test_a_skill_must_be_a_whole_number(value):
    assert clean_skill(value) == (None, numbers.NOT_A_NUMBER)


@pytest.mark.parametrize("value", [120, 121, 178, 229, 230])
def test_a_height_from_120_to_230_is_accepted(value):
    assert clean_height(value) == (value, None)


def test_no_height_means_unknown():
    assert clean_height(None) == (None, None)


@pytest.mark.parametrize("value", [0, 119, 231, 1780, -180])
def test_a_height_outside_120_to_230_is_refused(value):
    assert clean_height(value) == (None, numbers.OUT_OF_RANGE)


@pytest.mark.parametrize("value", ["180", 180.0, 180.5, True, [180]])
def test_a_height_must_be_a_whole_number(value):
    assert clean_height(value) == (None, numbers.NOT_A_NUMBER)


def test_messages_are_plain_and_say_the_range():
    assert numbers.message("pace", numbers.OUT_OF_RANGE) == (
        "Enter a whole number from 1 to 99, or leave it empty."
    )
    assert numbers.message("finishing", numbers.NOT_A_NUMBER) == (
        "Enter a whole number from 1 to 99, or leave it empty."
    )
    assert numbers.message("height_cm", numbers.OUT_OF_RANGE) == (
        "Enter a height in cm from 120 to 230."
    )


def test_a_message_never_contains_a_number_that_was_sent():
    for code in (numbers.NOT_A_NUMBER, numbers.OUT_OF_RANGE):
        assert "31337" not in numbers.message("pace", code)
        assert "31337" not in numbers.message("height_cm", code)


def test_the_migration_has_a_range_for_each_number():
    sql = MIGRATION.read_text(encoding="utf-8")

    assert len(re.findall(r"smallint CHECK \(\w+ BETWEEN", sql)) == 6
