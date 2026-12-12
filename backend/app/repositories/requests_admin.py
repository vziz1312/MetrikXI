"""SQL for the owner's contact request commands (app/cli.py). No web route imports this.

Every function takes a connection from the tool, and values are always passed as
parameters. Nothing here reads what a talent shared.
"""

from psycopg.rows import dict_row

from app.talents.request_rules import PENDING_EXPIRES_AFTER

# A request nobody answered in time reads as expired, marked or not.
_STATUS = (
    "CASE WHEN r.status = 'pending' AND r.created_at <= now() - %(expires)s "
    "THEN 'expired' ELSE r.status END"
)

_FROM = (
    "FROM talents.contact_requests r "
    "JOIN accounts.users scout ON scout.user_id = r.scout_user_id "
    "JOIN talents.profiles p ON p.profile_id = r.profile_id "
    "JOIN accounts.users talent ON talent.user_id = p.user_id"
)

# One account's requests, sent or received; or everyone's.
_OF = "(%(account)s::bigint IS NULL OR %(account)s IN (r.scout_user_id, p.user_id))"


def _all(connection, query, params):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchall()


def _one(connection, query, params):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchone()


def status_counts(connection, *, account_id):
    """How many requests there are in each state."""
    rows = _all(
        connection,
        f"SELECT {_STATUS} AS status, count(*) AS number {_FROM} WHERE {_OF} GROUP BY 1",
        {"account": account_id, "expires": PENDING_EXPIRES_AFTER},
    )
    return {row["status"]: row["number"] for row in rows}


def recent(connection, *, account_id, limit):
    """The newest requests, without what was written."""
    return _all(
        connection,
        f"SELECT r.request_id, r.scout_user_id, p.user_id AS talent_user_id, {_STATUS} AS status, "
        f"r.reason, r.blocked, r.created_at {_FROM} WHERE {_OF} "
        "ORDER BY r.created_at DESC, r.request_id DESC LIMIT %(limit)s",
        {"account": account_id, "expires": PENDING_EXPIRES_AFTER, "limit": limit},
    )


def get_request(connection, request_id):
    """One request with both accounts. Locked until the transaction ends."""
    return _one(
        connection,
        f"SELECT r.request_id, {_STATUS} AS status, r.reason, r.note, r.blocked, r.created_at, "
        "r.decided_at, scout.user_id AS scout_user_id, scout.email AS scout_email, "
        "scout.display_name AS scout_name, scout.scout_verified_at IS NOT NULL AS scout_verified, "
        "scout.disabled_at IS NOT NULL AS scout_disabled, talent.user_id AS talent_user_id, "
        "talent.email AS talent_email, "
        "(SELECT count(*) FROM talents.request_reports o "
        "WHERE o.request_id = r.request_id AND o.status = 'open') AS open_reports "
        f"{_FROM} WHERE r.request_id = %(id)s FOR UPDATE OF r",
        {"id": request_id, "expires": PENDING_EXPIRES_AFTER},
    )


def delete_request(connection, request_id):
    """The foreign keys take what was shared and the reports with the row."""
    connection.execute(
        "DELETE FROM talents.contact_requests WHERE request_id = %s", (request_id,)
    )


def open_reports_lost(connection, *, user_id):
    """The open reports of requests that deleting this account would erase, as
    (report number, True if it is about this account). Empty before migration 009."""
    there = connection.execute("SELECT to_regclass('talents.request_reports')").fetchone()[0]
    if there is None:
        return []
    return connection.execute(
        "SELECT o.report_id, r.scout_user_id = %(user)s "
        "FROM talents.request_reports o "
        "JOIN talents.contact_requests r ON r.request_id = o.request_id "
        "JOIN talents.profiles p ON p.profile_id = r.profile_id "
        "WHERE o.status = 'open' AND %(user)s IN (r.scout_user_id, p.user_id) "
        "ORDER BY o.report_id",
        {"user": user_id},
    ).fetchall()


# --- Reports of a request ----------------------------------------------------


def list_reports(connection, *, every):
    """Open reports, oldest first. With `every`, the handled ones too, after them."""
    where = "" if every else "WHERE o.status = 'open'"
    return _all(
        connection,
        "SELECT o.report_id, o.request_id, o.created_at, o.status, o.note, r.scout_user_id "
        "FROM talents.request_reports o "
        "JOIN talents.contact_requests r ON r.request_id = o.request_id "
        f"{where} ORDER BY o.status <> 'open', o.created_at, o.report_id",
        None,
    )


def get_report(connection, report_id):
    """One report, with its request and both accounts. Locked until the transaction ends."""
    return _one(
        connection,
        "SELECT o.report_id, o.request_id, o.created_at, o.status, o.note, o.handled_at, "
        "o.handled_by, r.reason, r.note AS message, r.created_at AS sent_at, "
        "scout.user_id AS scout_user_id, scout.email AS scout_email, "
        "scout.display_name AS scout_name, scout.scout_verified_at IS NOT NULL AS scout_verified, "
        "scout.disabled_at IS NOT NULL AS scout_disabled, reporter.email AS reporter_email "
        "FROM talents.request_reports o "
        "JOIN talents.contact_requests r ON r.request_id = o.request_id "
        "JOIN accounts.users scout ON scout.user_id = r.scout_user_id "
        "JOIN accounts.users reporter ON reporter.user_id = o.reporter_user_id "
        "WHERE o.report_id = %s FOR UPDATE OF o",
        (report_id,),
    )


def set_report_status(connection, report_id, status, handled_by):
    connection.execute(
        "UPDATE talents.request_reports SET status = %s, handled_at = now(), handled_by = %s "
        "WHERE report_id = %s",
        (status, handled_by, report_id),
    )


def delete_report(connection, report_id):
    connection.execute("DELETE FROM talents.request_reports WHERE report_id = %s", (report_id,))
