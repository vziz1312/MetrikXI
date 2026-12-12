"""The contact details a talent shares. THE ONLY FILE that reads or writes
talents.request_contacts (tests/test_contact_privacy.py holds that).

One function, read_contact, reads a value. It takes the scout who is asking and
checks every condition in the same statement, so a value cannot be read first and
checked afterwards. Stopping sharing deletes the rows, so it takes effect on the
very next read.

Never log, email or copy what comes out of here.
"""

from psycopg.rows import dict_row

from app.talents.public_repository import VISIBLE
from app.talents.request_repository import SCOUT_SHOWN

# When the scout who sent a request may see what was shared with it. All of:
# the request is theirs and accepted, they are still a verified scout and not
# disabled, and the player's profile is still one that can be opened.
_READABLE = (
    "FROM talents.request_contacts c "
    "JOIN talents.contact_requests r ON r.request_id = c.request_id "
    "JOIN accounts.users scout ON scout.user_id = r.scout_user_id "
    "JOIN talents.profiles p ON p.profile_id = r.profile_id "
    "JOIN accounts.users u ON u.user_id = p.user_id "
    "WHERE r.scout_user_id = %(scout)s AND r.status = 'accepted' "
    f"AND {SCOUT_SHOWN.replace('u.', 'scout.')} AND {VISIBLE} AND u.role = 'player'"
)

_VALUES = f"SELECT c.kind, c.value {_READABLE} AND r.public_id = %(request_id)s ORDER BY c.slot"

_WHICH_HAVE = f"SELECT DISTINCT r.public_id {_READABLE}"


def read_contact(connection, *, scout_user_id, request_id, born_by):
    """What this scout may see for this request: a list of {kind, value}, maybe empty."""
    params = {"scout": scout_user_id, "request_id": request_id, "born_by": born_by}
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_VALUES, params).fetchall()


def requests_with_contact(connection, *, scout_user_id, born_by):
    """The public IDs of this scout's requests that have something they may see."""
    params = {"scout": scout_user_id, "born_by": born_by}
    return {row[0] for row in connection.execute(_WHICH_HAVE, params)}


def requests_player_shares(connection, *, owner_user_id):
    """The public IDs of this player's requests that have something shared now.
    Yes or no for the player's own inbox: no value is read."""
    rows = connection.execute(
        "SELECT DISTINCT r.public_id FROM talents.request_contacts c "
        "JOIN talents.contact_requests r ON r.request_id = c.request_id "
        "JOIN talents.profiles p ON p.profile_id = r.profile_id "
        "WHERE p.user_id = %s AND r.status = 'accepted'",
        (owner_user_id,),
    )
    return {row[0] for row in rows}


def shared_kinds(connection, *, request_id):
    """Which kinds are shared (row number), for the owner's tool. Never a value."""
    rows = connection.execute(
        "SELECT kind FROM talents.request_contacts WHERE request_id = %s ORDER BY slot",
        (request_id,),
    )
    return [row[0] for row in rows]


def replace_contact(connection, *, request_id, items):
    """Put these (kind, value) pairs in place of what was shared. request_id is the
    row number. Call inside a transaction, with the request locked."""
    remove_contact(connection, request_id=request_id)
    for slot, (kind, value) in enumerate(items, start=1):
        connection.execute(
            "INSERT INTO talents.request_contacts (request_id, slot, kind, value) "
            "VALUES (%s, %s, %s, %s)",
            (request_id, slot, kind, value),
        )


def remove_contact(connection, *, request_id):
    """Stop sharing."""
    connection.execute(
        "DELETE FROM talents.request_contacts WHERE request_id = %s", (request_id,)
    )
