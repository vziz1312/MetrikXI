"""Commands for the project owner, run on this computer. Nothing here is reachable
from the web: no part of the API can make an admin or hand out a link.

Run from backend/:
    python -m app.cli make_admin ana@example.com
    python -m app.cli reset_link ana@example.com
    python -m app.cli verify_link ana@example.com
Add --database NAME to use another database than metrikxi.
"""

import argparse

from psycopg.rows import dict_row

from app import settings
from app.database import DatabaseNotConfigured, connect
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
    commands = parser.add_subparsers(dest="command", required=True)
    for name, text in [("make_admin", "Make an existing account an admin."),
                       ("reset_link", "Print a password reset link."),
                       ("verify_link", "Print an address confirmation link.")]:
        command = commands.add_parser(name, help=text)
        command.add_argument("email")
        if name.endswith("_link"):
            command.add_argument("--force", action="store_true",
                                 help="Make a link even though a mail server is configured.")
    args = parser.parse_args(argv)

    try:
        with connect(args.database) as connection:
            if args.command == "make_admin":
                print(make_admin(connection, args.email))
            else:
                purpose = "password_reset" if args.command == "reset_link" else "email_verification"
                notice, link = make_link(connection, args.email, purpose, force=args.force)
                print(notice)
                print(link)  # to the screen only: never to a log
    except (CommandError, DatabaseNotConfigured, ValueError) as error:
        raise SystemExit(str(error))


if __name__ == "__main__":
    main()
