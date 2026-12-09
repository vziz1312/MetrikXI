"""The check that a command is aimed at the local development database.

Used by scripts/seed_dev.py (which has no way round it) and by app/cli.py (which
has one, spelled out in that file). It looks at the connection that is really
open, not at the name we meant to open.
"""

from urllib.parse import urlsplit

from app import database, settings

LOCAL_ADDRESSES = ("127.0.0.1", "::1")


class Refused(Exception):
    """This does not look like the local development database."""


def check_target(*, host, hostaddr, port, dbname, current_database, app_url):
    """Raise Refused unless every sign says: the dev database on this computer."""
    problems = []
    if host not in settings.LOCAL_HOSTS or hostaddr not in LOCAL_ADDRESSES:
        problems.append(f"the database server is not this computer ({host})")
    if port != database.PORT:
        problems.append(f"the port is {port}, not {database.PORT}")
    if (dbname, current_database) != (database.DATABASE, database.DATABASE):
        problems.append(f"the database is {current_database}, not {database.DATABASE}")
    # A real server can also reach its database as "localhost". Its web address cannot be local.
    if urlsplit(app_url).hostname not in settings.LOCAL_HOSTS:
        problems.append("APP_BASE_URL is not a local address, so this looks like a real site")
    if problems:
        raise Refused("Refusing to run: " + "; ".join(problems) + ".")


def require_dev_database(connection):
    """Asked of the open connection itself, not of what we meant to open."""
    info = connection.info
    check_target(
        host=info.host,
        hostaddr=info.hostaddr,
        port=info.port,
        dbname=info.dbname,
        current_database=connection.execute("SELECT current_database()").fetchone()[0],
        app_url=settings.app_base_url(),
    )
