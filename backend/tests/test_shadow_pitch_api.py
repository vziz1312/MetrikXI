"""Shadow XI: changing the formation, and the suggestions for a slot.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

from uuid import uuid4

import pytest
from auth_helpers import TODAY
from talent_helpers import browser_for, make_talent
from test_shadow_api import (
    REFUSED, XI, assert_limited, code, everything_else, everything_they_can_see, look, pitch,
    place, player_url, refused_browser, rows, save, signed_in_player,
)

from app.main import app
from app.talents import public_repository, shadow_rules

FORMATION = f"{XI}/formation"
SUGGESTIONS = f"{XI}/suggestions"
CAPTION = "% is the average of three self-rated skills for this position."
RATED = {"pace": 80, "dribbling": 80, "passing": 80, "finishing": 80, "physical": 80}


def change(browser, formation):
    return browser.put(FORMATION, json={"formation": formation})


def suggest(browser, slot="LB"):
    response = browser.get(SUGGESTIONS, params={"slot": slot})
    assert response.status_code == 200, response.text
    return response.json()


def suggested(browser, slot="LB"):
    return [(item["display_name"], item["fit"]) for item in suggest(browser, slot)["items"]]


def talent(db, name, position="LB", rating=80, **fields):
    skills = {skill: rating for skill in RATED}
    return make_talent(db, name, position=position, **{**skills, **fields})


def fill_every_slot(db, browser, formation="4-3-3"):
    """One player per slot, each named after it."""
    for slot in shadow_rules.FORMATIONS[formation]:
        assert place(browser, slot, make_talent(db, f"was {slot}")).status_code == 204


def hide(db, name):
    db.execute("UPDATE talents.profiles SET status = 'draft', published_at = NULL "
               "WHERE display_name = %s", (name,))


def show(db, name):
    db.execute("UPDATE talents.profiles SET status = 'published', published_at = now() "
               "WHERE display_name = %s", (name,))


@pytest.fixture
def scout(client, db):
    return browser_for(db, "scout", "sami@example.com")


# --- Who may use them -------------------------------------------------------


def test_the_shadow_xi_routes_are_exactly_these():
    """A new one must be added here, after deciding who may call it and how it is limited."""
    found = {path: sorted(methods) for path, methods in app.openapi()["paths"].items()
             if path.startswith("/scout/shadow-xi")}

    assert found == {
        XI: ["get"],
        f"{XI}/players/{{public_id}}": ["delete", "put"],
        f"{XI}/slots/{{slot}}": ["delete", "put"],
        FORMATION: ["put"],
        SUGGESTIONS: ["get"],
    }


@pytest.mark.parametrize("who", list(REFUSED))
def test_others_are_refused_before_any_profile_is_read(db, client, monkeypatch, who):
    def looked(*args, **kwargs):
        raise AssertionError("a profile was looked up")

    monkeypatch.setattr(public_repository, "shadow_candidates", looked)
    status, expected = REFUSED[who]
    browser = refused_browser(db, who)

    for response in (change(browser, "4-4-2"),
                     browser.get(SUGGESTIONS, params={"slot": "LB"})):
        assert response.status_code == status
        if expected:
            assert code(response) == expected
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-robots-tag"] == "noindex"
    assert db.execute("SELECT count(*) FROM talents.shadow_xis").fetchone() == (0,)


def test_an_admin_may(db, client):
    admin = browser_for(db, "admin")

    assert change(admin, "3-5-2").status_code == 204
    assert suggest(admin, "CB")["items"] == []


def test_a_change_must_come_from_our_own_pages_and_be_json(db, scout):
    assert scout.put(FORMATION, content='{"formation":"4-4-2"}',
                     headers={"Content-Type": "text/plain"}).status_code == 415
    scout.headers["Origin"] = "https://elsewhere.example"
    assert change(scout, "4-4-2").status_code == 403
    assert look(browser_for(db, "scout"))["formation"] == "4-3-3"


# --- The formation ----------------------------------------------------------


@pytest.mark.parametrize("formation", ["4-4-2", "3-5-2", "4-3-3"])
def test_the_formation_is_kept(db, scout, formation):
    assert change(scout, formation).status_code == 204

    squad = look(scout)
    assert squad["formation"] == formation
    assert [s["slot"] for s in squad["slots"]] == list(shadow_rules.FORMATIONS[formation])


@pytest.mark.parametrize("body", [
    {"formation": "5-4-1"}, {"formation": None}, {}, {"formation": "4-4-2", "user_id": 1},
])
def test_an_unknown_formation_is_a_422(db, scout, body):
    assert scout.put(FORMATION, json=body).status_code == 422
    assert look(scout)["formation"] == "4-3-3"


def test_players_keep_their_slot_or_its_equivalent_and_the_rest_stay_saved(db, scout):
    fill_every_slot(db, scout)

    change(scout, "4-4-2")

    placed, shortlist = pitch(scout)
    assert placed == {
        "GK": "was GK", "LB": "was LB", "LCB": "was LCB", "RCB": "was RCB", "RB": "was RB",
        "LCM": "was LCM", "RCM": "was RCM",
        "LM": "was LW", "RM": "was RW", "LST": "was ST",
    }
    assert shortlist == ["was CM"]
    assert len(rows(db)) == 11


def test_nothing_is_lost_going_through_every_formation(db, scout):
    fill_every_slot(db, scout)
    saved = {public_id for public_id, _ in rows(db)}

    for formation in ("3-5-2", "4-4-2", "4-3-3", "3-5-2", "4-3-3"):
        assert change(scout, formation).status_code == 204
        assert {public_id for public_id, _ in rows(db)} == saved
        assert all(slot is None or slot in shadow_rules.FORMATIONS[formation]
                   for _, slot in rows(db))


def test_choosing_the_same_formation_moves_no_one(db, scout):
    fill_every_slot(db, scout)
    before = rows(db)

    change(scout, "4-3-3")

    assert rows(db) == before


def test_a_hidden_player_moves_by_the_same_rule(db, scout):
    place(scout, "LW", make_talent(db, "Wide W."))
    place(scout, "CM", make_talent(db, "Middle M."))
    hide(db, "Wide W.")
    hide(db, "Middle M.")

    change(scout, "4-4-2")

    assert pitch(scout) == ({}, [])
    show(db, "Wide W.")
    show(db, "Middle M.")
    assert pitch(scout) == ({"LM": "Wide W."}, ["Middle M."])


def test_one_scouts_formation_is_not_anothers(db, scout):
    other = browser_for(db, "scout")
    public_id = make_talent(db, "Ziad H.")
    place(other, "LW", public_id)

    change(scout, "4-4-2")

    assert look(other)["formation"] == "4-3-3"
    assert pitch(other) == ({"LW": "Ziad H."}, [])


# --- Suggestions ------------------------------------------------------------


def test_the_two_best_for_the_slot(db, scout):
    talent(db, "Third C.", rating=70)
    talent(db, "First A.", position="LWB", rating=91)
    talent(db, "Second B.", rating=86)

    answer = suggest(scout)

    assert (answer["source"], answer["slot"], answer["fit_caption"]) == (
        "Self-reported", "LB", CAPTION)
    assert suggested(scout) == [("First A.", 91), ("Second B.", 86)]
    card = answer["items"][0]
    assert set(card) == {"public_id", "display_name", "position", "strong_foot", "age", "city",
                         "fit"}


def test_only_the_slots_main_positions(db, scout):
    talent(db, "Right R.", position="RB", rating=99)
    talent(db, "Second only S.", position="ST", rating=99, secondary_positions=["LB"])
    talent(db, "Left L.", rating=60)

    assert suggested(scout) == [("Left L.", 60)]


@pytest.mark.parametrize("unknown", ["pace", "passing", "physical"])
def test_all_three_skills_must_be_rated(db, scout, unknown):
    talent(db, "Part P.", **{unknown: None})

    assert suggested(scout) == []


def test_only_visible_talents(db, scout):
    talent(db, "Draft D.", status="draft")
    talent(db, "Disabled D.", disabled=True)
    talent(db, "Minor M.", born=f"{TODAY.year - 17}-01-01")
    talent(db, "Link off L.", public_link=False)

    assert suggested(scout) == [("Link off L.", 80)]


def test_someone_already_saved_is_not_suggested(db, scout):
    on_the_pitch = talent(db, "Placed P.")
    shortlisted = talent(db, "Listed L.")
    talent(db, "New N.")
    place(scout, "LB", on_the_pitch)
    save(scout, shortlisted)

    assert suggested(scout) == [("New N.", 80)]
    assert len(suggested(browser_for(db, "scout"))) == 2  # saved by this scout only

    scout.delete(player_url(shortlisted))
    assert {name for name, _ in suggested(scout)} == {"Listed L.", "New N."}


def test_goalkeepers_have_no_percentage(db, scout):
    make_talent(db, "Keeper K.", position="GK")

    assert suggested(scout, "GK") == [("Keeper K.", None)]


def test_no_suggestion_holds_a_contact_a_birth_date_or_an_account(db, scout):
    talent(db, "Shown P.", born="1993-11-27", email="secret.p@example.com")

    text = scout.get(SUGGESTIONS, params={"slot": "LB"}).text.lower()

    for secret in ("secret.p", "@", "1993", "private account name", "user_id", "profile_id",
                   "date_of_birth"):
        assert secret not in text, secret


@pytest.mark.parametrize("slot", ["LST", "CB", "lb", "nonsense", ""])
def test_a_slot_the_formation_does_not_have(db, scout, slot):
    response = scout.get(SUGGESTIONS, params={"slot": slot})

    assert response.status_code == 422
    assert code(response) == "unknown_slot"


def test_the_slot_must_be_named(db, scout):
    assert scout.get(SUGGESTIONS).status_code == 422


def test_the_slots_follow_the_formation(db, scout):
    change(scout, "3-5-2")

    assert scout.get(SUGGESTIONS, params={"slot": "LB"}).status_code == 422
    assert suggest(scout, "CB")["items"] == []


# --- Limits -----------------------------------------------------------------


def test_suggestions_count_as_reads(db, scout, clock):
    for _ in range(60):
        assert scout.get(SUGGESTIONS, params={"slot": "LB"}).status_code == 200
        assert scout.get(XI).status_code == 200

    assert_limited(scout.get(SUGGESTIONS, params={"slot": "LB"}), 60)
    assert_limited(scout.get(XI), 60)


def test_a_formation_change_counts_as_a_change(db, scout, clock):
    for _ in range(120):
        assert change(scout, "4-4-2").status_code == 204

    assert_limited(change(scout, "3-5-2"), 3600)
    assert_limited(scout.delete(player_url(str(uuid4()))), 3600)
    assert look(scout)["formation"] == "4-4-2"


# --- The players are told nothing -------------------------------------------


def test_suggesting_and_changing_formation_change_nothing_the_player_sees(db, scout, mailbox):
    ziad, public_id = signed_in_player(db, position="LW", **RATED)
    place(scout, "LW", public_id)
    seen = everything_they_can_see(ziad, public_id)
    stored = everything_else(db)

    for formation in ("4-4-2", "3-5-2", "4-3-3"):
        assert change(scout, formation).status_code == 204
        suggest(scout, "GK")
        assert everything_they_can_see(ziad, public_id) == seen

    assert everything_else(db) == stored
    assert mailbox.outbox == []
