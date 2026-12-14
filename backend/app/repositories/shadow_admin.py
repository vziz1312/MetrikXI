"""SQL for the owner's Shadow XI commands (app/cli.py). No web route imports this.

Every function takes a connection from the tool, and values are always passed as
parameters. `user_id` is one scout's account: nothing here reads across accounts,
and no name of a saved player is read.
"""

from psycopg.rows import dict_row

from app.talents.public_repository import VISIBLE


def has_tables(connection):
    """False before migration 010."""
    there = connection.execute("SELECT to_regclass('talents.shadow_saves')").fetchone()[0]
    return there is not None


def saved_count(connection, user_id):
    """Every save, of hidden players too. 0 before migration 010."""
    if not has_tables(connection):
        return 0
    return connection.execute(
        "SELECT count(*) FROM talents.shadow_saves WHERE user_id = %s", (user_id,)
    ).fetchone()[0]


def formation(connection, user_id):
    """The stored formation, or None if they never chose one."""
    row = connection.execute(
        "SELECT formation FROM talents.shadow_xis WHERE user_id = %s", (user_id,)
    ).fetchone()
    return row[0] if row else None


def saved(connection, user_id, *, born_by):
    """Every saved player, the latest first: the slot, the profile's public ID,
    when, and whether the scout can see them now."""
    query = (
        f"SELECT s.slot, p.public_id, s.created_at, ({VISIBLE}) AS visible "
        "FROM talents.shadow_saves s "
        "JOIN talents.profiles p ON p.profile_id = s.profile_id "
        "JOIN accounts.users u ON u.user_id = p.user_id "
        "WHERE s.user_id = %(user_id)s ORDER BY s.created_at DESC, s.profile_id DESC"
    )
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, {"user_id": user_id, "born_by": born_by}).fetchall()


def delete_all(connection, user_id):
    """Delete the formation and every save. Returns how many saves there were."""
    connection.execute("DELETE FROM talents.shadow_xis WHERE user_id = %s", (user_id,))
    return connection.execute(
        "DELETE FROM talents.shadow_saves WHERE user_id = %s", (user_id,)
    ).rowcount
