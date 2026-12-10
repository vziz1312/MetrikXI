"""The Talent twins formula, with no database. Every player here is invented."""

import pytest

from app.talents import twin_rules
from app.talents.twin_rules import compare, find_twins, state_of


def player(pace=None, dribbling=None, passing=None, finishing=None, physical=None,
           position="LW", foot="left", name="Sami B."):
    return {
        "display_name": name, "position": position, "strong_foot": foot, "pace": pace,
        "dribbling": dribbling, "passing": passing, "finishing": finishing,
        "physical": physical,
    }


def level(value, **options):
    """Every skill the same."""
    return player(value, value, value, value, value, **options)


SAMI = player(86, 88, 74, 70, 64)


def test_the_approved_example():
    yassine = player(82, 90, 70, None, 60)

    match = compare(SAMI, yassine)

    # Gaps 4, 2, 4 and 4 over the four skills both rated: 100 - 2 x 3.5.
    assert match.similarity == 93
    assert match.skills_compared == 4
    assert match.shared_skills == ("dribbling", "pace")
    assert match.same_foot is True


def test_an_unknown_skill_is_left_out_on_either_side():
    gap = player(86, 88, 74, None, 64)
    full = player(86, 88, 74, 10, 64)

    for one, other in ((gap, full), (full, gap)):
        match = compare(one, other)
        assert (match.similarity, match.skills_compared) == (100, 4)


def test_three_skills_in_common_are_enough_and_two_are_not():
    assert compare(SAMI, player(86, 88, 74)).skills_compared == 3
    assert compare(SAMI, player(86, 88)) is None
    # Three each, but only one the same.
    assert compare(player(86, 88, 74), player(None, None, 74, 70, 64)) is None


@pytest.mark.parametrize("total_gap, similarity", [
    (0, 100),
    (1, 99),   # 99.6 is rounded down, never up
    (47, 81),  # 81.2
    (48, 80),  # 80.8
    (50, 80),
])
def test_the_score_is_rounded_down(total_gap, similarity):
    base = level(50)
    other = dict(base, pace=50 + total_gap)

    assert compare(base, other).similarity == similarity


def test_the_score_never_goes_below_zero():
    assert compare(level(1), level(99)).similarity == 0


def test_only_close_skills_are_called_shared():
    match = compare(level(50), player(55, 56, 53, 99, 50))

    assert match.shared_skills == ("physical", "passing")  # closest first
    assert compare(level(50), level(56)).shared_skills == ()
    # Equal gaps keep the usual order of the skills.
    assert compare(level(50), level(55)).shared_skills == ("pace", "dribbling")


def test_the_foot_is_the_same_only_when_it_is_the_same_word():
    assert compare(level(50), level(50, foot="right")).same_foot is False
    assert compare(level(50), level(50, foot="both")).same_foot is False
    assert compare(level(50, foot="both"), level(50, foot="both")).same_foot is True


def test_a_twin_is_above_80_and_80_is_not():
    candidates = [dict(level(50, name="At80"), pace=98), dict(level(50, name="At81"), pace=97)]

    assert [row["display_name"] for row, _ in find_twins(level(50), candidates)] == ["At81"]


def test_the_order():
    candidates = [
        level(52, name="Lower"),
        player(50, 50, 50, name="Fewer"),
        level(50, foot="right", name="OtherFoot"),
        level(50, name="First"),
        level(50, name="Second"),
    ]

    found = [row["display_name"] for row, _ in find_twins(level(50), candidates)]

    # Score, then skills compared, then foot, then the order they came in.
    assert found == ["First", "Second", "OtherFoot", "Fewer", "Lower"]


def test_who_can_have_twins():
    assert state_of(SAMI) == twin_rules.OK
    assert state_of(player(80, 80, 80)) == twin_rules.OK
    assert state_of(player(80, 80)) == twin_rules.NOT_ENOUGH_SKILLS
    assert state_of(player()) == twin_rules.NOT_ENOUGH_SKILLS
    assert state_of(level(80, position="GK")) == twin_rules.GOALKEEPER
    assert state_of(player(position="GK")) == twin_rules.GOALKEEPER
