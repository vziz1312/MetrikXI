"""Commands for the project owner, run on this computer. Nothing here is reachable
from the web: no part of the API can make an admin or hand out a link.

Run from backend/:
    python -m app.cli make_admin ana@example.com
    python -m app.cli reset_link ana@example.com
    python -m app.cli verify_link ana@example.com
    python -m app.cli verify_scout sami@example.com     a scout may search
    python -m app.cli unverify_scout sami@example.com
    python -m app.cli disable ana@example.com           close an account
    python -m app.cli enable ana@example.com
    python -m app.cli show_log [ana@example.com]        what was done, and when

Every command first checks that it is aimed at the local development database
(app/dev_guard.py) and refuses otherwise. To run against a real server on purpose,
log in to that server, run the command there with that server's settings, and add
--allow-real-database. You are then asked to type the database name.
Add --database NAME to use another database than metrikxi (refused as well, unless
--allow-real-database is given).
"""

import argparse

from psycopg.rows import dict_row

from app import settings
from app.database import DatabaseNotConfigured, connect
from app.dev_guard import Refused, require_dev_database
from app.repositories import accounts
from app.services import auth, mail_links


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


def _current_database(connection):
    return connection.execute("SELECT current_database()").fetchone()[0]


def _record(connection, action, user):
    accounts.write_admin_log(connection, action=action, user_id=user["user_id"],
                             email=user["email"], database=_current_database(connection))


def set_scout_verified(connection, raw_email, verified):
    """Verify or un-verify a scout, and log it. Returns what to tell the owner."""
    with connection.transaction():  # the change and its log line stand or fall together
        user = find_account(connection, raw_email)
        if user["role"] != "scout":
            raise CommandError(f"{user['email']} is a {user['role']}, not a scout.")
        if user["scout_verified"] == verified:
            return f"{user['email']} is already {'verified' if verified else 'not verified'}."
        accounts.set_scout_verified(connection, user["user_id"], verified)
        _record(connection, "verify_scout" if verified else "unverify_scout", user)
    if not verified:
        return f"{user['email']} is no longer verified."
    note = "" if user["email_verified"] else (
        " Their email address is not confirmed yet, so they still cannot search.")
    return f"{user['email']} is now verified.{note}"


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
        _record(connection, "disable" if disabled else "enable", user)
    if disabled:
        return f"{user['email']} is disabled: no log-in, no sessions, no public profile."
    return f"{user['email']} is enabled again. They must log in again."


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
    return [f"{row['at']:%Y-%m-%d %H:%M:%S %Z}  {row['action']:<15}  {row['email']}  "
            f"({row['database']})" for row in rows]


def confirm_real_database(connection):
    """For --allow-real-database: make the owner type the name of what they are changing."""
    name = _current_database(connection)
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
    for name, text in [("verify_scout", "Let a scout search and open profiles."),
                       ("unverify_scout", "Take that away again."),
                       ("disable", "Close an account: no log-in, no public profile."),
                       ("enable", "Open a closed account again.")]:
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
            elif args.command in ("verify_scout", "unverify_scout"):
                print(set_scout_verified(connection, args.email, args.command == "verify_scout"))
            elif args.command in ("disable", "enable"):
                print(set_disabled(connection, args.email, args.command == "disable"))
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
