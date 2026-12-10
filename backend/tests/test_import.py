"""Importer tests. All players, clubs and matches here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

from datetime import date, timedelta

import duckdb
import pytest
from conftest import TEST_DATABASE, require_test_database

from app.database import connect
from importer import import_data

TODAY = date(2030, 6, 15)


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
                   competition="XL1", on=date(2025, 1, 1)):
    source.execute(
        "INSERT INTO appearances VALUES (?, ?, 10, ?, ?, ?, ?, ?, 0, 0)",
        [player_id, game_id, competition, on, goals, assists, minutes],
    )
    if not source.execute("SELECT 1 FROM games WHERE game_id = ?", [str(game_id)]).fetchone():
        source.execute(
            "INSERT INTO games VALUES (?, ?, '2024', ?, 10, 11, "
            "'Fictional FC', 'Imaginary United', 2, 1)",
            [str(game_id), competition, on],
        )


def add_game_name(source, game_id, club_id, name):
    """A game nobody here played in; it only tells us what a club is called."""
    source.execute(
        "INSERT INTO games VALUES (?, 'XL1', '2024', DATE '2025-06-01', ?, 11, "
        "?, 'Imaginary United', 0, 0)",
        [str(game_id), club_id, name],
    )


def add_transfer(source, player_id, on, from_club=(10, "Fictional FC"),
                 to_club=(11, "Imaginary United")):
    source.execute(
        "INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?)",
        [player_id, on, from_club[0], to_club[0], from_club[1], to_club[1]],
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
            CREATE TABLE transfers (player_id INTEGER, transfer_date DATE,
                from_club_id INTEGER, to_club_id INTEGER, from_club_name VARCHAR,
                to_club_name VARCHAR);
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


def test_an_import_keeps_the_accounts(source_path, migrated):
    migrated.execute(
        "INSERT INTO accounts.users (email, password_hash, role, display_name, date_of_birth) "
        "VALUES ('ana@example.com', 'not-a-real-hash', 'player', 'Ana Invented', DATE '1990-01-01')"
    )
    before = rows(migrated, "SELECT xmin::text, * FROM accounts.users")

    run(source_path, migrated)
    run(source_path, migrated)  # a re-import, as well as a first import

    assert rows(migrated, "SELECT xmin::text, * FROM accounts.users") == before
    assert rows(migrated, "SELECT version FROM schema_migrations ORDER BY version") == [
        ("001_accounts.sql",), ("002_talents.sql",), ("003_signal_status.sql",),
        ("004_scout_verification.sql",), ("005_reports.sql",),
    ]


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
    with connect(TEST_DATABASE) as other:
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


# --- Last known club names -------------------------------------------------

# Invented clubs that are missing from the source's clubs table. Other players'
# transfers (player_id 900) only tell us what a club is called.
ADULT = date(2000, 1, 1)


def last_known(db, player_id):
    return rows(db, "SELECT current_club_id, last_known_club_name FROM players "
                    f"WHERE player_id = {int(player_id)}")[0]


def import_with(source_path, db, build):
    """Add player 30 at the unlisted club 500, let build() add evidence, import."""
    with duckdb.connect(str(source_path)) as source:
        add_player(source, 30, "Clubless Madeup", ADULT, club="500")
        build(source)
    run(source_path, db)
    return last_known(db, 30)


def named_in_games_and_transfers(source):
    add_game_name(source, 500, 500, "Pretend Athletic")
    add_transfer(source, 900, date(2020, 1, 1), from_club=(500, "Pretend"))


def named_in_transfers_as_origin(source):
    add_transfer(source, 900, date(2020, 1, 1), from_club=(500, "Pretend Athletic"))


def named_in_transfers_as_destination(source):
    add_transfer(source, 900, date(2020, 1, 1), to_club=(500, "Pretend Athletic"))


@pytest.mark.parametrize("build", [
    named_in_games_and_transfers,  # games wins over the short spelling
    named_in_transfers_as_origin,
    named_in_transfers_as_destination,
])
def test_a_missing_club_gets_a_last_known_name(source_path, db, build):
    # current_club_id stays NULL: this is not a verified club.
    assert import_with(source_path, db, build) == (None, "Pretend Athletic")
    assert rows(db, "SELECT 1 FROM clubs WHERE club_id = 500") == []


def two_spellings_in_games(source):
    add_game_name(source, 500, 500, "Pretend Athletic")
    add_game_name(source, 501, 500, "Pretend City")
    add_transfer(source, 900, date(2020, 1, 1), from_club=(500, "Pretend Athletic"))


def two_spellings_in_transfers(source):
    add_transfer(source, 900, date(2020, 1, 1), from_club=(500, "Pretend Athletic"))
    add_transfer(source, 901, date(2020, 1, 1), from_club=(500, "Pretend"))


def no_name_anywhere(source):
    add_game_name(source, 500, 500, "  ")


@pytest.mark.parametrize("build", [
    two_spellings_in_games, two_spellings_in_transfers, no_name_anywhere,
])
def test_a_doubtful_name_stays_unknown(source_path, db, build):
    assert import_with(source_path, db, build) == (None, None)


@pytest.mark.parametrize("word", ["Without Club", "Retired", "Unknown", "Ban",
                                  "Career break", "---"])
def test_a_status_is_not_a_club(source_path, db, word):
    def build(source):
        add_transfer(source, 900, date(2020, 1, 1), from_club=(500, word))

    assert import_with(source_path, db, build) == (None, None)


# The games in the fictional file end on 1 June 2025.
AT_500 = (500, "Pretend Athletic")
ELSEWHERE = (11, "Imaginary United")


@pytest.mark.parametrize("transfers, name", [
    # (date, destination)
    ([(date(2024, 1, 1), AT_500)], "Pretend Athletic"),
    ([(date(2023, 1, 1), ELSEWHERE), (date(2024, 1, 1), AT_500)], "Pretend Athletic"),
    ([(date(2023, 1, 1), AT_500), (date(2024, 1, 1), ELSEWHERE)], None),
    ([(date(2024, 1, 1), AT_500), (date(2024, 1, 1), ELSEWHERE)], None),  # same day
    ([(date(2024, 1, 1), (None, None))], None),  # to no recorded club
    # A future-dated entry does not count.
    ([(date(2024, 1, 1), AT_500), (date(2030, 1, 1), ELSEWHERE)], "Pretend Athletic"),
])
def test_the_latest_transfer_must_agree(source_path, db, transfers, name):
    def build(source):
        add_game_name(source, 500, *AT_500)
        for on, destination in transfers:
            add_transfer(source, 30, on, to_club=destination)

    assert import_with(source_path, db, build) == (None, name)


def test_a_listed_club_needs_no_last_known_name(source_path, db):
    run(source_path, db)

    assert last_known(db, 1) == (10, None)


def test_the_name_is_dropped_once_the_club_is_listed(source_path, db):
    assert import_with(source_path, db, named_in_games_and_transfers)[1] == "Pretend Athletic"
    with duckdb.connect(str(source_path)) as source:
        source.execute("INSERT INTO clubs VALUES ('500', 'Pretend Athletic', 'XL1')")

    run(source_path, db)

    assert last_known(db, 30) == (500, None)


def test_last_match_date_is_the_latest_club_match(source_path, db):
    with duckdb.connect(str(source_path)) as source:
        add_appearance(source, 1, 110, on=date(2025, 3, 9))
        add_appearance(source, 1, 111, on=date(2023, 8, 1))
        add_appearance(source, 1, 210, competition="XNAT", on=date(2025, 5, 20))

    run(source_path, db)

    assert rows(db, "SELECT last_match_date FROM player_stats WHERE player_id = 1") == [
        (date(2025, 3, 9),)]


def test_an_older_database_gets_the_new_columns(source_path, db):
    run(source_path, db)
    # As the tables were before these columns existed.
    db.execute("ALTER TABLE players DROP COLUMN last_known_club_name")
    db.execute("ALTER TABLE player_stats DROP COLUMN last_match_date")

    result = run(source_path, db)

    assert result["written"]["player_stats"] == 3  # each gained its date
    assert result["written"]["appearances"] == 0
    assert set(result["deleted"].values()) == {0}
    assert rows(db, "SELECT count(*) FROM player_stats WHERE last_match_date IS NULL") == [(0,)]


@pytest.mark.parametrize("arguments, expected", [
    ([], "metrikxi"),
    (["--database", "metrikxi_rehearsal"], "metrikxi_rehearsal"),
])
def test_the_database_can_be_chosen(source_path, monkeypatch, arguments, expected):
    asked = []

    def refuse(name):  # no connection is made
        asked.append(name)
        raise import_data.DatabaseNotConfigured("stop here")

    monkeypatch.setattr(import_data, "connect", refuse)
    monkeypatch.setattr("sys.argv", ["import_data", "--source", str(source_path), *arguments])

    with pytest.raises(SystemExit, match="stop here"):
        import_data.main()

    assert asked == [expected]
