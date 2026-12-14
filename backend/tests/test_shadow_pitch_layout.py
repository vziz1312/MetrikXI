"""The page draws each formation with its own places for the slots
(frontend/src/app/talent/shadow-xi/pitch.ts). The slot codes there must be the
API's, in the same order. No database here.
"""

import re
from pathlib import Path

from app.talents import shadow_rules

PITCH = (
    Path(__file__).parents[2] / "frontend" / "src" / "app" / "talent" / "shadow-xi" / "pitch.ts"
)


def test_the_page_draws_the_same_slots_as_the_api():
    source = PITCH.read_text(encoding="utf-8")
    table = source.split("export const PITCHES", 1)[1].split("\n};", 1)[0]

    drawn = {
        formation: tuple(re.findall(r"\['([A-Z]+)', \d+, \d+\]", spots))
        for formation, spots in re.findall(r"'(\d-\d-\d)': \[\n(.*?)\n  \],", table, re.DOTALL)
    }

    assert drawn == shadow_rules.FORMATIONS
