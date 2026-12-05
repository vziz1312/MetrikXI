"""SQL for Pro database players. Values are always passed as parameters."""

from datetime import date

from psycopg import sql
from psycopg.rows import dict_row

# Inactive means last_season before this (see PRODUCT.md).
ACTIVE_SINCE_SEASON = 2025

# has_recent_match: a recorded club match on or after this day. False means only
# that our data has none, not that the player did not play.
RECENT_SINCE = date(2024, 1, 1)

# Checked on every query, even though the importer already leaves minors out.
IS_ADULT = "p.date_of_birth <= (%(today)s::date - interval '18 years')"

SUMMARY_COLUMNS = """
    p.player_id, p.name,
    date_part('year', age(%(today)s::date, p.date_of_birth))::int AS age,
    p.country_of_citizenship, p.position, p.sub_position, p.foot,
    c.club_id, c.name AS club_name,
    -- Only a stand-in: never sent beside a listed club.
    CASE WHEN c.club_id IS NULL THEN p.last_known_club_name END AS last_known_club_name,
    p.last_season >= %(active_since)s AS active,
    p.last_season,
    -- No statistics row, so no matches, gives false rather than NULL.
    COALESCE(s.last_match_date >= %(recent_since)s, false) AS has_recent_match
"""

FROM_PLAYERS = """
    FROM players p
    LEFT JOIN clubs c ON c.club_id = p.current_club_id
    LEFT JOIN player_stats s ON s.player_id = p.player_id
"""

# One word of a name search. The word is lowercased and unaccented like
# search_name, then \ % _ are escaped so they are ordinary characters.
# (%% is how psycopg writes a literal % sign.)
NAME_WORD = r"""
    p.search_name LIKE '%%' || replace(replace(replace(
        lower(unaccent({word})), '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
"""


def _with_club(row):
    club_id, club_name = row.pop("club_id"), row.pop("club_name")
    row["current_club"] = None if club_id is None else {"club_id": club_id, "name": club_name}
    return row


def search_players(connection, *, today, name, position, foot, active_only, limit, offset):
    """Return (players on this page, total number of matches)."""
    params = {"today": today, "active_since": ACTIVE_SINCE_SEASON,
              "recent_since": RECENT_SINCE, "limit": limit, "offset": offset}
    conditions = [sql.SQL(IS_ADULT)]

    # Every word must match, in any order.
    for number, word in enumerate((name or "").split()):
        key = f"word_{number}"
        params[key] = word
        conditions.append(sql.SQL(NAME_WORD).format(word=sql.Placeholder(key)))
    if position:
        params["position"] = position
        conditions.append(sql.SQL("p.position = %(position)s"))
    if foot:
        params["foot"] = foot
        conditions.append(sql.SQL("p.foot = %(foot)s"))
    if active_only:
        conditions.append(sql.SQL("p.last_season >= %(active_since)s"))

    where = sql.SQL(" AND ").join(conditions)

    total = connection.execute(
        sql.SQL("SELECT count(*) FROM players p WHERE {}").format(where), params
    ).fetchone()[0]

    query = sql.SQL(
        "SELECT {columns} {source} WHERE {where} "
        "ORDER BY p.search_name, p.player_id LIMIT %(limit)s OFFSET %(offset)s"
    ).format(columns=sql.SQL(SUMMARY_COLUMNS), source=sql.SQL(FROM_PLAYERS), where=where)
    with connection.cursor(row_factory=dict_row) as cursor:
        rows = cursor.execute(query, params).fetchall()
    return [_with_club(row) for row in rows], total


def get_players(connection, *, today, player_ids):
    """Return the adults among these IDs, sorted by name. Others are left out."""
    params = {"today": today, "active_since": ACTIVE_SINCE_SEASON,
              "recent_since": RECENT_SINCE, "player_ids": player_ids}
    query = sql.SQL("""
        SELECT {columns}, p.last_name
        {source}
        WHERE p.player_id = ANY(%(player_ids)s) AND {adult}
        ORDER BY p.search_name, p.player_id
    """).format(columns=sql.SQL(SUMMARY_COLUMNS), source=sql.SQL(FROM_PLAYERS),
                adult=sql.SQL(IS_ADULT))
    with connection.cursor(row_factory=dict_row) as cursor:
        rows = cursor.execute(query, params).fetchall()
    return [_with_club(row) for row in rows]


def similarity_candidates(connection, *, today, player_id, position, min_appearances,
                          active_only):
    """Return every adult the player may be compared with, in no particular order."""
    params = {"today": today, "active_since": ACTIVE_SINCE_SEASON,
              "recent_since": RECENT_SINCE, "player_id": player_id,
              "position": position, "min_appearances": min_appearances,
              "active_only": active_only}
    query = sql.SQL("""
        SELECT {columns},
            s.appearances, s.goals_per_appearance, s.assists_per_appearance
        {source}
        -- A player with no statistics has NULL appearances, so is left out here.
        WHERE p.position = %(position)s
            AND p.player_id <> %(player_id)s
            AND s.appearances >= %(min_appearances)s
            AND (NOT %(active_only)s OR p.last_season >= %(active_since)s)
            AND {adult}
    """).format(columns=sql.SQL(SUMMARY_COLUMNS), source=sql.SQL(FROM_PLAYERS),
                adult=sql.SQL(IS_ADULT))
    with connection.cursor(row_factory=dict_row) as cursor:
        rows = cursor.execute(query, params).fetchall()
    return [_with_club(row) for row in rows]


def get_player(connection, *, today, player_id):
    """Return the profile with its statistics, or None."""
    params = {"today": today, "active_since": ACTIVE_SINCE_SEASON,
              "recent_since": RECENT_SINCE, "player_id": player_id}
    query = sql.SQL("""
        SELECT {columns},
            p.first_name, p.last_name, p.height_in_cm,
            s.appearances, s.goals, s.assists,
            s.goals_per_appearance, s.assists_per_appearance,
            m.minutes_played, m.yellow_cards, m.red_cards,
            m.first_match_date, m.last_match_date
        {source}
        CROSS JOIN LATERAL (
            SELECT
                -- A total with an unknown match in it would be too low.
                CASE WHEN count(*) = count(a.minutes_played)
                     THEN sum(a.minutes_played) END AS minutes_played,
                sum(a.yellow_cards) AS yellow_cards,
                sum(a.red_cards) AS red_cards,
                min(a.date) AS first_match_date,
                max(a.date) AS last_match_date
            FROM appearances a WHERE a.player_id = p.player_id
        ) m
        WHERE p.player_id = %(player_id)s AND {adult}
    """).format(columns=sql.SQL(SUMMARY_COLUMNS), source=sql.SQL(FROM_PLAYERS),
                adult=sql.SQL(IS_ADULT))
    with connection.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(query, params).fetchone()
    return None if row is None else _with_club(row)
