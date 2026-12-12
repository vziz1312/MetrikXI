"""SQL for contact requests. Values are always passed as parameters.

Every function takes a connection from get_write_connection. Sending calls them
all inside one transaction, in the order they are written here.
"""

from psycopg.rows import dict_row

from app.talents.public_repository import VISIBLE
from app.talents.request_rules import PENDING_EXPIRES_AFTER, WAIT_AFTER_DECLINE

# Who can be asked: a profile this scout can open (VISIBLE, and the public link),
# owned by a player, since only a player has an inbox to answer from.
#
# The row is held until the transaction ends, so two requests to one player are
# decided one after the other and cannot both take the last free place.
_TARGET = (
    "SELECT p.profile_id FROM talents.profiles p "
    "JOIN accounts.users u ON u.user_id = p.user_id "
    f"WHERE p.public_id = %(public_id)s AND {VISIBLE} AND u.role = 'player' "
    "AND (p.public_link OR %(discoverer)s) FOR NO KEY UPDATE OF p"
)


def lock_target(connection, *, public_id, born_by, discoverer):
    """The profile_id if this caller may ask this player, else None. It does not say why."""
    params = {"public_id": public_id, "born_by": born_by, "discoverer": discoverer}
    row = connection.execute(_TARGET, params).fetchone()
    return row[0] if row else None


def expire_old(connection, *, scout_user_id, profile_id):
    """Mark this pair's unanswered requests that are too old, so they block nothing."""
    connection.execute(
        "UPDATE talents.contact_requests SET status = 'expired', decided_at = now() "
        "WHERE scout_user_id = %s AND profile_id = %s AND status = 'pending' "
        "AND created_at <= now() - %s",
        (scout_user_id, profile_id, PENDING_EXPIRES_AFTER),
    )


# The facts request_rules.refusal decides on, read in one statement.
_STANDING = """
SELECT
    EXISTS (SELECT 1 FROM talents.contact_requests r
            WHERE r.scout_user_id = %(scout)s AND r.profile_id = %(profile)s
            AND r.status IN ('pending', 'accepted')) AS open_request,
    EXISTS (SELECT 1 FROM talents.contact_requests r
            WHERE r.scout_user_id = %(scout)s AND r.profile_id = %(profile)s
            AND r.status = 'declined' AND r.decided_at > now() - %(wait)s) AS declined_recently,
    EXISTS (SELECT 1 FROM talents.contact_requests r
            WHERE r.scout_user_id = %(scout)s AND r.profile_id = %(profile)s
            AND r.blocked) AS blocked,
    (SELECT count(*) FROM talents.contact_requests r
     WHERE r.profile_id = %(profile)s AND r.status = 'pending'
     AND r.created_at > now() - %(expires)s) AS pending
"""


def standing(connection, *, scout_user_id, profile_id):
    params = {
        "scout": scout_user_id, "profile": profile_id,
        "wait": WAIT_AFTER_DECLINE, "expires": PENDING_EXPIRES_AFTER,
    }
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_STANDING, params).fetchone()


def add_request(connection, *, scout_user_id, profile_id, reason, note):
    """Save a pending request. Returns its public_id."""
    return connection.execute(
        "INSERT INTO talents.contact_requests (scout_user_id, profile_id, reason, note) "
        "VALUES (%s, %s, %s, %s) RETURNING public_id",
        (scout_user_id, profile_id, reason, note),
    ).fetchone()[0]
