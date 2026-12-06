"""Players API tests. Every player, club and number here is invented."""

from datetime import date, timedelta

import psycopg
import pytest
from conftest import TEST_DATABASE, require_test_database
from fastapi.testclient import TestClient

from app import database
from app.main import app
from app.repositories import players as repository
from importer.import_data import adult_cutoff

TODAY = date.today()
ADULT_TODAY = adult_cutoff(TODAY)  # born this day: turns 18 today


def born_years_ago(years):
    day = 28 if (TODAY.month, TODAY.day) == (2, 29) else TODAY.day
    return date(TODAY.year - years, TODAY.month, day)


def add_player(db, player_id, name, born=None, position="Attack", foot="right",
               season=2025, club=10, height=181):
    db.execute(
        "INSERT INTO players (player_id, name, search_name, date_of_birth, position, "
        "foot, height_in_cm, current_club_id, last_season) "
        "VALUES (%s, %s, lower(unaccent(%s)), %s, %s, %s, %s, %s, %s)",
        [player_id, name, name, born or born_years_ago(25), position, foot, height,
         club, season],
    )


def add_match(db, player_id, game_id, day, goals=0, assists=0, minutes=90, yellow=0):
    db.execute(
        "INSERT INTO games (game_id, competition_id, season, date) "
        "VALUES (%s, 'XL1', 2024, %s) ON CONFLICT DO NOTHING",
        [game_id, day],
    )
    db.execute(
        "INSERT INTO appearances VALUES (%s, %s, 10, 'XL1', %s, %s, %s, %s, %s, 0)",
        [player_id, game_id, day, goals, assists, minutes, yellow],
    )


@pytest.fixture
def players(db):
    db.execute("INSERT INTO competitions (competition_id) VALUES ('XL1')")
    db.execute("INSERT INTO clubs VALUES (10, 'Fictional FC', 'XL1')")

    add_player(db, 1, "Zéphyrin Du Fauxmont")
    add_player(db, 2, "Blank Madeup", position=None, foot=None, club=None, height=None)
    add_player(db, 3, "Retired Madeup", position="Defender", foot="left", season=2020)
    add_player(db, 4, "Minor Madeup", born=ADULT_TODAY + timedelta(days=1))
    add_player(db, 5, "Birthday Madeup", born=ADULT_TODAY, position="Midfield", foot="both")
    add_player(db, 6, "Per%cent Under_score Madeup", position="Goalkeeper")

    # Player 1: 4 matches, 3 goals, 2 assists, 1 yellow card, one unknown minutes.
    add_match(db, 1, 100, date(2024, 8, 10), goals=1, assists=1, yellow=1)
    add_match(db, 1, 101, date(2024, 9, 1))
    add_match(db, 1, 102, date(2025, 3, 1), goals=2)
    add_match(db, 1, 103, date(2025, 5, 2), assists=1, minutes=None)
    # Player 3: all minutes known.
    add_match(db, 3, 100, date(2024, 8, 10), minutes=90)
    add_match(db, 3, 101, date(2024, 9, 1), minutes=15)
    # The minor has statistics too; none of it may be shown.
    add_match(db, 4, 100, date(2024, 8, 10), goals=1)
    for player_id, appearances, goals, assists in [(1, 4, 3, 2), (3, 2, 0, 0), (4, 1, 1, 0)]:
        db.execute(
            "INSERT INTO player_stats (player_id, appearances, goals, assists) "
            "VALUES (%s, %s, %s, %s)",
            [player_id, appearances, goals, assists],
        )
    return db


@pytest.fixture
def client(players):
    def test_connection():
        with database.connect(
            TEST_DATABASE, options="-c default_transaction_read_only=on"
        ) as connection:
            require_test_database(connection)
            yield connection

    app.dependency_overrides[database.get_connection] = test_connection
    yield TestClient(app)
    app.dependency_overrides.clear()


def ids(client, **params):
    response = client.get("/players", params=params)
    assert response.status_code == 200, response.text
    return sorted(item["player_id"] for item in response.json()["items"])


# --- Search ----------------------------------------------------------------


def test_default_lists_active_adults(client):
    # 3 is inactive, 4 is under 18, 5 turns 18 today.
    assert ids(client) == [1, 2, 5, 6]


def test_inactive_players_are_labelled(client):
    items = client.get("/players", params={"active_only": "false"}).json()["items"]

    assert {i["player_id"]: i["active"] for i in items} == {
        1: True, 2: True, 3: False, 5: True, 6: True}


@pytest.mark.parametrize("name", [
    "zephyrin", "ZÉPHYRIN", "fauxmont zephyrin", "mont  du   zeph", "  phyr  ",
])
def test_name_search_matches_every_word_in_any_order(client, name):
    assert ids(client, name=name) == [1]


@pytest.mark.parametrize("name", ["zephyrin madeup", "fauxmont xyz"])
def test_name_search_needs_all_words(client, name):
    assert ids(client, name=name) == []


@pytest.mark.parametrize("name, expected", [
    ("r%c", [6]), ("r_s", [6]),
    ("%%", []), ("__", []), ("z%n", []), ("\\\\", []),
    ("' OR 1=1 --", []),
])
def test_special_characters_are_ordinary_text(client, name, expected):
    assert ids(client, name=name) == expected


def test_position_and_foot_filters(client):
    assert ids(client, position="Midfield") == [5]
    assert ids(client, foot="right") == [1, 6]
    assert ids(client, position="Defender") == []  # the only defender is inactive
    assert ids(client, position="Defender", foot="left", active_only="false") == [3]


def test_pagination(client):
    pages = [
        client.get("/players", params={"page_size": 3, "page": page}).json()
        for page in (1, 2, 3)
    ]

    # Sorted by name: Birthday, Blank, Per%cent, Zéphyrin.
    assert [[i["player_id"] for i in p["items"]] for p in pages] == [[5, 2, 6], [1], []]
    assert {p["total"] for p in pages} == {4}


def test_default_and_maximum_page_size(client, players):
    for player_id in range(1000, 1120):
        add_player(players, player_id, f"Filler {player_id}")

    assert len(client.get("/players").json()["items"]) == 20
    assert len(client.get("/players", params={"page_size": 100}).json()["items"]) == 100
    assert client.get("/players", params={"page_size": 101}).status_code == 422


def test_list_item_shape(client):
    response = client.get("/players", params={"name": "blank"}).json()

    assert response == {
        "source": "Pro database", "page": 1, "page_size": 20, "total": 1,
        "items": [{
            "player_id": 2, "name": "Blank Madeup", "age": 25,
            "country_of_citizenship": None, "position": None, "sub_position": None,
            "foot": None, "current_club": None, "last_known_club_name": None,
            "active": True, "last_season": 2025, "has_recent_match": False,
        }],
    }


# --- Profile ---------------------------------------------------------------


def test_profile_with_statistics(client):
    assert client.get("/players/1").json() == {
        "source": "Pro database",
        "player_id": 1, "name": "Zéphyrin Du Fauxmont", "age": 25,
        "country_of_citizenship": None, "position": "Attack", "sub_position": None,
        "foot": "right", "current_club": {"club_id": 10, "name": "Fictional FC"},
        "last_known_club_name": None, "active": True, "last_season": 2025,
        "has_recent_match": False,  # this fixture stores no last_match_date
        "first_name": None, "last_name": None, "height_in_cm": 181,
        "statistics": {
            "scope": "Club matches only",
            "appearances": 4, "goals": 3, "assists": 2,
            "goals_per_appearance": 0.75, "assists_per_appearance": 0.5,
            "minutes_played": None,  # one match is unknown
            "yellow_cards": 1, "red_cards": 0,
            "first_match_date": "2024-08-10", "last_match_date": "2025-05-02",
        },
    }


def test_known_totals_and_real_zeros(client):
    statistics = client.get("/players/3").json()["statistics"]

    assert statistics["minutes_played"] == 105
    assert statistics["goals"] == 0
    assert statistics["goals_per_appearance"] == 0.0


def test_no_matches_means_unknown_not_zero(client):
    statistics = client.get("/players/2").json()["statistics"]

    assert statistics.pop("scope") == "Club matches only"
    assert set(statistics.values()) == {None}


def test_age_on_the_eighteenth_birthday(client):
    assert client.get("/players/5").json()["age"] == 18


def test_birth_date_is_never_returned(client):
    for url in ("/players?active_only=false", "/players/1", "/players/batch?ids=1&ids=2"):
        body = client.get(url).text
        assert "date_of_birth" not in body
        assert born_years_ago(25).isoformat() not in body


# --- Batch -----------------------------------------------------------------


def batch(client, *player_ids):
    return client.get("/players/batch", params={"ids": list(player_ids)})


def batch_ids(client, *player_ids):
    response = batch(client, *player_ids)
    assert response.status_code == 200, response.text
    return [item["player_id"] for item in response.json()["items"]]


def test_batch_item_shape(client):
    assert batch(client, 2).json() == {
        "source": "Pro database",
        "items": [{
            "player_id": 2, "name": "Blank Madeup", "age": 25,
            "country_of_citizenship": None, "position": None, "sub_position": None,
            "foot": None, "current_club": None, "last_known_club_name": None,
            "active": True, "last_season": 2025, "has_recent_match": False,
            "last_name": None,
        }],
    }


def test_batch_sends_the_stored_last_name_and_never_guesses_one(client, players):
    players.execute("UPDATE players SET last_name = 'Du Fauxmont' WHERE player_id = 1")

    items = batch(client, 1, 5).json()["items"]

    # 5 is called "Birthday Madeup", but has no stored last name.
    assert {i["player_id"]: i["last_name"] for i in items} == {1: "Du Fauxmont", 5: None}


def test_search_items_have_no_last_name(client):
    for item in client.get("/players").json()["items"]:
        assert "last_name" not in item


def test_batch_is_sorted_by_name_whatever_the_order_asked(client):
    assert batch_ids(client, 1, 5, 2) == [5, 2, 1]


def test_batch_includes_players_not_listed_for_2025(client):
    response = batch(client, 3)

    assert [(i["player_id"], i["active"], i["last_season"])
            for i in response.json()["items"]] == [(3, False, 2020)]


def test_batch_returns_a_repeated_id_once(client):
    assert batch_ids(client, 1, 1, 1) == [1]


def test_batch_leaves_out_minors_and_unknown_ids_alike(client):
    # 4 is under 18; 999999 is nobody. 5 turns 18 today.
    assert batch_ids(client, 1, 4, 5, 999999) == [5, 1]
    assert batch(client, 4).json() == batch(client, 999999).json() == {
        "source": "Pro database", "items": []}
    assert "Minor" not in batch(client, 1, 4).text


def test_batch_accepts_the_most_ids(client, players):
    player_ids = list(range(3000, 3050))
    for player_id in player_ids:
        add_player(players, player_id, f"Filler {player_id}")

    assert batch_ids(client, *player_ids) == player_ids


@pytest.mark.parametrize("query", [
    "",
    "?ids=",
    "?ids=abc",
    "?ids=1,2",
    "?ids=0",
    "?ids=-1",
    "?ids=2147483648",
    "?ids=1&ids=abc",
    "?ids=1&limit=5",
    "?id=1",
    "?" + "&".join(["ids=1"] * 51),
])
def test_batch_bad_input(client, query):
    assert client.get("/players/batch" + query).status_code == 422


# --- Errors ----------------------------------------------------------------


@pytest.mark.parametrize("player_id", [4, 999999])  # under 18, and no such player
def test_not_found(client, player_id):
    response = client.get(f"/players/{player_id}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Player not found"}


@pytest.mark.parametrize("url", [
    "/players?name=a",
    "/players?name=",
    "/players?name=%20%20a%20%20",
    "/players?name=ab%00",
    "/players?name=" + "a" * 101,
    "/players?position=Striker",
    "/players?foot=head",
    "/players?active_only=maybe",
    "/players?page=0",
    "/players?page=10001",
    "/players?page_size=0",
    "/players?page_size=101",
    "/players?postion=Attack",
    "/players/abc",
    "/players/0",
    "/players/2147483648",
])
def test_bad_input(client, url):
    assert client.get(url).status_code == 422


@pytest.mark.parametrize("url", ["/players", "/players/1", "/players/batch?ids=1"])
def test_database_down(monkeypatch, url):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    monkeypatch.setattr(database, "PORT", 1)  # nothing listens here

    response = TestClient(app).get(url)

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


def test_missing_password(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    monkeypatch.setattr(database, "BACKEND", tmp_path)  # no .env here
    monkeypatch.delenv("POSTGRES_PASSWORD", raising=False)

    assert TestClient(app).get("/players").status_code == 503


def test_api_connection_is_read_only(monkeypatch, db):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    request_connection = database.get_connection()
    connection = next(request_connection)
    require_test_database(connection)

    with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
        connection.execute("INSERT INTO competitions (competition_id) VALUES ('NOPE')")
    request_connection.close()


# --- Similar Players -------------------------------------------------------


def add_stats(db, player_id, appearances, goals, assists):
    db.execute(
        "INSERT INTO player_stats (player_id, appearances, goals, assists) "
        "VALUES (%s, %s, %s, %s)",
        [player_id, appearances, goals, assists],
    )


@pytest.fixture
def similar(client, players):
    # (id, position, appearances, goals, assists, extra player details)
    for player_id, position, appearances, goals, assists, details in [
        (20, "Attack", 100, 50, 20, {}),                # the target: 0.50, 0.20
        (21, "Attack", 200, 100, 40, {}),               # same rates
        (22, "Attack", 100, 20, 20, {"season": 2020}),  # inactive, distance 0.30
        (23, "Attack", 100, 10, 20, {}),                # distance 0.40
        (24, "Attack", 99, 50, 20, {}),                 # too few appearances
        (25, "Midfield", 100, 50, 20, {}),              # other position
        (26, "Attack", 100, 50, 20,                     # under 18
         {"born": ADULT_TODAY + timedelta(days=1)}),
        (27, "Goalkeeper", 100, 0, 0, {}),
        (28, None, 100, 50, 20, {}),                    # unknown position
    ]:
        add_player(players, player_id, f"Similar Madeup {player_id}",
                   position=position, **details)
        add_stats(players, player_id, appearances, goals, assists)
    return client


def test_similar_players(similar):
    response = similar.get("/players/20/similar")
    body = response.json()

    assert response.status_code == 200, response.text
    assert (body["source"], body["scope"]) == ("Pro database", "Club matches only")
    assert body["model"] == (
        "Compares goals and assists per appearance between players in the same position.")
    assert "Euclidean" not in body["model"] and "1 /" not in body["model"]
    assert any("not a percentage match" in line for line in body["limitations"])
    assert len(body["limitations"]) == 7
    assert body["player"]["player_id"] == 20
    assert body["player"]["goals_per_appearance"] == 0.5
    # No self, other position, under-18, goalkeeper or player under 100.
    assert [(i["rank"], i["player_id"], i["active"]) for i in body["items"]] == [
        (1, 21, True), (2, 22, False), (3, 23, True)]
    assert [i["distance"] for i in body["items"]] == pytest.approx([0, 0.3, 0.4])
    assert [i["similarity"] for i in body["items"]] == pytest.approx([1, 1 / 1.3, 1 / 1.4])
    assert body["items"][0]["assists_per_appearance"] == 0.2
    assert body["items"][0]["appearances"] == 200
    assert "date_of_birth" not in response.text


def test_similar_active_only_and_limit(similar):
    def found(**params):
        body = similar.get("/players/20/similar", params=params).json()
        return [i["player_id"] for i in body["items"]]

    assert found(active_only="true") == [21, 23]
    assert found(limit=1) == [21]


def test_similar_for_an_inactive_player(similar):
    body = similar.get("/players/22/similar", params={"active_only": "true"}).json()

    assert body["player"]["active"] is False
    assert [i["player_id"] for i in body["items"]] == [23, 21, 20]


def test_similar_default_and_maximum_limit(similar, players):
    for player_id in range(2000, 2060):
        add_player(players, player_id, f"Filler {player_id}")
        add_stats(players, player_id, 100, 50, 20)

    def count(query):
        return len(similar.get("/players/20/similar" + query).json()["items"])

    assert count("") == 10
    assert count("?limit=50") == 50


def test_similar_with_nobody_to_compare(similar):
    response = similar.get("/players/25/similar")  # the only eligible midfielder

    assert response.status_code == 200
    assert response.json()["items"] == []


@pytest.mark.parametrize("player_id, status, detail", [
    (999999, 404, "Player not found"),
    (26, 404, "Player not found"),  # under 18
    (27, 422, "Similar Players does not cover goalkeepers"),
    (28, 422, "Similar Players needs a known position"),
    (24, 422, "Similar Players needs at least 100 recorded club appearances; this player has 99"),
    (5, 422, "Similar Players needs at least 100 recorded club appearances; this player has 0"),
])
def test_similar_refusals(similar, player_id, status, detail):
    response = similar.get(f"/players/{player_id}/similar")

    assert response.status_code == status
    assert response.json() == {"detail": detail}


@pytest.mark.parametrize("url", [
    "/players/1/similar?limit=0",
    "/players/1/similar?limit=51",
    "/players/1/similar?limit=abc",
    "/players/1/similar?active_only=maybe",
    "/players/1/similar?limt=5",
    "/players/0/similar",
])
def test_similar_bad_input(client, url):
    assert client.get(url).status_code == 422


# --- Gaps in the data ------------------------------------------------------


def summaries(client, player_id):
    """The player as search, profile and similar players each send them."""
    search = client.get("/players", params={"active_only": "false", "page_size": 100})
    listed = {i["player_id"]: i for i in search.json()["items"]}
    similar = client.get("/players/20/similar", params={"limit": 50}).json()
    compared = {i["player_id"]: i for i in similar["items"]}
    compared[similar["player"]["player_id"]] = similar["player"]
    return [listed[player_id], client.get(f"/players/{player_id}").json(),
            compared[player_id]]


NEW_FIELDS = ("last_known_club_name", "last_season", "has_recent_match")


def new_fields(item):
    return tuple(item[field] for field in NEW_FIELDS)


def set_last_match(db, player_id, day):
    db.execute("UPDATE player_stats SET last_match_date = %s WHERE player_id = %s",
               [day, player_id])


def test_the_recent_rule_starts_on_1_january_2024():
    assert repository.RECENT_SINCE == date(2024, 1, 1)


@pytest.mark.parametrize("last_match, recent", [
    (date(2023, 12, 31), False),
    (date(2024, 1, 1), True),
    (date(2026, 5, 24), True),
    (None, False),  # not filled in
])
def test_has_recent_match(similar, players, last_match, recent):
    set_last_match(players, 21, last_match)

    for item in summaries(similar, 21):
        assert item["has_recent_match"] is recent


def test_the_target_of_similar_players_has_the_new_fields(similar, players):
    set_last_match(players, 20, date(2025, 1, 1))

    for item in summaries(similar, 20):
        assert new_fields(item) == (None, 2025, True)


def test_no_appearances_means_no_recent_match(client):
    # Player 2 has no statistics row at all.
    listed = client.get("/players", params={"name": "blank"}).json()["items"][0]
    for item in (listed, client.get("/players/2").json()):
        assert item["has_recent_match"] is False


def test_last_known_club_name(similar, players):
    players.execute("UPDATE players SET current_club_id = NULL, "
                    "last_known_club_name = 'Pretend Athletic' WHERE player_id IN (20, 22)")

    for player_id, season in [(20, 2025), (22, 2020)]:
        for item in summaries(similar, player_id):
            assert item["current_club"] is None  # still not a listed club
            assert item["last_known_club_name"] == "Pretend Athletic"
            assert item["last_season"] == season


def test_a_listed_club_hides_the_last_known_name(similar, players):
    # The importer never stores both; the API does not rely on that.
    players.execute("UPDATE players SET last_known_club_name = 'Pretend Athletic' "
                    "WHERE player_id = 21")

    for item in summaries(similar, 21):
        assert item["current_club"] == {"club_id": 10, "name": "Fictional FC"}
        assert item["last_known_club_name"] is None


def test_under_18s_stay_hidden(similar, players):
    # 4 and 26 are under 18, even with a recent match and a club name.
    players.execute("UPDATE players SET current_club_id = NULL, "
                    "last_known_club_name = 'Pretend Athletic' WHERE player_id IN (4, 26)")
    for player_id in (4, 26):
        set_last_match(players, player_id, date(2025, 1, 1))

    searched = similar.get("/players", params={"active_only": "false", "page_size": 100})
    compared = similar.get("/players/20/similar", params={"limit": 50})

    for response in (searched, compared):
        assert {4, 26}.isdisjoint(i["player_id"] for i in response.json()["items"])
        assert "Pretend Athletic" not in response.text
    for url in ("/players/4", "/players/26", "/players/4/similar", "/players/26/similar"):
        assert similar.get(url).status_code == 404
