"""Commands for the project owner, run on this computer. Nothing here is reachable
from the web: no part of the API can make an admin or hand out a link.

Run from backend/:
    python -m app.cli make_admin ana@example.com
    python -m app.cli reset_link ana@example.com
    python -m app.cli verify_link ana@example.com
    python -m app.cli verify_scout sami@example.com     a scout may search; shows the
                                                        name and asks first
    python -m app.cli unverify_scout sami@example.com
    python -m app.cli disable ana@example.com           close an account
    python -m app.cli enable ana@example.com
    python -m app.cli delete_account ana@example.com    delete it for good; asks first
    python -m app.cli list_reports [--all]              open reports of profiles
    python -m app.cli show_report 7                     one report, in full
    python -m app.cli resolve_report 7 dismissed        or reviewed, or action_taken
    python -m app.cli purge_report 7                    delete a handled report
    python -m app.cli list_requests [ana@example.com]   contact requests, without the messages
    python -m app.cli show_request 12                   one request; never a shared value
    python -m app.cli remove_request 12                 delete it for good; asks first
    python -m app.cli list_request_reports [--all]      open reports of requests
    python -m app.cli show_request_report 3             one report, in full
    python -m app.cli resolve_request_report 3 dismissed
    python -m app.cli purge_request_report 3            delete a handled report
    python -m app.cli list_shadow_xi sami@example.com   a scout's Shadow XI: slots, no names
    python -m app.cli clear_shadow_xi sami@example.com  delete it for good; asks first
    python -m app.cli show_log [ana@example.com]        what was done, and when

Every command first checks that it is aimed at the local development database
(app/dev_guard.py) and refuses otherwise. To run against a real server on purpose,
log in to that server, run the command there with that server's settings, and add
--allow-real-database. You are then asked to type the database name.
Add --database NAME to use another database than metrikxi (refused as well, unless
--allow-real-database is given).
"""

import argparse
import getpass

from psycopg.rows import dict_row

from app import settings
from app.database import DatabaseNotConfigured, connect
from app.dev_guard import Refused, require_dev_database
from app.repositories import accounts, reports_admin, requests_admin, shadow_admin
from app.services import account_deletion, auth, mail_links
from app.talents import (
    age, request_contact_repository, request_rules, shadow_repository, shadow_rules,
)


HANDLED = ("reviewed", "dismissed", "action_taken")
PREVIEW = 70  # characters of a note shown in the list
RECENT = 20  # requests shown by list_requests
ADMIN_KEPT = ("An admin account is not deleted with this tool, so that you cannot lock "
              "yourself out.")


class CommandError(Exception):
    """Something the owner should be told, without a stack trace."""


def find_user(connection, raw_email):
    email = auth.normalize_email(raw_email)
    if not auth.is_valid_email(email):
        raise CommandError("That is not a valid email address.")
    with connection.cursor(row_factory=dict_row) as cursor:
        user = cursor.execute(
            "SELECT user_id, email, role, disabled_at IS NOT NULL AS disabled, "
            "email_verified_at IS NOT NULL AS email_verified "
            "FROM accounts.users WHERE email = %s",
            (email,),
        ).fetchone()
    if user is None:
        raise CommandError("No account has that address.")
    if user["disabled"]:
        raise CommandError("That account is disabled.")
    return user


def make_admin(connection, raw_email):
    """The only place in the program that changes a role. Returns what to tell the owner."""
    user = find_user(connection, raw_email)
    if user["role"] == "admin":
        return f"{user['email']} is already an admin."
    connection.execute(
        "UPDATE accounts.users SET role = 'admin', updated_at = now() WHERE user_id = %s",
        (user["user_id"],),
    )
    return f"{user['email']} is now an admin."


def find_account(connection, raw_email):
    """Like find_user, but a disabled account is found too (to open it again).

    Call inside a transaction: the row stays locked until it ends.
    """
    email = auth.normalize_email(raw_email)
    if not auth.is_valid_email(email):
        raise CommandError("That is not a valid email address.")
    user = accounts.account_for_admin(connection, email)
    if user is None:
        raise CommandError("No account has that address.")
    return user


def _record(connection, action, user, report_id=None, request_id=None, saved_count=None):
    """`user` is the account the action is about, or None for an action about no one."""
    accounts.write_admin_log(connection, action=action,
                             user_id=user and user["user_id"], email=user and user["email"],
                             database=accounts.current_database(connection),
                             report_id=report_id, request_id=request_id,
                             saved_count=saved_count)


def _spelled_out(text):
    """Text a person chose, with anything that could repaint or disguise the screen
    (invisible, control and direction characters) written as its number."""
    return "".join(c if c.isprintable() else f"\\u{ord(c):04x}" for c in text)


def _find_scout(connection, raw_email):
    """Call inside a transaction: the row stays locked until it ends."""
    user = find_account(connection, raw_email)
    if user["role"] != "scout":
        raise CommandError(f"{user['email']} is a {user['role']}, not a scout.")
    return user


def verify_scout(connection, raw_email):
    """Verify a scout, after showing their name and asking for the address again.

    Players read that name with every contact request, and nothing checks it when
    a person signs up: the owner reading it here is the check.
    """
    with connection.transaction():  # nothing stays locked while the owner reads and types
        user = _find_scout(connection, raw_email)
    already = f"{user['email']} is already verified."
    if user["scout_verified"]:
        return already
    print("\n".join([
        f"Account {user['user_id']}: {user['email']}",
        f"  Account:          {'disabled' if user['disabled'] else 'open'}",
        f"  Email confirmed:  {'yes' if user['email_verified'] else 'no'}",
        "  Players will see this name. Check that it is a name, with no phone number,",
        "  address, link or social media handle in it:",
        f"    {_spelled_out(user['display_name'])}",
    ]))
    try:
        typed = input("Type the email address again to verify them: ")
    except EOFError:  # no one there to type it
        typed = ""
    if auth.normalize_email(typed) != user["email"]:
        raise CommandError("That is not the same address. Nothing was changed.")

    with connection.transaction():  # the change and its log line stand or fall together
        current = _find_scout(connection, user["email"])
        # Only the account and the name that were shown.
        if (current["user_id"], current["display_name"]) != (user["user_id"], user["display_name"]):
            raise CommandError("That account changed while you were reading. Nothing was changed.")
        if current["scout_verified"]:
            return already
        accounts.set_scout_verified(connection, current["user_id"], True)
        _record(connection, "verify_scout", current)
    note = "" if current["email_verified"] else (
        " Their email address is not confirmed yet, so they still cannot search.")
    return f"{current['email']} is now verified.{note}"


def unverify_scout(connection, raw_email):
    """Take a scout's verification away, at once and without asking, and log it."""
    with connection.transaction():
        user = _find_scout(connection, raw_email)
        if not user["scout_verified"]:
            return f"{user['email']} is already not verified."
        accounts.set_scout_verified(connection, user["user_id"], False)
        _record(connection, "unverify_scout", user)
    return f"{user['email']} is no longer verified."


def set_disabled(connection, raw_email, disabled):
    """Close or open an account, and log it. Returns what to tell the owner."""
    with connection.transaction():
        user = find_account(connection, raw_email)
        if disabled and user["role"] == "admin":
            raise CommandError("An admin account is not closed with this tool, so that you "
                               "cannot lock yourself out.")
        if user["disabled"] == disabled:
            return f"{user['email']} is already {'disabled' if disabled else 'enabled'}."
        accounts.set_disabled(connection, user["user_id"], disabled)
        if disabled:
            shadow_repository.player_hidden(connection, user_id=user["user_id"])
        _record(connection, "disable" if disabled else "enable", user)
    if disabled:
        return f"{user['email']} is disabled: no log-in, no sessions, no public profile."
    return f"{user['email']} is enabled again. They must log in again."


def _deletion_lines(user, summary):
    """What the owner is about to delete. It holds nothing of what any report says."""
    opened = summary["open_reports"]
    lines = [
        f"Account {user['user_id']}: {user['email']}",
        f"  Role:                {user['role']}",
        f"  Account:             {'disabled' if user['disabled'] else 'open'}",
        f"  Profile:             {summary['profile'] or 'none'}",
        f"  Reports about them:  {summary['reports_about']}, of which {len(opened)} open "
        "(all deleted with the account)",
        f"  Reports they made:   {summary['reports_made']} (kept, without their name)",
    ]
    if user["role"] == "scout" or summary["saved_players"]:
        lines.append(f"  Saved players:       {summary['saved_players']}")
    if opened:
        numbers = ", ".join(str(number) for number in opened)
        lines += [
            f"WARNING: open reports about this account: {numbers}. Deleting erases them, with "
            "their copies of the profile.",
            "To read one first, do not type the address now, and run show_report <number>.",
        ]
    about = [str(number) for number, about_them in summary["request_reports"] if about_them]
    made = [str(number) for number, about_them in summary["request_reports"] if not about_them]
    if about:
        lines.append(f"WARNING: open reports about requests this account sent: {', '.join(about)}. "
                     "Deleting erases them, and the blocks with them.")
    if made:
        lines.append(f"WARNING: open reports this account made about requests: {', '.join(made)}. "
                     "Deleting erases them.")
    if about or made:
        lines.append("To read one first, do not type the address now, and run "
                     "show_request_report <number>.")
    lines.append("This deletes the account for good. It cannot be undone.")
    return lines


def delete_account(connection, raw_email):
    """Delete an account for good, after showing it and asking for the address again."""
    with connection.transaction():  # nothing stays locked while the owner reads and types
        user = find_account(connection, raw_email)
        if user["role"] == "admin":
            raise CommandError(ADMIN_KEPT)
        summary = accounts.deletion_summary(connection, user["user_id"])
        summary["request_reports"] = requests_admin.open_reports_lost(
            connection, user_id=user["user_id"])
        summary["saved_players"] = shadow_admin.saved_count(connection, user["user_id"])
    print("\n".join(_deletion_lines(user, summary)))
    try:
        typed = input("Type the email address again to delete it: ")
    except EOFError:  # no one there to type it
        typed = ""
    if auth.normalize_email(typed) != user["email"]:
        raise CommandError("That is not the same address. Nothing was deleted.")
    try:  # by number: only the account that was shown, whatever happened meanwhile
        deleted = account_deletion.delete_account(connection, user["user_id"])
    except account_deletion.AdminAccount:
        raise CommandError(ADMIN_KEPT)
    if not deleted:
        return "That account was already deleted."
    return (f"{user['email']} is deleted (account {user['user_id']}). The log keeps the number, "
            "not the address.")


def show_log(connection, raw_email=None):
    """The log, newest first, as lines of text."""
    email = None
    if raw_email is not None:
        email = auth.normalize_email(raw_email)
        if not auth.is_valid_email(email):
            raise CommandError("That is not a valid email address.")
    rows = accounts.read_admin_log(connection, email)
    if not rows:
        return ["Nothing has been logged."]
    def who(row):  # a deleted account has a number and no address
        if row["email"]:
            return row["email"]
        return f"account {row['user_id']}" if row["user_id"] else "-"

    return [f"{row['at']:%Y-%m-%d %H:%M:%S %Z}  {row['action']:<15}  {who(row)}  "
            f"({row['database']})"
            + (f"  report {row['report_id']}" if row["report_id"] else "")
            + (f"  request {row['request_id']}" if row.get("request_id") else "")
            + ("" if row.get("saved_count") is None else f"  saved players {row['saved_count']}")
            for row in rows]


def _when(moment):
    return f"{moment:%Y-%m-%d %H:%M %Z}"


def _indented(text):
    """What a person wrote, set in from the margin so no line of it can pass for ours."""
    return [f"    {line}" for line in text.split("\n")]


def list_reports(connection, every=False):
    """Open reports, oldest first, as lines of text. Looking is logged too."""
    with connection.transaction():
        rows = reports_admin.list_reports(connection, every=every)
        _record(connection, "list_reports", None)
    if not rows:
        return ["There are no reports." if every else "There are no open reports."]
    lines = []
    for row in rows:
        note = " ".join(row["note"].split())
        if len(note) > PREVIEW:
            note = note[:PREVIEW] + "…"
        lines.append(f"{row['report_id']:>5}  {_when(row['created_at'])}  {row['status']:<12}  "
                     f"{row['display_name']}  (open on this profile: {row['open_on_profile']})")
        lines.append(f"       {note}")
    return lines


def _find_report(connection, report_id):
    """Call inside a transaction: the report stays locked until it ends."""
    report = None
    if 0 < report_id < 2**63:
        report = reports_admin.get_report(connection, report_id)
    if report is None:
        raise CommandError("No report has that number.")
    return report


def show_report(connection, report_id):
    """Everything about one report. The reporter's address goes to this screen only."""
    with connection.transaction():
        report = _find_report(connection, report_id)
        _record(connection, "show_report", report, report_id)
    state = "disabled" if report["disabled"] else report["profile_status"]
    handled = ("not yet" if report["handled_at"] is None
               else f"{_when(report['handled_at'])} by {report['handled_by']}")
    lines = [
        f"Report {report_id}: {report['status']}",
        f"  Received:         {_when(report['created_at'])}",
        f"  Handled:          {handled}",
        f"  Profile:          /open-talent/{report['public_id']} ({state})",
        f"  Reported account: {report['email']}",
        f"  Reported by:      {report['reporter_email'] or 'an account that was deleted'}",
        "  What they wrote:",
        *_indented(report["note"]),
        "  The profile when it was reported:",
    ]
    copy = report["profile_copy"]
    for name, label in (("display_name", "Name"), ("city", "City"),
                        ("current_club", "Club"), ("bio", "About")):
        if copy.get(name):
            lines += _indented(f"{label}: {copy[name]}")
    lines += [f"    Clip: {url}" for url in copy.get("clips", [])]
    return lines


def resolve_report(connection, report_id, status):
    """Mark a report handled, and log it. It changes nothing about the account."""
    if status not in HANDLED:
        raise CommandError(f"The status must be one of: {', '.join(HANDLED)}.")
    with connection.transaction():
        report = _find_report(connection, report_id)
        if report["status"] == status:
            return f"Report {report_id} is already {status}."
        reports_admin.set_status(connection, report_id, status, getpass.getuser())
        _record(connection, "resolve_report", report, report_id)
    if status == "action_taken" and not report["disabled"]:
        return (f"Report {report_id} is now action_taken. The account is still open: "
                f"to close it, run disable {report['email']}")
    return f"Report {report_id} is now {status}."


def purge_report(connection, report_id):
    """Delete a handled report: its note and its copy of the profile go with it."""
    with connection.transaction():
        report = _find_report(connection, report_id)
        if report["status"] == "open":
            raise CommandError("That report is still open. Resolve it first.")
        reports_admin.delete_report(connection, report_id)
        _record(connection, "purge_report", report, report_id)
    return f"Report {report_id} is deleted, with its copy of the profile."


# --- Contact requests ---------------------------------------------------------


def _scout_of(row):
    """The account a log line is about: the scout's, never the player's."""
    return {"user_id": row["scout_user_id"], "email": row["scout_email"]}


def _scout_lines(row):
    state = "disabled" if row["scout_disabled"] else (
        "verified" if row["scout_verified"] else "not verified")
    return [f"  Scout:    account {row['scout_user_id']}, {row['scout_email']} ({state})",
            f"            name: {_spelled_out(row['scout_name'])}"]


def list_requests(connection, raw_email=None):
    """Counts by status and the newest requests, without what was written."""
    with connection.transaction():
        user = None if raw_email is None else find_account(connection, raw_email)
        account = user and user["user_id"]
        counts = requests_admin.status_counts(connection, account_id=account)
        rows = requests_admin.recent(connection, account_id=account, limit=RECENT)
        # A player's address is never written to the log.
        _record(connection, "list_requests", user if user and user["role"] == "scout" else None)
    if not rows:
        return ["There are no requests."]
    lines = ["  ".join(f"{name}: {counts.get(name, 0)}"
                       for name in ("pending", "accepted", "declined", "expired"))]
    lines += [
        f"{row['request_id']:>5}  {_when(row['created_at'])}  {row['status']:<9}  "
        f"{row['reason']:<11}  scout {row['scout_user_id']}  player {row['talent_user_id']}"
        + ("  REPORTED" if row["blocked"] else "")
        for row in rows
    ]
    if sum(counts.values()) > len(rows):
        lines.append(f"Only the newest {len(rows)} are shown.")
    return lines


def _find_request(connection, request_id):
    """Call inside a transaction: the request stays locked until it ends."""
    request = None
    if 0 < request_id < 2**63:
        request = requests_admin.get_request(connection, request_id)
    if request is None:
        raise CommandError("No request has that number.")
    return request


def _request_lines(connection, request):
    """One request on the screen. Of a shared contact, only its kinds."""
    kinds = request_contact_repository.shared_kinds(connection, request_id=request["request_id"])
    answered = "not yet" if request["decided_at"] is None else _when(request["decided_at"])
    return [
        f"Request {request['request_id']}: {request['status']}"
        + (" (reported: the scout is blocked)" if request["blocked"] else ""),
        *_scout_lines(request),
        f"  Player:   account {request['talent_user_id']}, {request['talent_email']}",
        f"  Sent:     {_when(request['created_at'])}",
        f"  Answered: {answered}",
        f"  Reason:   {request['reason']}",
        f"  Shared:   {', '.join(kinds) if kinds else 'nothing'}",
        f"  Open reports: {request['open_reports']}",
    ]


def show_request(connection, request_id):
    """Both accounts, the state, the message and the kinds shared. Logged."""
    with connection.transaction():
        request = _find_request(connection, request_id)
        lines = _request_lines(connection, request)
        _record(connection, "show_request", _scout_of(request), request_id=request_id)
    return lines + ["  What the scout wrote:", *_indented(request["note"])]


def remove_request(connection, request_id):
    """Delete one request with what was shared and its reports, after showing it
    and asking for the scout's address."""
    with connection.transaction():  # nothing stays locked while the owner reads and types
        request = _find_request(connection, request_id)
        lines = _request_lines(connection, request)
    wait = request_rules.WAIT_AFTER_DECLINE
    if request["blocked"]:
        lines.append("WARNING: deleting it lifts the block: this scout could ask this player "
                     "again.")
    elif request["status"] == "declined":
        lines.append(f"WARNING: deleting it lifts the {wait.days} day wait after a Decline.")
    if request["open_reports"]:
        lines.append("WARNING: its open reports are erased with it.")
    lines.append("This deletes the request for good. It cannot be undone.")
    print("\n".join(lines))
    try:
        typed = input("Type the scout's email address to delete it: ")
    except EOFError:  # no one there to type it
        typed = ""
    if auth.normalize_email(typed) != request["scout_email"]:
        raise CommandError("That is not the scout's address. Nothing was deleted.")
    with connection.transaction():
        current = requests_admin.get_request(connection, request_id)
        if current is None:  # numbers are never used twice
            return "That request was already deleted."
        requests_admin.delete_request(connection, request_id)
        _record(connection, "remove_request", _scout_of(current), request_id=request_id)
    return f"Request {request_id} is deleted, with what was shared and its reports."


def list_request_reports(connection, every=False):
    """Open reports of requests, oldest first, as lines of text. Looking is logged."""
    with connection.transaction():
        rows = requests_admin.list_reports(connection, every=every)
        _record(connection, "list_request_reports", None)
    if not rows:
        return ["There are no reports." if every else "There are no open reports."]
    lines = []
    for row in rows:
        note = " ".join(row["note"].split())
        if len(note) > PREVIEW:
            note = note[:PREVIEW] + "…"
        lines.append(f"{row['report_id']:>5}  {_when(row['created_at'])}  {row['status']:<12}  "
                     f"request {row['request_id']}  scout {row['scout_user_id']}")
        lines.append(f"       {note}")
    return lines


def _find_request_report(connection, report_id):
    """Call inside a transaction: the report stays locked until it ends."""
    report = None
    if 0 < report_id < 2**63:
        report = requests_admin.get_report(connection, report_id)
    if report is None:
        raise CommandError("No report has that number.")
    return report


def _record_report(connection, action, report):
    _record(connection, action, _scout_of(report), report_id=report["report_id"],
            request_id=report["request_id"])


def show_request_report(connection, report_id):
    """Everything about one report. The player's address goes to this screen only."""
    with connection.transaction():
        report = _find_request_report(connection, report_id)
        _record_report(connection, "show_request_report", report)
    handled = ("not yet" if report["handled_at"] is None
               else f"{_when(report['handled_at'])} by {report['handled_by']}")
    return [
        f"Request report {report_id}: {report['status']}",
        f"  Received: {_when(report['created_at'])}",
        f"  Handled:  {handled}",
        f"  Request:  {report['request_id']}, {report['reason']}, sent "
        f"{_when(report['sent_at'])}",
        *_scout_lines(report),
        f"  Reported by: {report['reporter_email']}",
        "  What they wrote:",
        *_indented(report["note"]),
        "  What the scout had sent:",
        *_indented(report["message"]),
    ]


def resolve_request_report(connection, report_id, status):
    """Mark a report handled, and log it. It changes nothing about the scout or the block."""
    if status not in HANDLED:
        raise CommandError(f"The status must be one of: {', '.join(HANDLED)}.")
    with connection.transaction():
        report = _find_request_report(connection, report_id)
        if report["status"] == status:
            return f"Report {report_id} is already {status}."
        requests_admin.set_report_status(connection, report_id, status, getpass.getuser())
        _record_report(connection, "resolve_request_report", report)
    if status == "action_taken" and not report["scout_disabled"]:
        return (f"Report {report_id} is now action_taken. To act on the account, run "
                f"unverify_scout or disable {report['scout_email']}")
    return f"Report {report_id} is now {status}."


def purge_request_report(connection, report_id):
    """Delete a handled report. The request stays declined and the block stays."""
    with connection.transaction():
        report = _find_request_report(connection, report_id)
        if report["status"] == "open":
            raise CommandError("That report is still open. Resolve it first.")
        requests_admin.delete_report(connection, report_id)
        _record_report(connection, "purge_request_report", report)
    return f"Report {report_id} is deleted. The request and the block stay."


# --- Shadow XI ----------------------------------------------------------------


def _require_shadow_tables(connection):
    if not shadow_admin.has_tables(connection):
        raise CommandError("This database has no Shadow XI tables yet. Run "
                           "python -m app.migrations first.")


def list_shadow_xi(connection, raw_email):
    """A scout's formation and saved players, without a name among them. Logged."""
    _require_shadow_tables(connection)
    born_by = age.latest_birth_date(age.ADULT_AGE, age.today())
    with connection.transaction():
        user = _find_scout(connection, raw_email)
        formation = shadow_admin.formation(connection, user["user_id"])
        rows = shadow_admin.saved(connection, user["user_id"], born_by=born_by)
        _record(connection, "show_shadow_xi", user, saved_count=len(rows))

    formation = formation or shadow_rules.DEFAULT_FORMATION
    order = {slot: number for number, slot in enumerate(shadow_rules.FORMATIONS[formation])}
    # The pitch first, from the goal; then the rest, still latest saved first.
    rows.sort(key=lambda row: order.get(row["slot"], len(order)))
    lines = [
        f"Account {user['user_id']}: {user['email']}",
        f"  Formation:     {formation}",
        f"  Saved players: {len(rows)}",
    ]
    lines += [
        f"    {row['slot'] or 'unplaced':<8}  {row['public_id']}  saved {row['created_at']:%Y-%m-%d}"
        + ("" if row["visible"] else "  (hidden from the scout)")
        for row in rows
    ]
    return lines


def clear_shadow_xi(connection, raw_email):
    """Delete a scout's formation and saved players, after asking for the address again."""
    _require_shadow_tables(connection)
    with connection.transaction():  # nothing stays locked while the owner reads and types
        user = _find_scout(connection, raw_email)
        formation = shadow_admin.formation(connection, user["user_id"])
        count = shadow_admin.saved_count(connection, user["user_id"])
    nothing = f"{user['email']} has no Shadow XI. Nothing was changed."
    if formation is None and not count:
        return nothing
    print("\n".join([
        f"Account {user['user_id']}: {user['email']}",
        f"  Formation:     {formation or shadow_rules.DEFAULT_FORMATION}",
        f"  Saved players: {count}",
        "This deletes their formation and saved players for good. It cannot be undone.",
    ]))
    try:
        typed = input("Type the email address again to clear it: ")
    except EOFError:  # no one there to type it
        typed = ""
    if auth.normalize_email(typed) != user["email"]:
        raise CommandError("That is not the same address. Nothing was changed.")

    with connection.transaction():  # the change and its log line stand or fall together
        current = _find_scout(connection, user["email"])
        if current["user_id"] != user["user_id"]:
            raise CommandError("That account changed while you were reading. Nothing was changed.")
        had_formation = shadow_admin.formation(connection, current["user_id"]) is not None
        deleted = shadow_admin.delete_all(connection, current["user_id"])
        if not deleted and not had_formation:
            return nothing
        _record(connection, "clear_shadow_xi", current, saved_count=deleted)
    return f"The Shadow XI of {current['email']} is cleared. Saved players removed: {deleted}."


def confirm_real_database(connection):
    """For --allow-real-database: make the owner type the name of what they are changing."""
    name = accounts.current_database(connection)
    typed = input(f"This is not the local development database: it is '{name}'. "
                  "Type its name to go on: ")
    if typed.strip() != name:
        raise CommandError("That is not its name. Nothing was done.")


def make_link(connection, raw_email, purpose, *, force=False):
    """A one-time link for this person, for when email cannot be used. Returns (notice, link).

    The link is a secret, like a password: whoever has it can use it. It is
    returned to be printed on this computer's screen and nowhere else.
    """
    if settings.mail_configured() and not force:
        raise CommandError(
            "A mail server is configured, so people can get their links by email. "
            "Use --force only if you must make one by hand."
        )
    user = find_user(connection, raw_email)
    if purpose == "email_verification" and user["email_verified"]:
        raise CommandError("That address is already confirmed. No link is needed.")
    link = mail_links.create_link(connection, user_id=user["user_id"], purpose=purpose)
    minutes = int(auth.EMAIL_TOKEN_LIFETIME.total_seconds() // 60)
    notice = (
        f"One-time link for {user['email']}. It works once and lasts {minutes} minutes. "
        "Treat it like a password: send it only to that person, by a private route."
    )
    return notice, link


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__.split("\n")[0])
    parser.add_argument("--database", default="metrikxi")
    parser.add_argument("--allow-real-database", action="store_true",
                        help="Skip the check for the local development database "
                             "(you will be asked to type the database name).")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, text in [("make_admin", "Make an existing account an admin."),
                       ("reset_link", "Print a password reset link."),
                       ("verify_link", "Print an address confirmation link.")]:
        command = commands.add_parser(name, help=text)
        command.add_argument("email")
        if name.endswith("_link"):
            command.add_argument("--force", action="store_true",
                                 help="Make a link even though a mail server is configured.")
    for name, text in [("verify_scout", "Let a scout search and open profiles. Asks first."),
                       ("unverify_scout", "Take that away again."),
                       ("disable", "Close an account: no log-in, no public profile."),
                       ("enable", "Open a closed account again."),
                       ("delete_account", "Delete an account for good. Asks first.")]:
        commands.add_parser(name, help=text).add_argument("email")
    commands.add_parser("list_reports", help="Open reports of profiles.").add_argument(
        "--all", action="store_true", help="The handled reports too.")
    for name, text in [("show_report", "One report, in full."),
                       ("resolve_report", "Mark a report handled."),
                       ("purge_report", "Delete a handled report and its copy of the profile.")]:
        command = commands.add_parser(name, help=text)
        command.add_argument("report_id", type=int)
        if name == "resolve_report":
            command.add_argument("status", choices=HANDLED)
    commands.add_parser("list_requests", help="Contact requests.").add_argument(
        "email", nargs="?")
    for name, text in [("show_request", "One contact request."),
                       ("remove_request", "Delete a contact request for good. Asks first.")]:
        commands.add_parser(name, help=text).add_argument("request_id", type=int)
    commands.add_parser("list_request_reports", help="Open reports of requests.").add_argument(
        "--all", action="store_true", help="The handled reports too.")
    for name, text in [("show_request_report", "One report of a request, in full."),
                       ("resolve_request_report", "Mark it handled."),
                       ("purge_request_report", "Delete a handled report of a request.")]:
        command = commands.add_parser(name, help=text)
        command.add_argument("report_id", type=int)
        if name == "resolve_request_report":
            command.add_argument("status", choices=HANDLED)
    for name, text in [("list_shadow_xi", "A scout's Shadow XI, without names."),
                       ("clear_shadow_xi", "Delete a scout's Shadow XI for good. Asks first.")]:
        commands.add_parser(name, help=text).add_argument("email")
    commands.add_parser("show_log", help="What was done with this tool.").add_argument(
        "email", nargs="?")
    args = parser.parse_args(argv)

    try:
        with connect(args.database) as connection:
            # Before anything is read or written, whatever the command.
            if args.allow_real_database:
                confirm_real_database(connection)
            else:
                require_dev_database(connection)
            if args.command == "make_admin":
                print(make_admin(connection, args.email))
            elif args.command == "verify_scout":
                print(verify_scout(connection, args.email))
            elif args.command == "unverify_scout":
                print(unverify_scout(connection, args.email))
            elif args.command in ("disable", "enable"):
                print(set_disabled(connection, args.email, args.command == "disable"))
            elif args.command == "delete_account":
                print(delete_account(connection, args.email))
            elif args.command == "list_reports":
                print("\n".join(list_reports(connection, args.all)))
            elif args.command == "show_report":
                print("\n".join(show_report(connection, args.report_id)))
            elif args.command == "resolve_report":
                print(resolve_report(connection, args.report_id, args.status))
            elif args.command == "purge_report":
                print(purge_report(connection, args.report_id))
            elif args.command == "list_requests":
                print("\n".join(list_requests(connection, args.email)))
            elif args.command == "show_request":
                print("\n".join(show_request(connection, args.request_id)))
            elif args.command == "remove_request":
                print(remove_request(connection, args.request_id))
            elif args.command == "list_request_reports":
                print("\n".join(list_request_reports(connection, args.all)))
            elif args.command == "show_request_report":
                print("\n".join(show_request_report(connection, args.report_id)))
            elif args.command == "resolve_request_report":
                print(resolve_request_report(connection, args.report_id, args.status))
            elif args.command == "purge_request_report":
                print(purge_request_report(connection, args.report_id))
            elif args.command == "list_shadow_xi":
                print("\n".join(list_shadow_xi(connection, args.email)))
            elif args.command == "clear_shadow_xi":
                print(clear_shadow_xi(connection, args.email))
            elif args.command == "show_log":
                print("\n".join(show_log(connection, args.email)))
            else:
                purpose = "password_reset" if args.command == "reset_link" else "email_verification"
                notice, link = make_link(connection, args.email, purpose, force=args.force)
                print(notice)
                print(link)  # to the screen only: never to a log
    except (CommandError, Refused, DatabaseNotConfigured, ValueError) as error:
        raise SystemExit(str(error))


if __name__ == "__main__":
    main()
