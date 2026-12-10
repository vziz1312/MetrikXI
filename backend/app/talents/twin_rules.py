"""Talent twins: how alike two players' self-rated skills are. Pure: no database, no web code.

Similarity = 100 - 2 x the average gap, over the skills BOTH players have rated,
rounded down and never below 0. It measures what the two players say about
themselves and nothing else: not position, foot, age, city or how anyone plays.

An unknown skill is left out. It is never counted as 0 or as an average.
"""

from typing import NamedTuple

from app.talents.numbers import SKILLS

# With fewer skills in common, a score would say too little to be shown.
MINIMUM_SHARED = 3
# A twin is strictly above this.
THRESHOLD = 80
# A skill is shown as shared when the two ratings are this close.
CLOSE_GAP = 5
SHARED_SHOWN = 2

# Why a player has no twins list at all.
OK, GOALKEEPER, NOT_ENOUGH_SKILLS = "ok", "goalkeeper", "not_enough_skills"


class Match(NamedTuple):
    similarity: int
    skills_compared: int
    shared_skills: tuple  # the closest skills, closest first
    same_foot: bool


def rated_skills(player):
    """The names of the skills this player has given a value."""
    return tuple(skill for skill in SKILLS if player.get(skill) is not None)


def state_of(player):
    """Whether twins can be looked for at all. Goalkeepers have none."""
    if player["position"] == "GK":
        return GOALKEEPER
    if len(rated_skills(player)) < MINIMUM_SHARED:
        return NOT_ENOUGH_SKILLS
    return OK


def compare(player, other):
    """The Match of two players, or None if they share too few rated skills."""
    gaps = [
        (abs(player[skill] - other[skill]), skill)
        for skill in rated_skills(player)
        if other.get(skill) is not None
    ]
    count = len(gaps)
    if count < MINIMUM_SHARED:
        return None
    total = sum(gap for gap, _ in gaps)
    # floor(100 - 2 x total / count), in whole numbers so that no rounding error can lift it.
    similarity = max(0, (100 * count - 2 * total) // count)
    # sorted() keeps the SKILLS order for equal gaps.
    close = sorted((pair for pair in gaps if pair[0] <= CLOSE_GAP), key=lambda pair: pair[0])
    return Match(
        similarity=similarity,
        skills_compared=count,
        shared_skills=tuple(skill for _, skill in close[:SHARED_SHOWN]),
        same_foot=player["strong_foot"] == other["strong_foot"],
    )


def find_twins(player, candidates):
    """Every twin among the candidates, best first, as (candidate, Match) pairs.

    Equal scores: more skills compared first, then the same foot. After that the
    order the candidates came in is kept.
    """
    matches = ((candidate, compare(player, candidate)) for candidate in candidates)
    twins = [pair for pair in matches if pair[1] and pair[1].similarity > THRESHOLD]
    twins.sort(key=lambda pair: (
        -pair[1].similarity, -pair[1].skills_compared, not pair[1].same_foot
    ))
    return twins
