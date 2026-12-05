"""Import the Pro database from the Transfermarkt DuckDB file into PostgreSQL.

Run from backend/:  python -m importer.import_data
To rehearse on a copy:  python -m importer.import_data --database NAME
"""

import argparse
import hashlib
import time
from datetime import date
from pathlib import Path

import duckdb
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

from app.database import BACKEND, DatabaseNotConfigured, connect

# --- 1. Settings -----------------------------------------------------------

DEFAULT_SOURCE = BACKEND.parent / "data" / "transfermarkt-datasets.duckdb"
SCHEMA = BACKEND / "db" / "schema.sql"

# Parents before children, so that links between tables are always valid.
# Each entry: table -> (key columns, columns we write)
TABLES = {
    "competitions": (["competition_id"], ["competition_id", "name", "type", "country_name"]),
    "clubs": (["club_id"], ["club_id", "name", "domestic_competition_id"]),
    "players": (
        ["player_id"],
        ["player_id", "name", "first_name", "last_name", "search_name", "date_of_birth",
         "country_of_citizenship", "position", "sub_position", "foot", "height_in_cm",
         "current_club_id", "last_season", "last_known_club_name"],
    ),
    "games": (
        ["game_id"],
        ["game_id", "competition_id", "season", "date", "home_club_id", "away_club_id",
         "home_club_name", "away_club_name", "home_club_goals", "away_club_goals"],
    ),
    "appearances": (
        ["player_id", "game_id"],
        ["player_id", "game_id", "club_id", "competition_id", "date", "goals", "assists",
         "minutes_played", "yellow_cards", "red_cards"],
    ),
    "player_stats": (
        ["player_id"],
        ["player_id", "appearances", "goals", "assists", "last_match_date"],
    ),
}

ELIGIBLE_SQL = """
    SELECT p.position, count(*)
    FROM players p JOIN player_stats s USING (player_id)
    WHERE s.appearances >= 100 AND p.position IN ('Defender', 'Midfield', 'Attack')
    GROUP BY p.position ORDER BY p.position
"""

# --- 2. Reading and cleaning the source ------------------------------------


def text(column):
    """Trim a text column; an empty string becomes NULL (Unknown)."""
    return f"nullif(trim({column}), '')"


# Words the source stores where a club name would be.
NOT_CLUBS = ("without club", "retired", "unknown", "ban", "career break", "---")

# A name for each player whose club ID is missing from the clubs table.
# Anything doubtful gives no row, so the club stays Unknown.
LAST_KNOWN_CLUBS = f"""
    CREATE TEMP VIEW last_known_clubs AS
    WITH names AS (
        SELECT 'games' AS source, CAST(home_club_id AS INTEGER) AS club_id,
            {text('home_club_name')} AS name FROM games
        UNION ALL
        SELECT 'games', CAST(away_club_id AS INTEGER), {text('away_club_name')} FROM games
        UNION ALL
        SELECT 'transfers', CAST(from_club_id AS INTEGER), {text('from_club_name')}
        FROM transfers
        UNION ALL
        SELECT 'transfers', CAST(to_club_id AS INTEGER), {text('to_club_name')} FROM transfers
    ),
    spellings AS (
        -- count() and any_value() skip the empty names.
        SELECT club_id,
            count(DISTINCT name) FILTER (WHERE source = 'games') AS in_games,
            any_value(name) FILTER (WHERE source = 'games') AS games_name,
            count(DISTINCT name) FILTER (WHERE source = 'transfers') AS in_transfers,
            any_value(name) FILTER (WHERE source = 'transfers') AS transfers_name
        FROM names GROUP BY club_id
    ),
    chosen AS (
        -- games first; transfers only when games has no name. One spelling only.
        SELECT club_id,
            CASE WHEN in_games = 1 THEN games_name
                 WHEN in_games = 0 AND in_transfers = 1 THEN transfers_name END AS club_name
        FROM spellings
    ),
    latest_transfers AS (
        -- rank() keeps every transfer made on the latest day. Dates after the
        -- last game in the file are future entries.
        SELECT player_id, CAST(to_club_id AS INTEGER) AS to_club_id,
            rank() OVER (PARTITION BY player_id ORDER BY transfer_date DESC) AS newest
        FROM transfers
        WHERE transfer_date <= (SELECT max(date) FROM games)
    )
    SELECT p.player_id, c.club_name
    FROM players p
    JOIN chosen c ON c.club_id = CAST(p.current_club_id AS INTEGER)
    WHERE c.club_id NOT IN (SELECT CAST(club_id AS INTEGER) FROM clubs)
        AND lower(c.club_name) NOT IN {NOT_CLUBS}
        -- The player's latest transfer must not point somewhere else.
        AND NOT EXISTS (
            SELECT 1 FROM latest_transfers t
            WHERE t.player_id = p.player_id AND t.newest = 1
                AND t.to_club_id IS DISTINCT FROM c.club_id
        )
"""

# These temporary views exist only in memory. The source file is read-only.
VIEWS = [
    """
    CREATE TEMP VIEW national AS
    SELECT competition_id FROM competitions WHERE type = 'national_team_competition'
    """,
    # Adults only. A missing date of birth fails this test, so it is excluded.
    """
    CREATE TEMP VIEW adults AS
    SELECT * FROM players WHERE CAST(date_of_birth AS DATE) <= DATE '{cutoff}'
    """,
    # Club matches by adult players. The join also drops unknown players.
    """
    CREATE TEMP VIEW club_apps AS
    SELECT a.* FROM appearances a JOIN adults p USING (player_id)
    WHERE a.competition_id NOT IN (SELECT competition_id FROM national)
    """,
]

SOURCE_QUERIES = {
    "competitions": f"""
        SELECT competition_id, {text('name')}, {text('type')}, {text('country_name')}
        FROM competitions
        WHERE competition_id NOT IN (SELECT competition_id FROM national)
        UNION ALL
        SELECT DISTINCT competition_id, NULL, NULL, NULL
        FROM club_apps
        WHERE competition_id NOT IN (SELECT competition_id FROM competitions)
    """,
    "clubs": f"""
        SELECT CAST(club_id AS INTEGER), name, {text('domestic_competition_id')}
        FROM clubs
    """,
    # search_name is filled later by PostgreSQL.
    "players": f"""
        SELECT
            player_id,
            name,
            {text('first_name')},
            {text('last_name')},
            CAST(date_of_birth AS DATE),
            {text('country_of_citizenship')},
            CASE WHEN position IN ('Goalkeeper', 'Defender', 'Midfield', 'Attack')
                 THEN position END,
            nullif({text('sub_position')}, 'Missing'),
            {text('foot')},
            CASE WHEN height_in_cm BETWEEN 140 AND 230 THEN height_in_cm END,
            CASE WHEN CAST(current_club_id AS INTEGER) IN
                      (SELECT CAST(club_id AS INTEGER) FROM clubs)
                 THEN CAST(current_club_id AS INTEGER) END,
            CAST(last_season AS SMALLINT),
            k.club_name
        FROM adults
        LEFT JOIN last_known_clubs k USING (player_id)
    """,
    "games": f"""
        SELECT
            CAST(game_id AS INTEGER), competition_id, CAST(season AS SMALLINT), date,
            home_club_id, away_club_id,
            {text('home_club_name')}, {text('away_club_name')},
            home_club_goals, away_club_goals
        FROM games
        WHERE CAST(game_id AS INTEGER) IN (SELECT game_id FROM club_apps)
    """,
    "appearances": """
        SELECT
            player_id, game_id, player_club_id, competition_id, date, goals, assists,
            CASE WHEN minutes_played > 0 THEN minutes_played END,
            yellow_cards, red_cards
        FROM club_apps
    """,
}


def adult_cutoff(reference_date):
    """Latest date of birth that is at least 18 years before reference_date."""
    try:
        return reference_date.replace(year=reference_date.year - 18)
    except ValueError:  # 29 February
        return reference_date.replace(year=reference_date.year - 18, day=28)


def file_sha256(path):
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


# --- 3. Preparing PostgreSQL (connection code is in app/database.py) --------


def apply_schema(connection):
    connection.execute(SCHEMA.read_text(encoding="utf-8"))


# --- 4. Loading into temporary staging tables ------------------------------


def staging(table):
    return sql.Identifier(f"staging_{table}")


def create_staging(cursor):
    for table in TABLES:
        cursor.execute(
            sql.SQL("CREATE TEMP TABLE {} (LIKE {}) ON COMMIT DROP").format(
                staging(table), sql.Identifier(table)
            )
        )
    # These columns are calculated by PostgreSQL, not copied from the source.
    cursor.execute("ALTER TABLE staging_players DROP COLUMN search_name")
    cursor.execute(
        "ALTER TABLE staging_player_stats "
        "DROP COLUMN goals_per_appearance, DROP COLUMN assists_per_appearance"
    )


def copy_into_staging(source, cursor, table):
    columns = [c for c in TABLES[table][1] if c != "search_name"]
    statement = sql.SQL("COPY {} ({}) FROM STDIN").format(
        staging(table), sql.SQL(", ").join(map(sql.Identifier, columns))
    )
    result = source.execute(SOURCE_QUERIES[table])
    with cursor.copy(statement) as copy:
        while rows := result.fetchmany(50_000):
            for row in rows:
                copy.write_row(row)


def add_staging_key(cursor, table):
    """Stop if the source repeats a key; a repeat would be counted twice."""
    cursor.execute(
        sql.SQL("ALTER TABLE {} ADD PRIMARY KEY ({})").format(
            staging(table), sql.SQL(", ").join(map(sql.Identifier, TABLES[table][0]))
        )
    )


def build_player_stats(cursor):
    cursor.execute("""
        INSERT INTO staging_player_stats
            (player_id, appearances, goals, assists, last_match_date)
        SELECT player_id, count(*), sum(goals), sum(assists), max(date)
        FROM staging_appearances GROUP BY player_id
    """)


# --- 5. Merging staging into the real tables -------------------------------


def upsert(cursor, table):
    """Insert new rows and update changed ones. Return how many were written."""
    keys, columns = TABLES[table]
    values = [c for c in columns if c not in keys]

    def column_list(names, prefix=None):
        return sql.SQL(", ").join(
            sql.Identifier(prefix, n) if prefix else sql.Identifier(n) for n in names
        )

    selected = [
        sql.SQL("lower(unaccent(name))") if c == "search_name" else sql.Identifier(c)
        for c in columns
    ]
    cursor.execute(
        sql.SQL(
            "INSERT INTO {table} ({columns}) SELECT {selected} FROM {staging} "
            "ON CONFLICT ({keys}) DO UPDATE SET {updates} "
            "WHERE ({current}) IS DISTINCT FROM ({incoming})"
        ).format(
            table=sql.Identifier(table),
            columns=column_list(columns),
            selected=sql.SQL(", ").join(selected),
            staging=staging(table),
            keys=column_list(keys),
            updates=sql.SQL(", ").join(
                sql.SQL("{c} = excluded.{c}").format(c=sql.Identifier(c)) for c in values
            ),
            current=column_list(values, table),
            incoming=column_list(values, "excluded"),
        )
    )
    return cursor.rowcount


def delete_missing(cursor, table):
    """Remove rows that are no longer in the source or no longer eligible."""
    keys = TABLES[table][0]
    match = sql.SQL(" AND ").join(
        sql.SQL("s.{k} = t.{k}").format(k=sql.Identifier(k)) for k in keys
    )
    cursor.execute(
        sql.SQL("DELETE FROM {} t WHERE NOT EXISTS (SELECT 1 FROM {} s WHERE {})").format(
            sql.Identifier(table), staging(table), match
        )
    )
    return cursor.rowcount


# --- 6. The import itself --------------------------------------------------


def run_import(source_path, connection, reference_date):
    """Import everything in one transaction. Any error changes nothing."""
    checksum = file_sha256(source_path)
    apply_schema(connection)

    with duckdb.connect(str(source_path), read_only=True) as source:
        for view in VIEWS:
            source.execute(view.format(cutoff=adult_cutoff(reference_date).isoformat()))
        source.execute(LAST_KNOWN_CLUBS)

        with connection.transaction(), connection.cursor() as cursor:
            cursor.execute("SELECT pg_try_advisory_xact_lock(hashtext('metrikxi_import'))")
            if not cursor.fetchone()[0]:
                raise RuntimeError("Another import is already running.")

            create_staging(cursor)
            for table in SOURCE_QUERIES:
                copy_into_staging(source, cursor, table)
                add_staging_key(cursor, table)
            build_player_stats(cursor)
            add_staging_key(cursor, "player_stats")

            # An empty source table would otherwise delete everything we have.
            for table in TABLES:
                cursor.execute(sql.SQL("ANALYZE {}").format(staging(table)))
                cursor.execute(sql.SQL("SELECT count(*) FROM {}").format(staging(table)))
                if cursor.fetchone()[0] == 0:
                    raise RuntimeError(f"Nothing to import for {table}; stopping.")

            written = {table: upsert(cursor, table) for table in TABLES}
            # Children first when deleting.
            deleted = {table: delete_missing(cursor, table) for table in reversed(TABLES)}

            counts = {}
            for table in TABLES:
                cursor.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table)))
                counts[table] = cursor.fetchone()[0]

            cursor.execute(
                "INSERT INTO import_runs (source_sha256, reference_date, row_counts) "
                "VALUES (%s, %s, %s)",
                (checksum, reference_date, Jsonb(counts)),
            )

    return {"counts": counts, "written": written, "deleted": deleted}


# --- 7. Command line -------------------------------------------------------


def main():
    parser = argparse.ArgumentParser(description="Import the Pro database.")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--database", default="metrikxi")
    args = parser.parse_args()
    if not args.source.is_file():
        raise SystemExit(f"Source file not found: {args.source}")

    started = time.perf_counter()
    today = date.today()
    try:
        database = connect(args.database)
    except DatabaseNotConfigured as error:
        raise SystemExit(str(error))
    with database as connection:
        result = run_import(args.source, connection, today)
        seconds = time.perf_counter() - started
        eligible = connection.execute(ELIGIBLE_SQL).fetchall()
        recovered = connection.execute(
            "SELECT count(last_known_club_name) FROM players"
        ).fetchone()[0]
        size, pretty = connection.execute(
            "SELECT pg_database_size(current_database()), "
            "pg_size_pretty(pg_database_size(current_database()))"
        ).fetchone()

    print(f"Database: {args.database}")
    print(f"Reference date for ages: {today}")
    print(f"{'table':<14}{'rows':>11}{'written':>11}{'deleted':>9}")
    for table in TABLES:
        print(f"{table:<14}{result['counts'][table]:>11,}"
              f"{result['written'][table]:>11,}{result['deleted'][table]:>9,}")
    print(f"Last known club names recovered: {recovered:,}")
    print(f"Similarity-eligible players: {sum(n for _, n in eligible):,} "
          f"({', '.join(f'{position} {n:,}' for position, n in eligible)})")
    print(f"Database size: {pretty} ({size:,} bytes)")
    print(f"Import duration: {seconds:.1f} s")


if __name__ == "__main__":
    main()
