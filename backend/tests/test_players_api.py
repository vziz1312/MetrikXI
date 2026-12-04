"""Players API tests. Every player, club and number here is invented."""

from datetime import date, timedelta

import psycopg
import pytest
from conftest import TEST_DATABASE, require_test_database
from fastapi.testclient import TestClient

from app import database
from app.main import app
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
            "foot": None, "current_club": None, "active": True,
        }],
    }


# --- Profile ---------------------------------------------------------------


def test_profile_with_statistics(client):
    assert client.get("/players/1").json() == {
        "source": "Pro database",
        "player_id": 1, "name": "Zéphyrin Du Fauxmont", "age": 25,
        "country_of_citizenship": None, "position": "Attack", "sub_position": None,
        "foot": "right", "current_club": {"club_id": 10, "name": "Fictional FC"},
        "active": True, "first_name": None, "last_name": None,
        "height_in_cm": 181, "last_season": 2025,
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
    for url in ("/players?active_only=false", "/players/1"):
        body = client.get(url).text
        assert "date_of_birth" not in body
        assert born_years_ago(25).isoformat() not in body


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


@pytest.mark.parametrize("url", ["/players", "/players/1"])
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
    assert "1 / (1 + Euclidean distance)" in body["model"]
    assert any("not a probability" in line for line in body["limitations"])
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
    (24, 422, "Similar Players needs at least 100 club appearances; this player has 99"),
    (5, 422, "Similar Players needs at least 100 club appearances; this player has 0"),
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
