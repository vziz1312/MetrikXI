"""SQL for reports of a profile. Values are always passed as parameters.

Nothing in the API reads a report back. The owner reads them with app.cli
(app/repositories/reports_admin.py).
"""

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.talents.public_repository import VISIBLE

# The same rule as the public profile page (VISIBLE, and the public link), so a
# person can report exactly what they can open. The columns are what is copied
# into the report: the public text and the clip links.
_REPORTABLE = (
    "SELECT p.profile_id, p.user_id, p.display_name, p.city, p.current_club, p.bio, "
    "(SELECT COALESCE(json_agg(c.url ORDER BY c.slot), '[]') FROM talents.clip_links c "
    "WHERE c.profile_id = p.profile_id) AS clips "
    "FROM talents.profiles p JOIN accounts.users u ON u.user_id = p.user_id "
    f"WHERE p.public_id = %(public_id)s AND {VISIBLE} "
    "AND (p.public_link OR %(discoverer)s)"
)

COPIED = ("display_name", "city", "current_club", "bio", "clips")


def reportable(connection, *, public_id, born_by, discoverer):
    """The profile if this caller may see it, else None. Takes the read-only connection."""
    params = {"public_id": public_id, "born_by": born_by, "discoverer": discoverer}
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_REPORTABLE, params).fetchone()


def add_report(connection, *, profile, reporter_user_id, note):
    """Save a report. If this person already has an open one on this profile, change nothing."""
    copy = {name: profile[name] for name in COPIED}
    connection.execute(
        "INSERT INTO talents.profile_reports (profile_id, reporter_user_id, note, profile_copy) "
        "VALUES (%s, %s, %s, %s) "
        "ON CONFLICT (profile_id, reporter_user_id) WHERE status = 'open' DO NOTHING",
        (profile["profile_id"], reporter_user_id, note, Jsonb(copy)),
    )
