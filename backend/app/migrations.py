"""Apply the numbered SQL files in backend/db/migrations, once each, in order.

Run from backend/:  python -m app.migrations
To use another database:  python -m app.migrations --database NAME
"""

import argparse
import hashlib
import re
from pathlib import Path

from app.database import BACKEND, DatabaseNotConfigured, connect

MIGRATIONS = BACKEND / "db" / "migrations"
FILE_NAME = re.compile(r"\d{3}_[a-z0-9_]+\.sql")
LOCK = "SELECT pg_advisory_xact_lock(hashtext('metrikxi_migrations'))"
CREATE_LOG = """
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version    text PRIMARY KEY,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
    )
"""


def checksum(path):
    """Line endings are ignored, so Windows and Linux checkouts agree."""
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def run_migrations(connection, directory=MIGRATIONS):
    """Apply each new file in its own transaction. Returns the names applied."""
    files = sorted(p for p in directory.iterdir() if FILE_NAME.fullmatch(p.name))
    numbers = [p.name[:3] for p in files]
    if len(set(numbers)) != len(numbers):
        raise RuntimeError("Two migration files have the same number.")

    applied = []
    for path in files:
        with connection.transaction():  # the file and its log row stand or fall together
            connection.execute(LOCK)  # two runners cannot apply the same file
            connection.execute(CREATE_LOG)
            row = connection.execute(
                "SELECT checksum FROM schema_migrations WHERE version = %s", (path.name,)
            ).fetchone()
            if row is None:
                connection.execute(path.read_text(encoding="utf-8"))
                connection.execute(
                    "INSERT INTO schema_migrations (version, checksum) VALUES (%s, %s)",
                    (path.name, checksum(path)),
                )
                applied.append(path.name)
            elif row[0] != checksum(path):
                raise RuntimeError(
                    f"{path.name} was changed after it was applied. Add a new numbered file."
                )
    return applied


def main():
    parser = argparse.ArgumentParser(description="Apply the database migrations.")
    parser.add_argument("--database", default="metrikxi")
    args = parser.parse_args()
    try:
        database = connect(args.database)
    except DatabaseNotConfigured as error:
        raise SystemExit(str(error))
    with database as connection:
        applied = run_migrations(connection)
    print(f"Database: {args.database}")
    print("Applied: " + (", ".join(applied) if applied else "nothing new"))


if __name__ == "__main__":
    main()
