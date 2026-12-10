"""GET /talents/{id}/twins: who may ask, who can appear, and what is sent.

Every person here is invented. "Today" is auth_helpers.TODAY, 15 June 2030.
"""

import pytest
from talent_helpers import browser_for, make_talent

TOO_YOUNG = "2012-06-16"  # 18 tomorrow
NOT_FOUND = b'{"detail":"Profile not found."}'
UNKNOWN_ID = "00000000-0000-4000-8000-000000000000"
CLIP = "https://youtu.be/abc123"

ITEM_KEYS = {
    "public_id", "display_name", "position", "strong_foot", "age", "city", "similarity",
    "skills_compared", "shared_skills", "same_foot",
}
SKILLS = {"pace": 70, "dribbling": 70, "passing": 70, "finishing": 70, "physical": 70}


@pytest.fixture
def scout(client, db):
    return browser_for(db, "scout")


def make(db, name, **fields):
    """A published left winger with every skill at 70, unless told otherwise."""
    return make_talent(db, name, **{"position": "LW", **SKILLS, **fields})


def address(public_id):
    return f"/talents/{public_id}/twins"


def twins(browser, public_id, **params):
    response = browser.get(address(public_id), params=params)
    assert response.status_code == 200, response.text
    return response.json()


def names(browser, public_id, **params):
    return [item["display_name"] for item in twins(browser, public_id, **params)["items"]]


def test_the_answer_is_exactly_this(scout, db):
    amine = make(db, "Amine T.", strong_foot="left", pace=86, dribbling=88, passing=74,
                 physical=64)
    other = make(db, "Yassine K.", born="2011-01-05", strong_foot="left", city="Sfax",
                 bio="Private words.", current_club="AS Sfax U21", pace=82, dribbling=90,
                 passing=70, finishing=None, physical=60)

    body = twins(scout, amine)

    assert body == {"source": "Self-reported", "state": "ok", "total": 1, "items": [{
        "public_id": other, "display_name": "Yassine K.", "position": "LW",
        "strong_foot": "left", "age": 19, "city": "Sfax", "similarity": 93,
        "skills_compared": 4, "shared_skills": ["dribbling", "pace"], "same_foot": True,
    }]}
    assert set(body["items"][0]) == ITEM_KEYS


def test_the_headers_keep_it_private(scout, db):
    response = scout.get(address(make(db, "Amine T.")))

    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex"


# --- Who may ask -------------------------------------------------------------


def test_only_discoverers(client, db, scout):
    public_id = make(db, "Amine T.")

    assert scout.get(address(public_id)).status_code == 200
    assert browser_for(db, "admin").get(address(public_id)).status_code == 200
    assert client.get(address(public_id)).status_code == 401
    for refused in (browser_for(db, "player"), browser_for(db, "scout", verified=False),
                    browser_for(db, "scout", checked=False)):
        assert refused.get(address(public_id)).status_code == 403


def test_a_refusal_is_the_same_whether_or_not_the_profile_exists(client, db):
    public_id = make(db, "Amine T.")
    player = browser_for(db, "player")

    for browser in (client, player):
        real, missing = browser.get(address(public_id)), browser.get(address(UNKNOWN_ID))
        assert (real.status_code, real.content) == (missing.status_code, missing.content)


def test_a_player_the_caller_cannot_open_gives_the_one_404(scout, db):
    hidden = [
        make(db, "Draft", status="draft"),
        make(db, "Minor", born=TOO_YOUNG),
        make(db, "Disabled", disabled=True),
        UNKNOWN_ID,
        "not-an-id",
    ]

    for public_id in hidden:
        response = scout.get(address(public_id))
        assert (response.status_code, response.content) == (404, NOT_FOUND), public_id


# --- Who can appear -----------------------------------------------------------


def test_nobody_hidden_is_ever_a_twin_or_counted(scout, db):
    amine = make(db, "Amine T.")
    make(db, "Shown")
    make(db, "Link off", public_link=False)  # a discoverer may open this one
    make(db, "Draft", status="draft")
    make(db, "Minor", born=TOO_YOUNG)
    make(db, "Disabled", disabled=True)

    body = twins(scout, amine)

    assert sorted(item["display_name"] for item in body["items"]) == ["Link off", "Shown"]
    assert body["total"] == 2


def test_a_twin_shares_the_position_group_by_main_or_other_position(scout, db):
    amine = make(db, "Amine T.")
    make(db, "Striker", position="ST")
    make(db, "WingBackWhoAlsoWings", position="LWB", secondary_positions=["LW"])
    make(db, "WingBack", position="LWB")
    make(db, "Midfielder", position="CM")
    make(db, "KeeperWhoAlsoWings", position="GK", secondary_positions=["LW"])

    assert sorted(names(scout, amine)) == ["Striker", "WingBackWhoAlsoWings"]


def test_only_the_main_position_of_the_chosen_player_counts(scout, db):
    amine = make(db, "Amine T.", position="CM", secondary_positions=["LW"])
    make(db, "Winger")
    make(db, "Midfielder", position="CDM")

    assert names(scout, amine) == ["Midfielder"]


def test_a_goalkeeper_has_no_twins(scout, db):
    keeper = make(db, "Keeper", position="GK")
    make(db, "Other keeper", position="GK")

    assert twins(scout, keeper) == {
        "source": "Self-reported", "state": "goalkeeper", "total": 0, "items": [],
    }


def test_a_player_with_too_few_skills_has_no_twins_yet(scout, db):
    amine = make(db, "Amine T.", passing=None, finishing=None, physical=None)
    make(db, "Other")

    assert twins(scout, amine) == {
        "source": "Self-reported", "state": "not_enough_skills", "total": 0, "items": [],
    }


def test_no_one_close_enough_is_an_empty_list(scout, db):
    amine = make(db, "Amine T.")
    make(db, "Far", pace=99, dribbling=99, passing=99, finishing=99, physical=99)

    assert twins(scout, amine) == {
        "source": "Self-reported", "state": "ok", "total": 0, "items": [],
    }


def test_the_closest_12_are_sent_and_all_are_counted(scout, db):
    amine = make(db, "Amine T.")
    for number in range(14):
        make(db, f"P{number:02}", pace=70 + number)  # further away each time

    body = twins(scout, amine)

    assert body["total"] == 14
    assert [item["display_name"] for item in body["items"]] == [f"P{n:02}" for n in range(12)]


def test_equal_twins_come_newest_first(scout, db):
    amine = make(db, "Amine T.")
    make(db, "Older", published="2030-01-01T10:00:00+00:00")
    make(db, "Newer", published="2030-02-01T10:00:00+00:00")

    assert names(scout, amine) == ["Newer", "Older"]


# --- The three chips ----------------------------------------------------------


def test_same_age_means_two_years_either_way_to_the_day(scout, db):
    amine = make(db, "Amine T.", born="2008-01-01")  # 22
    make(db, "Turned20Today", born="2010-06-15")
    make(db, "Still19", born="2010-06-16")
    make(db, "Still24", born="2005-06-16")
    make(db, "Turned25Today", born="2005-06-15")

    assert sorted(names(scout, amine, age_near=True)) == ["Still24", "Turned20Today"]
    assert len(names(scout, amine)) == 4


def test_same_age_never_reaches_under_18(scout, db):
    amine = make(db, "Amine T.", born="2012-01-01")  # 18
    make(db, "Minor", born=TOO_YOUNG)
    make(db, "Adult", born="2012-06-15")

    assert names(scout, amine, age_near=True) == ["Adult"]


def test_same_region_is_the_region_of_the_chosen_players_country(scout, db):
    amine = make(db, "Amine T.", country="TN")
    make(db, "Home", country="TN")
    make(db, "Neighbour", country="MA", city="Rabat")
    make(db, "Far", country="FR", city="Lyon")

    assert sorted(names(scout, amine, same_region=True)) == ["Home", "Neighbour"]
    assert len(names(scout, amine)) == 3


def test_has_clip(scout, db):
    amine = make(db, "Amine T.")
    make(db, "With", clips=[CLIP])
    make(db, "Without")

    body = twins(scout, amine, has_clip=True)

    assert (body["total"], body["items"][0]["display_name"]) == (1, "With")
    assert len(names(scout, amine, has_clip=False)) == 2  # off means no filter


@pytest.mark.parametrize("query", ["page=2", "age=2", "has_clip=maybe"])
def test_an_unknown_or_bad_filter_is_refused(scout, db, query):
    public_id = make(db, "Amine T.")

    assert scout.get(f"{address(public_id)}?{query}").status_code == 422


# --- Limits and methods -------------------------------------------------------


def test_reads_share_the_120_a_minute(db, scout, clock):
    public_id = make(db, "Amine T.")
    for _ in range(60):
        assert scout.get(address(public_id)).status_code == 200
        assert scout.get(f"/talents/{public_id}").status_code == 200

    response = scout.get(address(public_id))

    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_it_can_only_be_read(scout, db):
    public_id = make(db, "Amine T.")

    assert scout.post(address(public_id), json={}).status_code == 405
