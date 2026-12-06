"""Shared by the database tests: they may only touch metrikxi_test."""

import pytest

from app import migrations
from app.database import connect
from app.services import passwords
from importer import import_data

TEST_DATABASE = "metrikxi_test"


def require_test_database(connection):
    """Refuse to go on unless we are connected to the test database."""
    name = connection.execute("SELECT current_database()").fetchone()[0]
    if name != TEST_DATABASE:
        raise RuntimeError(f"Refusing to run tests against database '{name}'.")


def reset_pro_tables(connection):
    """Recreate the empty Pro tables. The accounts schema is not touched."""
    require_test_database(connection)  # before anything is dropped
    connection.execute(
        "DROP TABLE IF EXISTS import_runs, player_stats, appearances, games, "
        "players, clubs, competitions CASCADE"
    )
    import_data.apply_schema(connection)


@pytest.fixture
def db():
    """A connection to freshly created, empty tables in metrikxi_test."""
    with connect(TEST_DATABASE) as connection:
        reset_pro_tables(connection)
        yield connection


@pytest.fixture
def unmigrated(db):
    """db, with no accounts schema and no migration log."""
    db.execute("DROP SCHEMA IF EXISTS accounts CASCADE")
    db.execute("DROP TABLE IF EXISTS schema_migrations")
    return db


@pytest.fixture
def migrated(unmigrated):
    """db, with the migrations applied and empty accounts tables."""
    migrations.run_migrations(unmigrated)
    return unmigrated


class CountingHasher:
    """Wraps the real password hasher and counts how often it is asked to check a hash."""

    def __init__(self, real):
        self.real = real
        self.checks = 0

    def verify(self, *arguments):
        self.checks += 1
        return self.real.verify(*arguments)

    def __getattr__(self, name):
        return getattr(self.real, name)


@pytest.fixture
def counting(monkeypatch):
    """Counts the hash checks the password code makes during a test."""
    spy = CountingHasher(passwords._hasher)
    monkeypatch.setattr(passwords, "_hasher", spy)
    return spy
