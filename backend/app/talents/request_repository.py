"""SQL for contact requests. Values are always passed as parameters.

Sending calls lock_target, expire_old, standing and add_request inside one
transaction, in that order. inbox takes the read-only connection; everything
else takes one from get_write_connection.

No query here reads a scout's email address, and what a talent shares is in
request_contact_repository.py, not here.
"""

from psycopg.rows import dict_row

from app.talents.public_repository import VISIBLE
from app.talents.request_rules import PENDING_EXPIRES_AFTER, WAIT_AFTER_DECLINE

# Whose requests a player sees: a scout who is verified and not disabled today.
# A request from anyone else is kept, hidden, and takes none of the player's places.
SCOUT_SHOWN = (
    "u.role = 'scout' AND u.scout_verified_at IS NOT NULL AND u.disabled_at IS NULL"
)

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
     JOIN accounts.users u ON u.user_id = r.scout_user_id
     WHERE r.profile_id = %(profile)s AND r.status = 'pending'
     AND r.created_at > now() - %(expires)s AND {shown}) AS pending,
    -- Only the choice "not" counts. open_to_trials is false for "not chosen" too.
    EXISTS (SELECT 1 FROM talents.signals s
            WHERE s.profile_id = %(profile)s AND s.status = 'not') AS not_looking
""".format(shown=SCOUT_SHOWN)


def standing(connection, *, scout_user_id, profile_id):
    """Call after lock_target, as its own statement: a signal saved while we waited
    for the lock is then seen."""
    params = {
        "scout": scout_user_id, "profile": profile_id,
        "wait": WAIT_AFTER_DECLINE, "expires": PENDING_EXPIRES_AFTER,
    }
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_STANDING, params).fetchone()


def player_to_email(connection, *, profile_id):
    """(account number, address) of the player, if the address is confirmed, else None."""
    return connection.execute(
        "SELECT u.user_id, u.email FROM talents.profiles p "
        "JOIN accounts.users u ON u.user_id = p.user_id "
        "WHERE p.profile_id = %s AND u.email_verified_at IS NOT NULL",
        (profile_id,),
    ).fetchone()


def add_request(connection, *, scout_user_id, profile_id, reason, note):
    """Save a pending request. Returns its public_id."""
    return connection.execute(
        "INSERT INTO talents.contact_requests (scout_user_id, profile_id, reason, note) "
        "VALUES (%s, %s, %s, %s) RETURNING public_id",
        (scout_user_id, profile_id, reason, note),
    ).fetchone()[0]


# --- The player's inbox ------------------------------------------------------

_ITEM = (
    "r.public_id AS request_id, u.display_name AS scout_name, r.reason, r.note, "
    "r.status, r.created_at, r.decided_at"
)
# This player's requests from scouts they may see. The player's profile need not
# be published: they can always read and answer what they were sent.
_MINE = f"p.profile_id = r.profile_id AND p.user_id = %(owner)s " \
        f"AND u.user_id = r.scout_user_id AND {SCOUT_SHOWN}"
# Still waiting for an answer. An old one counts as expired whether or not a
# later send has marked it.
_WAITING = "r.status = 'pending' AND r.created_at > now() - %(expires)s"

_INBOX = (
    f"SELECT {_ITEM} FROM talents.contact_requests r, talents.profiles p, accounts.users u "
    f"WHERE {_MINE} AND (r.status IN ('accepted', 'declined') OR ({_WAITING})) "
    "ORDER BY r.created_at DESC, r.request_id DESC"
)

_ANSWER = (
    "UPDATE talents.contact_requests r SET status = %(status)s, decided_at = now() "
    "FROM talents.profiles p, accounts.users u "
    f"WHERE r.public_id = %(request_id)s AND {_MINE} AND {_WAITING} RETURNING {_ITEM}"
)

_IN_INBOX = (
    "SELECT 1 FROM talents.contact_requests r, talents.profiles p, accounts.users u "
    f"WHERE r.public_id = %(request_id)s AND {_MINE}"
)


def inbox(connection, *, owner_user_id):
    """Every request this player can see, newest first. Expired ones are left out."""
    params = {"owner": owner_user_id, "expires": PENDING_EXPIRES_AFTER}
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_INBOX, params).fetchall()


def answer(connection, *, owner_user_id, request_id, status):
    """Accept or decline a waiting request. The changed request, or None.

    One statement, so of two answers at the same moment only one takes effect.
    """
    params = {
        "owner": owner_user_id, "request_id": request_id, "status": status,
        "expires": PENDING_EXPIRES_AFTER,
    }
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_ANSWER, params).fetchone()


def in_inbox(connection, *, owner_user_id, request_id):
    """Is this a request this player can see, answered or not?"""
    params = {"owner": owner_user_id, "request_id": request_id}
    return connection.execute(_IN_INBOX, params).fetchone() is not None


def lock_in_inbox(connection, *, owner_user_id, request_id):
    """This player's request, held until the transaction ends: (row number, status), or None.

    An old unanswered one still says pending; only its acceptance matters here.
    """
    params = {"owner": owner_user_id, "request_id": request_id}
    return connection.execute(
        "SELECT r.request_id, r.status "
        "FROM talents.contact_requests r, talents.profiles p, accounts.users u "
        f"WHERE r.public_id = %(request_id)s AND {_MINE} FOR UPDATE OF r", params,
    ).fetchone()


# --- Reporting a request ---------------------------------------------------------


def lock_own_profile(connection, *, owner_user_id):
    """Hold the player's profile, as a send does (lock_target), so that no request
    can arrive from the scout while they are being blocked."""
    connection.execute(
        "SELECT 1 FROM talents.profiles WHERE user_id = %s FOR NO KEY UPDATE", (owner_user_id,)
    )


def block_scout(connection, *, request_id):
    """For a reported request (row number): mark it declined and blocked, and
    decline whatever else the same scout has open with this player. Returns the
    row numbers changed, so that what was shared with them can be removed."""
    rows = connection.execute(
        "UPDATE talents.contact_requests r SET status = 'declined', decided_at = now(), "
        "blocked = r.blocked OR r.request_id = reported.request_id "
        "FROM talents.contact_requests reported "
        "WHERE reported.request_id = %s AND r.scout_user_id = reported.scout_user_id "
        "AND r.profile_id = reported.profile_id "
        "AND (r.request_id = reported.request_id OR r.status IN ('pending', 'accepted')) "
        "RETURNING r.request_id",
        (request_id,),
    )
    return [row[0] for row in rows]


def add_report(connection, *, request_id, reporter_user_id, note):
    """Keep what the player wrote. A second report while one is open changes nothing."""
    connection.execute(
        "INSERT INTO talents.request_reports (request_id, reporter_user_id, note) "
        "VALUES (%s, %s, %s) ON CONFLICT (request_id) WHERE status = 'open' DO NOTHING",
        (request_id, reporter_user_id, note),
    )


# --- The scout's own requests ----------------------------------------------------

# The player's name only while their profile is one the scout could open today.
# A request nobody answered in time is shown as expired, marked or not.
_SENT = (
    "SELECT r.public_id AS request_id, "
    f"CASE WHEN {VISIBLE} AND u.role = 'player' THEN p.display_name END AS talent_name, "
    "r.reason, r.note, "
    "CASE WHEN r.status = 'pending' AND r.created_at <= now() - %(expires)s "
    "THEN 'expired' ELSE r.status END AS status, r.created_at "
    "FROM talents.contact_requests r "
    "JOIN talents.profiles p ON p.profile_id = r.profile_id "
    "JOIN accounts.users u ON u.user_id = p.user_id "
    "WHERE r.scout_user_id = %(scout)s"
)


def sent_requests(connection, *, scout_user_id, born_by, request_id=None):
    """This scout's requests, newest first; or the one asked for. Never anyone else's."""
    params = {"scout": scout_user_id, "born_by": born_by, "expires": PENDING_EXPIRES_AFTER}
    query = _SENT
    if request_id is not None:
        query += " AND r.public_id = %(request_id)s"
        params["request_id"] = request_id
    query += " ORDER BY r.created_at DESC, r.request_id DESC"
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchall()
