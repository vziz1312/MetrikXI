"""Shadow XI: the formations, the percentage and the squad's numbers. Pure: no
database, no web code.

The slot codes match the CHECK in db/migrations/010_shadow_xi.sql. Where each
slot sits on the pitch is the page's business, not this file's.

The percentage ("fit") is the average, rounded down, of three self-rated skills
that matter for a slot. It is what the player says about themselves and nothing
else. An unknown skill is never counted as 0: without all three there is no
percentage. Goalkeepers have none.

Two choices approved by the owner, both in SLOTS below:
- Which main positions each slot suggests. A side slot suggests only its own
  side: LB takes LB and LWB, LWB takes LWB and LB, LM takes LM and LW, LW takes
  LW and LM, and the same on the right. Centre-back slots take CB, central
  midfield slots CM, CDM and CAM, striker slots ST and CF, and GK takes GK.
- LM and RM use the wide attack skills (pace, dribbling, passing), not the
  midfield ones.

Unknown formations and slots are a mistake of the caller, who checks what was
sent first: these functions raise KeyError for them.
"""

# Slots in order: from the goal forward, left to right. The first empty one is
# the slot the page starts on.
FORMATIONS = {
    "4-3-3": ("GK", "LB", "LCB", "RCB", "RB", "LCM", "CM", "RCM", "LW", "ST", "RW"),
    "4-4-2": ("GK", "LB", "LCB", "RCB", "RB", "LM", "LCM", "RCM", "RM", "LST", "RST"),
    "3-5-2": ("GK", "LCB", "CB", "RCB", "LWB", "LCM", "CM", "RCM", "RWB", "LST", "RST"),
}
DEFAULT_FORMATION = "4-3-3"

# When the formation changes, a player keeps their slot if the new one has it.
# Otherwise they move to its equivalent here, or back to the shortlist.
EQUIVALENTS = {"LW": "LM", "LM": "LW", "RW": "RM", "RM": "RW", "ST": "LST", "LST": "ST"}

_FULL_BACK = ("pace", "passing", "physical")
_CENTRE_BACK = ("physical", "passing", "pace")
_MIDFIELD = ("passing", "dribbling", "physical")
_WIDE = ("pace", "dribbling", "passing")
_STRIKER = ("finishing", "pace", "physical")

# For each slot: the main positions that are suggested for it, and the three
# skills of its percentage (None for no percentage).
SLOTS = {
    "GK": (("GK",), None),
    "LB": (("LB", "LWB"), _FULL_BACK),
    "RB": (("RB", "RWB"), _FULL_BACK),
    "LWB": (("LWB", "LB"), _FULL_BACK),
    "RWB": (("RWB", "RB"), _FULL_BACK),
    "LCB": (("CB",), _CENTRE_BACK),
    "CB": (("CB",), _CENTRE_BACK),
    "RCB": (("CB",), _CENTRE_BACK),
    "LCM": (("CM", "CDM", "CAM"), _MIDFIELD),
    "CM": (("CM", "CDM", "CAM"), _MIDFIELD),
    "RCM": (("CM", "CDM", "CAM"), _MIDFIELD),
    "LM": (("LM", "LW"), _WIDE),
    "RM": (("RM", "RW"), _WIDE),
    "LW": (("LW", "LM"), _WIDE),
    "RW": (("RW", "RM"), _WIDE),
    "ST": (("ST", "CF"), _STRIKER),
    "LST": (("ST", "CF"), _STRIKER),
    "RST": (("ST", "CF"), _STRIKER),
}

MOST_SUGGESTED = 2  # the artboard draws two
MOST_SAVED = 50  # visible saved players, for each person

# Shown with every percentage.
FIT_CAPTION = "% is the average of three self-rated skills for this position."


def change_formation(placed, formation):
    """Where the players of `placed` go in another formation.

    `placed` maps a slot to a player (anything). Returns (slots, shortlist): the
    new mapping, and the players with no slot left, in the order given. Nobody is
    lost and nobody is put anywhere twice.
    """
    slots = FORMATIONS[formation]
    # Those who keep their own slot go first, so no one moving can take it.
    moved = {slot: who for slot, who in placed.items() if slot in slots}
    shortlist = []
    for slot, who in placed.items():
        if slot in slots:
            continue
        other = EQUIVALENTS.get(slot)
        if other in slots and other not in moved:
            moved[other] = who
        else:
            shortlist.append(who)
    return moved, shortlist


def positions_for(slot):
    """The main positions suggested for a slot."""
    return SLOTS[slot][0]


def fit_skills(slot):
    """The three skills of a slot's percentage, or None for a slot with none."""
    return SLOTS[slot][1]


def fit(slot, player):
    """The percentage of a player for a slot, or None if there is none to give."""
    skills = fit_skills(slot)
    if skills is None:
        return None
    ratings = [player.get(skill) for skill in skills]
    if None in ratings:
        return None
    return sum(ratings) // len(ratings)


def suggestions(slot, candidates):
    """The best candidates for a slot, MOST_SUGGESTED at most, as (candidate, fit) pairs.

    Only those whose main position suits the slot and, where the slot has a
    percentage, who have rated all three of its skills. Highest first. Equal
    ones, and all goalkeepers, keep the order they came in (newest first).
    """
    positions = positions_for(slot)
    suited = [(c, fit(slot, c)) for c in candidates if c.get("position") in positions]
    if fit_skills(slot) is not None:
        suited = [pair for pair in suited if pair[1] is not None]
        suited.sort(key=lambda pair: -pair[1])  # sort() keeps the order of equals
    return suited[:MOST_SUGGESTED]


def summary(players):
    """The numbers above the pitch, for the players ON the pitch.

    Each has "age" (whole years) and "strong_foot". "both" is not left-footed.
    The average age has one decimal, halves up, and is None for an empty pitch.
    """
    count = len(players)
    total = sum(player["age"] for player in players)
    return {
        "filled": count,
        # In whole numbers: floats would round some halves down.
        "average_age": (20 * total + count) // (2 * count) / 10 if count else None,
        "left_footed": sum(player["strong_foot"] == "left" for player in players),
    }
