"""Importer tests. All players, clubs and matches here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

from datetime import date, timedelta

import duckdb
import pytest

from importer import import_data

TEST_DATABASE = "metrikxi_test"
TODAY = date(2030, 6, 15)


def require_test_database(connection):
    """Refuse to go on unless we are connected to the test database."""
    name = connection.execute("SELECT current_database()").fetchone()[0]
    if name != TEST_DATABASE:
        raise RuntimeError(f"Refusing to run tests against database '{name}'.")


@pytest.fixture
def db():
    with import_data.connect(TEST_DATABASE) as connection:
        require_test_database(connection)  # before anything is dropped
        connection.execute(
            "DROP TABLE IF EXISTS import_runs, player_stats, appearances, games, "
            "players, clubs, competitions CASCADE"
        )
        import_data.apply_schema(connection)
        yield connection


# --- Fictional source file -------------------------------------------------


def add_player(source, player_id, name, born, position="Attack", height=181,
               club="10", last_name="Invented"):
    source.execute(
        "INSERT INTO players VALUES (?, ?, 'Test', ?, ?, 'Nowhereland', ?, ?, "
        "'right', ?, ?, '2025')",
        [player_id, name, last_name, born, position,
         "Missing" if position == "Missing" else "Centre", height, club],
    )


def add_appearance(source, player_id, game_id, goals=0, assists=0, minutes=90,
                   competition="XL1"):
    source.execute(
        "INSERT INTO appearances VALUES (?, ?, 10, ?, DATE '2025-01-01', ?, ?, ?, 0, 0)",
        [player_id, game_id, competition, goals, assists, minutes],
    )
    if not source.execute("SELECT 1 FROM games WHERE game_id = ?", [str(game_id)]).fetchone():
        source.execute(
            "INSERT INTO games VALUES (?, ?, '2024', DATE '2025-01-01', 10, 11, "
            "'Fictional FC', 'Imaginary United', 2, 1)",
            [str(game_id), competition],
        )


@pytest.fixture
def source_path(tmp_path):
    path = tmp_path / "fictional.duckdb"
    with duckdb.connect(str(path)) as source:
        source.execute("""
            CREATE TABLE competitions (competition_id VARCHAR, name VARCHAR,
                type VARCHAR, country_name VARCHAR);
            CREATE TABLE clubs (club_id VARCHAR, name VARCHAR,
                domestic_competition_id VARCHAR);
            CREATE TABLE players (player_id INTEGER, name VARCHAR, first_name VARCHAR,
                last_name VARCHAR, date_of_birth TIMESTAMP,
                country_of_citizenship VARCHAR, position VARCHAR, sub_position VARCHAR,
                foot VARCHAR, height_in_cm INTEGER, current_club_id VARCHAR,
                last_season VARCHAR);
            CREATE TABLE games (game_id VARCHAR, competition_id VARCHAR, season VARCHAR,
                date DATE, home_club_id INTEGER, away_club_id INTEGER,
                home_club_name VARCHAR, away_club_name VARCHAR,
                home_club_goals INTEGER, away_club_goals INTEGER);
            CREATE TABLE appearances (player_id INTEGER, game_id INTEGER,
                player_club_id INTEGER, competition_id VARCHAR, date DATE,
                goals INTEGER, assists INTEGER, minutes_played INTEGER,
                yellow_cards INTEGER, red_cards INTEGER);
            INSERT INTO competitions VALUES
                ('XL1', 'invented-league', 'domestic_league', 'Nowhereland'),
                ('XNAT', 'invented-nations-cup', 'national_team_competition', NULL);
            INSERT INTO clubs VALUES ('10', 'Fictional FC', 'XL1'),
                ('11', 'Imaginary United', 'XL1');
        """)
        adult = date(2000, 1, 1)
        turns_18_today = date(2012, 6, 15)
        add_player(source, 1, "Zéphyrin Fauxmont", adult)
        add_player(source, 2, "Minor Madeup", date(2015, 1, 1))
        add_player(source, 3, "Nodate Madeup", None)
        add_player(source, 4, "Blank Na", adult, position="Missing", height=18,
                   club="999", last_name="Na")
        add_player(source, 5, "Birthday Madeup", turns_18_today)
        add_player(source, 6, "Tomorrow Madeup", turns_18_today + timedelta(days=1))
        add_player(source, 7, "Unused Madeup", adult)

        # Player 1: 4 club matches, 3 goals, 2 assists.
        add_appearance(source, 1, 100, goals=1, assists=1)
        add_appearance(source, 1, 101)
        add_appearance(source, 1, 102, goals=2)
        add_appearance(source, 1, 103, assists=1, competition="XUNLISTED")
        # A national team match, which must not count.
        add_appearance(source, 1, 200, goals=5, competition="XNAT")
        add_appearance(source, 2, 100, goals=1)
        add_appearance(source, 3, 100)
        add_appearance(source, 4, 100, minutes=0)
        add_appearance(source, 5, 101)
        add_appearance(source, 6, 101)
        add_appearance(source, 999, 100)  # no such player
    return path


def run(source_path, db):
    return import_data.run_import(source_path, db, TODAY)


def rows(db, query):
    return db.execute(query).fetchall()


def snapshot(db):
    """Every row of every data table. xmin changes if a row is rewritten."""
    return {
        table: rows(db, f"SELECT xmin::text, * FROM {table} ORDER BY {', '.join(keys)}")
        for table, (keys, _) in import_data.TABLES.items()
    }


# --- Tests -----------------------------------------------------------------


@pytest.mark.parametrize("name", ["metrikxi", "postgres", "metrikxi_test_copy"])
def test_other_databases_are_refused(name):
    class FakeConnection:  # no real connection to another database is made
        def execute(self, query):
            return self

        def fetchone(self):
            return (name,)

    with pytest.raises(RuntimeError, match="Refusing"):
        require_test_database(FakeConnection())


def test_adult_cutoff_handles_leap_day():
    assert import_data.adult_cutoff(date(2028, 2, 29)) == date(2010, 2, 28)


def test_only_adults_with_a_birth_date_are_imported(source_path, db):
    run(source_path, db)

    assert rows(db, "SELECT player_id FROM players ORDER BY 1") == [(1,), (4,), (5,), (7,)]
    assert rows(db, "SELECT DISTINCT player_id FROM appearances ORDER BY 1") == [
        (1,), (4,), (5,)]


def test_national_team_matches_are_excluded(source_path, db):
    run(source_path, db)

    assert rows(db, "SELECT competition_id, name FROM competitions ORDER BY 1") == [
        ("XL1", "invented-league"), ("XUNLISTED", None)]
    assert rows(db, "SELECT game_id FROM games ORDER BY 1") == [
        (100,), (101,), (102,), (103,)]
    assert rows(db, "SELECT count(*) FROM appearances WHERE competition_id = 'XNAT'") == [(0,)]


def test_missing_and_impossible_values_become_unknown(source_path, db):
    run(source_path, db)

    assert rows(db, "SELECT position, sub_position, height_in_cm, current_club_id, "
                    "last_name FROM players WHERE player_id = 4") == [
        (None, None, None, None, "Na")]
    assert rows(db, "SELECT minutes_played FROM appearances WHERE player_id = 4") == [(None,)]


def test_statistics_are_per_club_appearance(source_path, db):
    run(source_path, db)

    assert rows(db, "SELECT appearances, goals, assists, goals_per_appearance, "
                    "assists_per_appearance FROM player_stats WHERE player_id = 1") == [
        (4, 3, 2, 0.75, 0.5)]
    # No matches means no statistics row, not zeros.
    assert rows(db, "SELECT 1 FROM player_stats WHERE player_id = 7") == []


def test_search_ignores_accents(source_path, db):
    run(source_path, db)

    found = db.execute(
        "SELECT name FROM players WHERE search_name LIKE '%%' || lower(unaccent(%s)) || '%%'",
        ["zephyrin"],
    ).fetchall()
    assert found == [("Zéphyrin Fauxmont",)]


def test_second_run_changes_nothing(source_path, db):
    first = run(source_path, db)
    before = snapshot(db)

    second = run(source_path, db)

    assert snapshot(db) == before
    assert second["counts"] == first["counts"]
    assert set(second["written"].values()) == {0}
    assert set(second["deleted"].values()) == {0}
    assert rows(db, "SELECT count(*) FROM import_runs") == [(2,)]


def test_source_changes_are_applied(source_path, db):
    run(source_path, db)
    with duckdb.connect(str(source_path)) as source:
        source.execute("UPDATE appearances SET goals = 3 WHERE player_id = 1 AND game_id = 101")
        source.execute("DELETE FROM appearances WHERE player_id = 1 AND game_id = 102")
        source.execute("DELETE FROM players WHERE player_id = 5")

    run(source_path, db)

    assert rows(db, "SELECT appearances, goals FROM player_stats WHERE player_id = 1") == [(3, 4)]
    assert rows(db, "SELECT 1 FROM players WHERE player_id = 5") == []
    assert rows(db, "SELECT 1 FROM appearances WHERE player_id = 5") == []
    assert rows(db, "SELECT game_id FROM games ORDER BY 1") == [(100,), (101,), (103,)]


def test_failed_import_changes_nothing(source_path, db):
    run(source_path, db)
    before = snapshot(db)
    with duckdb.connect(str(source_path)) as source:
        # The club rename is merged first; the negative goals then fail.
        source.execute("UPDATE clubs SET name = 'Renamed FC' WHERE club_id = '10'")
        source.execute("UPDATE appearances SET goals = -1 "
                       "WHERE player_id = 1 AND game_id = 100")

    with pytest.raises(import_data.psycopg.errors.CheckViolation):
        run(source_path, db)

    assert snapshot(db) == before
    assert rows(db, "SELECT count(*) FROM import_runs") == [(1,)]


def test_duplicate_source_rows_are_rejected(source_path, db):
    run(source_path, db)
    before = snapshot(db)
    with duckdb.connect(str(source_path)) as source:
        source.execute("INSERT INTO appearances SELECT * FROM appearances "
                       "WHERE player_id = 1 AND game_id = 100")

    with pytest.raises(import_data.psycopg.errors.UniqueViolation):
        run(source_path, db)

    assert snapshot(db) == before


def test_empty_source_does_not_wipe_data(source_path, db):
    run(source_path, db)
    with duckdb.connect(str(source_path)) as source:
        source.execute("DELETE FROM appearances")

    with pytest.raises(RuntimeError, match="Nothing to import"):
        run(source_path, db)

    assert rows(db, "SELECT count(*) FROM players") == [(4,)]


def test_two_imports_cannot_run_at_once(source_path, db):
    with import_data.connect(TEST_DATABASE) as other:
        require_test_database(other)
        with other.transaction():
            other.execute("SELECT pg_advisory_xact_lock(hashtext('metrikxi_import'))")
            with pytest.raises(RuntimeError, match="already running"):
                run(source_path, db)


def test_similarity_eligibility(source_path, db):
    with duckdb.connect(str(source_path)) as source:
        for player_id, position, matches in [
            (20, "Midfield", 100), (21, "Midfield", 99), (22, "Goalkeeper", 100)
        ]:
            add_player(source, player_id, f"Invented {player_id}", date(2000, 1, 1), position)
            for game_id in range(1000, 1000 + matches):
                add_appearance(source, player_id, game_id)

    run(source_path, db)

    assert rows(db, import_data.ELIGIBLE_SQL) == [("Midfield", 1)]
