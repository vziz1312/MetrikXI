"""Similar Players: the rules and the maths. No SQL and no web code here."""

import math

MIN_APPEARANCES = 100
OUTFIELD_POSITIONS = ("Defender", "Midfield", "Attack")
DEFAULT_LIMIT = 10
MAX_LIMIT = 50

MODEL = (
    "similarity = 1 / (1 + Euclidean distance) between goals per appearance "
    "and assists per appearance, within the same position"
)

LIMITATIONS = [
    "Uses only goals and assists per appearance, not playing style, defending or passing.",
    "A short substitute appearance counts the same as a full match.",
    "League and opponent strength are ignored.",
    "Rates cover all recorded club matches since July 2012, not current form, "
    "and coverage is incomplete.",
    "The rank only orders players by how close their goals and assists per appearance "
    "are. It is not a probability or a percentage match.",
    "Neighbouring ranks can have almost or exactly the same rates, so one place higher "
    "may mean very little.",
    "Goals and assists are not scaled, so their influence differs by position.",
]


class NotComparable(Exception):
    """This player cannot be compared. The message says why."""


def check_comparable(player):
    """Raise NotComparable if we cannot look for players similar to this one."""
    if player["position"] == "Goalkeeper":
        raise NotComparable("Similar Players does not cover goalkeepers")
    if player["position"] not in OUTFIELD_POSITIONS:
        raise NotComparable("Similar Players needs a known position")
    appearances = player["appearances"] or 0  # None means no recorded matches
    if appearances < MIN_APPEARANCES:
        raise NotComparable(
            f"Similar Players needs at least {MIN_APPEARANCES} recorded club appearances; "
            f"this player has {appearances}"
        )


def distance_between(a, b):
    """Straight-line (Euclidean) distance between two players' rates."""
    # Each player is a point: (goals per appearance, assists per appearance).
    # hypot(x, y) is the square root of x² + y².
    return math.hypot(
        a["goals_per_appearance"] - b["goals_per_appearance"],
        a["assists_per_appearance"] - b["assists_per_appearance"],
    )


def similarity_score(distance):
    """1 for identical rates, falling towards 0 as the distance grows."""
    return 1 / (1 + distance)


def rank_similar(target, candidates, limit):
    """Return the closest candidates, best first, with rank, distance and score."""
    scored = [{**c, "distance": distance_between(target, c)} for c in candidates]
    # Smallest distance first. On a tie: more appearances, then lower ID.
    # (The minus sign puts the larger number of appearances first.)
    scored.sort(key=lambda c: (c["distance"], -c["appearances"], c["player_id"]))
    return [
        {**c, "rank": rank, "similarity": similarity_score(c["distance"])}
        for rank, c in enumerate(scored[:limit], start=1)
    ]
