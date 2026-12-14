"""Shadow XI rules: formations, the percentage and the squad's numbers.

All but the last tests need no database. Every person here is invented.
"""

import pytest
from auth_helpers import add_user
from talent_helpers import make_talent

from app.talents import positions, shadow_rules
from app.talents.numbers import SKILLS

FORMATIONS = shadow_rules.FORMATIONS


def full(formation):
    """Every slot of a formation filled; each player is named after their slot."""
    return {slot: f"was {slot}" for slot in FORMATIONS[formation]}


# --- Formations ------------------------------------------------------------


def test_there_are_three_formations_and_4_3_3_is_first():
    assert list(FORMATIONS) == ["4-3-3", "4-4-2", "3-5-2"]
    assert shadow_rules.DEFAULT_FORMATION == "4-3-3"


@pytest.mark.parametrize("formation", list(FORMATIONS))
def test_a_formation_has_eleven_different_slots_from_the_goal(formation):
    slots = FORMATIONS[formation]

    assert len(slots) == len(set(slots)) == 11
    assert slots[0] == "GK"
    assert set(slots) <= set(shadow_rules.SLOTS)


def test_every_slot_is_used_by_some_formation():
    assert set().union(*FORMATIONS.values()) == set(shadow_rules.SLOTS)


def test_the_artboard_starts_on_lb():
    """features/ShadowXI: LB and ST are empty, and the panel says "Suggested for LB"."""
    empty = [slot for slot in FORMATIONS["4-3-3"] if slot in ("ST", "LB")]

    assert empty[0] == "LB"


# --- Changing the formation ------------------------------------------------


@pytest.mark.parametrize("before, after, moves, left_over", [
    ("4-3-3", "4-4-2", {"LW": "LM", "RW": "RM", "ST": "LST"}, ["CM"]),
    ("4-3-3", "3-5-2", {"ST": "LST"}, ["LB", "RB", "LW", "RW"]),
    ("4-4-2", "4-3-3", {"LM": "LW", "RM": "RW", "LST": "ST"}, ["RST"]),
    ("4-4-2", "3-5-2", {}, ["LB", "RB", "LM", "RM"]),
    ("3-5-2", "4-3-3", {"LST": "ST"}, ["CB", "LWB", "RWB", "RST"]),
    ("3-5-2", "4-4-2", {}, ["CB", "LWB", "CM", "RWB"]),
])
def test_players_keep_their_slot_or_its_equivalent(before, after, moves, left_over):
    slots, shortlist = shadow_rules.change_formation(full(before), after)

    kept = {slot: f"was {slot}" for slot in FORMATIONS[before] if slot in FORMATIONS[after]}
    moved = {to: f"was {source}" for source, to in moves.items()}
    assert slots == {**kept, **moved}
    assert shortlist == [f"was {slot}" for slot in left_over]


@pytest.mark.parametrize("before", list(FORMATIONS))
@pytest.mark.parametrize("after", list(FORMATIONS))
def test_nobody_is_lost_or_doubled(before, after):
    slots, shortlist = shadow_rules.change_formation(full(before), after)

    assert set(slots) <= set(FORMATIONS[after])
    assert sorted([*slots.values(), *shortlist]) == sorted(full(before).values())


def test_the_same_formation_moves_no_one():
    assert shadow_rules.change_formation(full("4-3-3"), "4-3-3") == (full("4-3-3"), [])


def test_an_empty_pitch_stays_empty():
    assert shadow_rules.change_formation({}, "3-5-2") == ({}, [])


@pytest.mark.parametrize("placed", [
    {"LW": "moving", "LM": "staying"}, {"LM": "staying", "LW": "moving"},
])
def test_a_mover_never_takes_a_slot_someone_keeps(placed):
    """Both can be placed at once only in saved data, but no one may be lost."""
    slots, shortlist = shadow_rules.change_formation(placed, "4-4-2")

    assert slots == {"LM": "staying"}
    assert shortlist == ["moving"]


@pytest.mark.parametrize("wrong", ["5-4-1", "", None])
def test_an_unknown_formation_is_the_callers_mistake(wrong):
    with pytest.raises(KeyError):
        shadow_rules.change_formation({}, wrong)


# --- Which positions a slot suggests ---------------------------------------


def test_every_position_fits_some_slot_and_only_known_ones():
    suggested = {code for slot in shadow_rules.SLOTS for code in shadow_rules.positions_for(slot)}

    assert suggested == set(positions.POSITIONS)


@pytest.mark.parametrize("left, right", [
    ("LB", "RB"), ("LWB", "RWB"), ("LM", "RM"), ("LW", "RW"),
])
def test_a_side_slot_suggests_no_one_from_the_other_side(left, right):
    mirrored = {code.replace("L", "R", 1) for code in shadow_rules.positions_for(left)}

    assert mirrored == set(shadow_rules.positions_for(right))
    assert not set(shadow_rules.positions_for(left)) & set(shadow_rules.positions_for(right))


# --- The percentage --------------------------------------------------------


RATED = {"pace": 90, "dribbling": 80, "passing": 70, "finishing": 60, "physical": 50}


@pytest.mark.parametrize("slot, expected", [
    ("LB", 70), ("RB", 70), ("LWB", 70), ("RWB", 70),   # pace, passing, physical
    ("LCB", 70), ("CB", 70), ("RCB", 70),               # physical, passing, pace
    ("LCM", 66), ("CM", 66), ("RCM", 66),               # passing, dribbling, physical
    ("LW", 80), ("RW", 80), ("LM", 80), ("RM", 80),     # pace, dribbling, passing
    ("ST", 66), ("LST", 66), ("RST", 66),               # finishing, pace, physical
])
def test_the_percentage_is_the_average_of_the_slots_three_skills(slot, expected):
    assert shadow_rules.fit(slot, RATED) == expected


def test_every_slot_but_the_goalkeepers_has_three_skills():
    for slot in shadow_rules.SLOTS:
        skills = shadow_rules.fit_skills(slot)
        if slot == "GK":
            assert skills is None
        else:
            assert len(set(skills)) == 3 and set(skills) <= set(SKILLS), slot


def test_it_is_rounded_down():
    assert shadow_rules.fit("LB", {"pace": 91, "passing": 91, "physical": 90}) == 90


@pytest.mark.parametrize("unknown", ["pace", "passing", "physical"])
def test_without_all_three_there_is_no_percentage(unknown):
    assert shadow_rules.fit("LB", {**RATED, unknown: None}) is None
    assert shadow_rules.fit("LB", {k: v for k, v in RATED.items() if k != unknown}) is None


def test_the_other_skills_do_not_count():
    assert shadow_rules.fit("LB", {**RATED, "dribbling": None, "finishing": 99}) == 70


def test_a_goalkeeper_has_no_percentage():
    assert shadow_rules.fit("GK", RATED) is None


# --- Suggestions -----------------------------------------------------------


def candidate(name, position, rating=None):
    return {"name": name, "position": position, **{skill: rating for skill in SKILLS}}


def names(pairs):
    return [(c["name"], percentage) for c, percentage in pairs]


def test_the_two_best_of_the_right_position_come_first():
    found = shadow_rules.suggestions("LB", [
        candidate("low", "LB", 60), candidate("striker", "ST", 99),
        candidate("best", "LWB", 91), candidate("second", "LB", 86),
        candidate("right back", "RB", 99),
    ])

    assert names(found) == [("best", 91), ("second", 86)]


def test_equal_percentages_keep_the_order_given():
    found = shadow_rules.suggestions("ST", [
        candidate("newest", "ST", 80), candidate("older", "CF", 80),
        candidate("oldest", "ST", 80),
    ])

    assert names(found) == [("newest", 80), ("older", 80)]


def test_someone_without_the_skills_is_not_suggested():
    found = shadow_rules.suggestions("LB", [
        candidate("unrated", "LB"), {**candidate("part", "LB", 80), "pace": None},
    ])

    assert found == []


def test_goalkeepers_are_suggested_as_given_without_a_number():
    found = shadow_rules.suggestions("GK", [
        candidate("newest", "GK"), candidate("outfield", "CB", 99),
        candidate("older", "GK", 99), candidate("oldest", "GK"),
    ])

    assert names(found) == [("newest", None), ("older", None)]


def test_a_player_with_no_main_position_is_not_suggested():
    assert shadow_rules.suggestions("CM", [candidate("draft", None, 90)]) == []


# --- The squad's numbers ---------------------------------------------------


def squad(*ages_and_feet):
    return [{"age": age, "strong_foot": foot} for age, foot in ages_and_feet]


def test_an_empty_pitch_has_no_average():
    assert shadow_rules.summary([]) == {"filled": 0, "average_age": None, "left_footed": 0}


def test_both_feet_is_not_left_footed():
    result = shadow_rules.summary(squad((19, "left"), (20, "both"), (21, "right"), (22, "left")))

    assert result == {"filled": 4, "average_age": 20.5, "left_footed": 2}


@pytest.mark.parametrize("ages, average", [
    ([19], 19.0),
    ([19, 20, 20], 19.7),
    ([20, 19, 19], 19.3),
    ([19] * 3 + [20] * 17, 19.9),  # 19.85 goes up; as a float it would go down
])
def test_the_average_age_has_one_decimal_with_halves_up(ages, average):
    result = shadow_rules.summary(squad(*((age, "right") for age in ages)))

    assert result["average_age"] == average


# --- The database agrees ---------------------------------------------------


def test_the_database_takes_every_slot_and_formation(migrated):
    public_id = make_talent(migrated)
    for number, slot in enumerate(shadow_rules.SLOTS):
        scout = add_user(migrated, email=f"scout{number}@example.com", role="scout")
        migrated.execute(
            "INSERT INTO talents.shadow_saves (user_id, profile_id, slot) "
            "SELECT %s, profile_id, %s FROM talents.profiles WHERE public_id = %s",
            (scout, slot, public_id))
    for number, formation in enumerate(FORMATIONS):
        scout = add_user(migrated, email=f"other{number}@example.com", role="scout")
        migrated.execute("INSERT INTO talents.shadow_xis (user_id, formation) VALUES (%s, %s)",
                         (scout, formation))


def test_the_database_takes_no_slot_the_rules_do_not_have(migrated):
    check = migrated.execute(
        "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
        "WHERE conname = 'shadow_saves_slot_check'").fetchone()[0]

    assert {part.split("'")[0] for part in check.split("'")[1::2]} == set(shadow_rules.SLOTS)
