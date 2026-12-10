"""SQL for the owner's report commands (app/cli.py). No web route imports this.

Every function takes a connection from the tool, and values are always passed as
parameters.
"""

from psycopg.rows import dict_row

_FROM = (
    "FROM talents.profile_reports r "
    "JOIN talents.profiles p ON p.profile_id = r.profile_id "
    "JOIN accounts.users u ON u.user_id = p.user_id "
    "LEFT JOIN accounts.users reporter ON reporter.user_id = r.reporter_user_id"
)


def list_reports(connection, *, every):
    """Open reports, oldest first. With `every`, the handled ones too, after them."""
    where = "" if every else "WHERE r.status = 'open'"
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT r.report_id, r.created_at, r.status, r.note, p.display_name, "
            "(SELECT count(*) FROM talents.profile_reports o "
            "WHERE o.profile_id = r.profile_id AND o.status = 'open') AS open_on_profile "
            f"{_FROM} {where} ORDER BY r.status <> 'open', r.created_at, r.report_id"
        ).fetchall()


def get_report(connection, report_id):
    """One report, with the accounts it is about and from. Locked until the transaction ends."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT r.report_id, r.created_at, r.status, r.note, r.profile_copy, "
            "r.handled_at, r.handled_by, p.public_id, p.status AS profile_status, "
            "u.user_id, u.email, u.disabled_at IS NOT NULL AS disabled, "
            f"reporter.email AS reporter_email {_FROM} "
            "WHERE r.report_id = %s FOR UPDATE OF r",
            (report_id,),
        ).fetchone()


def set_status(connection, report_id, status, handled_by):
    connection.execute(
        "UPDATE talents.profile_reports SET status = %s, handled_at = now(), handled_by = %s "
        "WHERE report_id = %s",
        (status, handled_by, report_id),
    )


def delete_report(connection, report_id):
    """The note and the copy of the profile go with the row."""
    connection.execute("DELETE FROM talents.profile_reports WHERE report_id = %s", (report_id,))
