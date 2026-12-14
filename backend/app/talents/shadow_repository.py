"""SQL for a person's own Shadow XI. Values are always passed as parameters.

Every function takes a connection; `user_id` is always the signed-in person's
own, so nothing here can read or change another's squad. Which saved players can
be seen is public_repository.VISIBLE, checked on every read, never remembered.
"""

from psycopg.rows import dict_row

from app.talents import shadow_rules
from app.talents.public_repository import VISIBLE

# What happens to the saves of a player who is unpublished or disabled. The
# owner chose "keep": they are shown to no one while the player is hidden, and
# are there again when the player is visible. If the lawyer asks for deletion,
# change this one line to "delete". Saves of players who were hidden before the
# change stay until they are removed by hand: see player_hidden.
HIDDEN_SAVES = "keep"

_FROM = (
    "FROM talents.shadow_saves s "
    "JOIN talents.profiles p ON p.profile_id = s.profile_id "
    "JOIN accounts.users u ON u.user_id = p.user_id"
)
_MINE = f"s.user_id = %(user_id)s AND {VISIBLE}"


def player_hidden(connection, *, user_id):
    """The player of this account was just unpublished or disabled.

    Called by both, inside their transaction, and by nothing else. With "keep" it
    does not touch the database. `user_id` is the PLAYER's account.

    When changing to "delete", remove the saves already hidden once, by hand:
    DELETE FROM talents.shadow_saves s USING talents.profiles p, accounts.users u
    WHERE p.profile_id = s.profile_id AND u.user_id = p.user_id
    AND (p.status <> 'published' OR u.disabled_at IS NOT NULL);
    """
    if HIDDEN_SAVES == "delete":
        connection.execute(
            "DELETE FROM talents.shadow_saves WHERE profile_id IN "
            "(SELECT profile_id FROM talents.profiles WHERE user_id = %s)",
            (user_id,),
        )


def lock_scout(connection, user_id):
    """One change at a time to a person's squad, so two cannot both take the last
    place. Call first inside every transaction that changes it."""
    connection.execute(
        "SELECT 1 FROM accounts.users WHERE user_id = %s FOR NO KEY UPDATE", (user_id,)
    )


def lock_visible(connection, *, public_id, born_by):
    """The profile_id of a player who can be saved, or None. It does not say why not.

    The player's rows stay as they are until the transaction ends, so they cannot
    be unpublished or disabled between the look and the save.
    """
    row = connection.execute(
        "SELECT p.profile_id FROM talents.profiles p "
        "JOIN accounts.users u ON u.user_id = p.user_id "
        f"WHERE p.public_id = %(public_id)s AND {VISIBLE} FOR SHARE OF p, u",
        {"public_id": public_id, "born_by": born_by},
    ).fetchone()
    return row[0] if row else None


def is_saved(connection, *, user_id, public_id, born_by):
    """Is this a player who is saved AND can be seen? A hidden one is a no."""
    return connection.execute(
        f"SELECT 1 {_FROM} WHERE {_MINE} AND p.public_id = %(public_id)s",
        {"user_id": user_id, "public_id": public_id, "born_by": born_by},
    ).fetchone() is not None


def saved_count(connection, *, user_id, born_by):
    """How many saved players can be seen. Hidden ones are not counted: a count
    that included them would show that they are still there."""
    return connection.execute(
        f"SELECT count(*) {_FROM} WHERE {_MINE}", {"user_id": user_id, "born_by": born_by}
    ).fetchone()[0]


def saved_players(connection, *, user_id, born_by):
    """The visible saved players, the latest saved first. The date of birth comes
    back only so that the caller can work out an age."""
    query = (
        "SELECT s.slot, p.public_id, p.display_name, p.position, p.strong_foot, p.city, "
        "p.pace, p.dribbling, p.passing, p.finishing, p.physical, u.date_of_birth "
        f"{_FROM} WHERE {_MINE} ORDER BY s.created_at DESC, s.profile_id DESC"
    )
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, {"user_id": user_id, "born_by": born_by}).fetchall()


def formation(connection, user_id):
    row = connection.execute(
        "SELECT formation FROM talents.shadow_xis WHERE user_id = %s", (user_id,)
    ).fetchone()
    return row[0] if row else shadow_rules.DEFAULT_FORMATION


def save(connection, *, user_id, profile_id):
    """Saving again changes nothing."""
    connection.execute(
        "INSERT INTO talents.shadow_saves (user_id, profile_id) VALUES (%s, %s) "
        "ON CONFLICT (user_id, profile_id) DO NOTHING",
        (user_id, profile_id),
    )


def place(connection, *, user_id, profile_id, slot):
    """Put a player in a slot, saving them if needed. They leave their old slot.
    Whoever held this one, hidden or not, goes to the shortlist."""
    connection.execute(
        "UPDATE talents.shadow_saves SET slot = NULL "
        "WHERE user_id = %s AND slot = %s AND profile_id <> %s",
        (user_id, slot, profile_id),
    )
    connection.execute(
        "INSERT INTO talents.shadow_saves (user_id, profile_id, slot) VALUES (%s, %s, %s) "
        "ON CONFLICT (user_id, profile_id) DO UPDATE SET slot = EXCLUDED.slot",
        (user_id, profile_id, slot),
    )


def clear_slot(connection, *, user_id, slot):
    """Whoever is in the slot goes to the shortlist."""
    connection.execute(
        "UPDATE talents.shadow_saves SET slot = NULL WHERE user_id = %s AND slot = %s",
        (user_id, slot),
    )


def remove(connection, *, user_id, public_id):
    """Take a player off the shortlist and the pitch, visible or not."""
    connection.execute(
        "DELETE FROM talents.shadow_saves s USING talents.profiles p "
        "WHERE p.profile_id = s.profile_id AND s.user_id = %s AND p.public_id = %s",
        (user_id, public_id),
    )
