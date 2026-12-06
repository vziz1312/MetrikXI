"""Positions, groups and feet. Pure unit tests: no database."""

import re
from pathlib import Path

import pytest

from app.services import similarity
from app.talents import positions
from app.talents.positions import (
    clean_foot, clean_position, clean_secondary_positions, position_group,
)

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "002_talents.sql"


def codes_in(text):
    return re.findall(r"'(\w+)'", text)


# --- Agreement with the migration and with the Pro database ----------------


def test_the_position_codes_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")
    listed = re.search(r"position\s+text CHECK \(position IN \(([^)]*)\)", sql).group(1)

    assert set(codes_in(listed)) == set(positions.POSITIONS)
    assert len(positions.POSITIONS) == 15
    assert len(set(positions.POSITIONS)) == 15


def test_the_secondary_list_in_the_migration_has_the_same_codes():
    sql = MIGRATION.read_text(encoding="utf-8")
    listed = re.search(r"secondary_positions <@ ARRAY\[([^\]]*)\]", sql).group(1)

    assert set(codes_in(listed)) == set(positions.POSITIONS)


def test_the_groups_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")
    found = {}
    for single, several, group in re.findall(
        r"WHEN position (?:= '(\w+)'|IN \(([^)]*)\)) THEN '(\w+)'", sql
    ):
        for code in ([single] if single else codes_in(several)):
            found[code] = group

    assert found == positions.GROUP_OF


def test_the_group_words_are_the_pro_databases():
    pro = {"Goalkeeper", *similarity.OUTFIELD_POSITIONS}

    assert set(positions.GROUPS) == pro


def test_every_position_is_in_exactly_one_group():
    listed = [code for codes in positions.GROUPS.values() for code in codes]

    assert sorted(listed) == sorted(positions.POSITIONS)


@pytest.mark.parametrize("code, group", [
    ("GK", "Goalkeeper"),
    ("CB", "Defender"), ("LB", "Defender"), ("RB", "Defender"),
    ("LWB", "Defender"), ("RWB", "Defender"),
    ("CDM", "Midfield"), ("CM", "Midfield"), ("CAM", "Midfield"),
    ("LM", "Midfield"), ("RM", "Midfield"),
    ("LW", "Attack"), ("RW", "Attack"), ("CF", "Attack"), ("ST", "Attack"),
])
def test_each_position_has_its_group(code, group):
    assert position_group(code) == group


@pytest.mark.parametrize("value", [None, "", "lw", "XX", "Attack", 5, ["LW"]])
def test_no_group_for_a_missing_or_unknown_position(value):
    assert position_group(value) is None


# --- Main position and foot ------------------------------------------------


@pytest.mark.parametrize("code", positions.POSITIONS)
def test_every_listed_position_is_accepted(code):
    assert clean_position(code) == (code, None)


def test_no_position_clears_it():
    assert clean_position(None) == (None, None)


@pytest.mark.parametrize("value", ["", " LW", "LW ", "lw", "Lw", "FW", "SW", "Striker", 5, True,
                                   ["LW"], {"LW": 1}])
def test_any_other_position_is_refused(value):
    assert clean_position(value) == (None, positions.UNKNOWN_POSITION)


@pytest.mark.parametrize("foot", ["left", "right", "both"])
def test_the_three_feet_are_accepted(foot):
    assert clean_foot(foot) == (foot, None)


def test_no_foot_clears_it():
    assert clean_foot(None) == (None, None)


@pytest.mark.parametrize("value", ["", "Left", "LEFT", " left", "either", "l", 1, ["left"]])
def test_any_other_foot_is_refused(value):
    assert clean_foot(value) == (None, positions.UNKNOWN_FOOT)


# --- Other positions -------------------------------------------------------


def test_other_positions_keep_their_order():
    assert clean_secondary_positions("LW", ["ST", "RW", "CF"]) == (["ST", "RW", "CF"], None)


def test_repeated_positions_are_dropped_and_the_first_place_is_kept():
    assert clean_secondary_positions("LW", ["RW", "RW", "CF", "RW", "CF"]) == (["RW", "CF"], None)


def test_repeats_are_dropped_before_counting():
    five_with_repeats = ["RW", "RW", "CF", "CF", "ST"]

    assert clean_secondary_positions("LW", five_with_repeats) == (["RW", "CF", "ST"], None)


def test_three_other_positions_are_the_most():
    assert clean_secondary_positions("LW", ["RW", "CF", "ST"]).ok
    assert clean_secondary_positions("LW", ["RW", "CF", "ST", "CAM"]) == (
        None, positions.TOO_MANY,
    )


def test_none_and_an_empty_list_clear_the_other_positions():
    assert clean_secondary_positions("LW", None) == ([], None)
    assert clean_secondary_positions("LW", []) == ([], None)


def test_a_tuple_works_like_a_list():
    assert clean_secondary_positions("LW", ("RW", "CF")) == (["RW", "CF"], None)


def test_the_main_position_cannot_be_an_other_position():
    assert clean_secondary_positions("LW", ["RW", "LW"]) == (None, positions.SAME_AS_MAIN)
    assert clean_secondary_positions("LW", ["LW", "LW"]) == (None, positions.SAME_AS_MAIN)


def test_without_a_main_position_nothing_clashes():
    assert clean_secondary_positions(None, ["LW", "RW"]) == (["LW", "RW"], None)


@pytest.mark.parametrize("values", [["XX"], ["lw"], ["RW", ""], [None], [5], [["RW"]], ["RW", "FW"]])
def test_an_unknown_other_position_is_refused(values):
    assert clean_secondary_positions("LW", values) == (None, positions.UNKNOWN_POSITION)


@pytest.mark.parametrize("value", ["RW", "RW,CF", 5, {"RW": 1}, {"RW"}, b"RW"])
def test_other_positions_must_be_a_list(value):
    assert clean_secondary_positions("LW", value) == (None, positions.NOT_A_LIST)


def test_a_string_is_not_read_letter_by_letter():
    assert clean_secondary_positions("LW", "RWCF") == (None, positions.NOT_A_LIST)


def test_a_huge_list_is_refused_at_once():
    assert clean_secondary_positions("LW", ["RW"] * 1000) == (None, positions.TOO_MANY)


def test_an_unknown_code_is_reported_before_too_many():
    values = ["XX", "RW", "CF", "ST", "CAM"]

    assert clean_secondary_positions("LW", values) == (None, positions.UNKNOWN_POSITION)


def test_every_error_code_has_a_plain_message():
    for code in (
        positions.UNKNOWN_POSITION, positions.UNKNOWN_FOOT, positions.NOT_A_LIST,
        positions.TOO_MANY, positions.SAME_AS_MAIN,
    ):
        assert positions.message(code).endswith(".")
