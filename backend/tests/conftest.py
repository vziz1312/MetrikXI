"""Shared by the database tests: they may only touch metrikxi_test."""

from datetime import datetime, timedelta, timezone

import auth_helpers
import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict

from app import database, migrations
from app.database import connect
from app.main import app
from app.services import auth as auth_service
from app.services import mailer, passwords, rate_limit
from importer import import_data

TEST_DATABASE = "metrikxi_test"

# --- The guard: no test can open any other database --------------------------
#
# Every connection, from a test or from the app's own code, goes through psycopg.
# It is wrapped here, once, before any test runs. A test that forgets to point
# the API at metrikxi_test is stopped before anything reaches the real database.

REFUSED = []  # the databases the current test was stopped from opening


def _only_the_test_database(real_connect):
    def connect_if_test(conninfo="", **options):
        named = {"dbname": options["dbname"]} if "dbname" in options else {}
        name = conninfo_to_dict(conninfo, **named).get("dbname")
        if name != TEST_DATABASE:
            REFUSED.append(name)
            raise RuntimeError(f"Tests may only open {TEST_DATABASE}, not '{name}'.")
        return real_connect(conninfo, **options)

    return connect_if_test


psycopg.connect = _only_the_test_database(psycopg.connect)
psycopg.Connection.connect = _only_the_test_database(psycopg.Connection.connect)
psycopg.AsyncConnection.connect = _only_the_test_database(psycopg.AsyncConnection.connect)


@pytest.fixture(autouse=True)
def database_guard():
    """Fails the test even if the app caught the refusal and answered normally."""
    REFUSED.clear()
    yield REFUSED
    if REFUSED:
        pytest.fail(
            f"This test tried to open {REFUSED}. Use the db or client fixture.", pytrace=False
        )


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
    """db, with no accounts or talents schema and no migration log."""
    db.execute("DROP SCHEMA IF EXISTS talents CASCADE")  # before accounts: it points at it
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


@pytest.fixture
def mailbox():
    """Where the API's emails go during a test. Nothing is ever really sent."""
    return mailer.MemorySender()


@pytest.fixture
def client(migrated, monkeypatch, mailbox):
    """A browser talking to the API, with the account tables in metrikxi_test."""
    monkeypatch.setenv("COOKIE_SECURE", "false")  # the test client talks plain http
    monkeypatch.setenv("ALLOWED_ORIGINS", auth_helpers.ORIGIN)
    monkeypatch.setenv("APP_BASE_URL", "http://localhost:4200")
    monkeypatch.setenv("TRUSTED_PROXIES", "")  # an empty value beats anything in backend/.env
    monkeypatch.setattr(auth_service, "today", lambda: auth_helpers.TODAY)

    def test_connection():
        with connect(TEST_DATABASE) as connection:
            require_test_database(connection)
            yield connection

    def test_read_connection():
        with connect(TEST_DATABASE, options="-c default_transaction_read_only=on") as connection:
            require_test_database(connection)
            yield connection

    app.dependency_overrides[database.get_write_connection] = test_connection
    app.dependency_overrides[database.get_connection] = test_read_connection
    app.dependency_overrides[mailer.get_sender] = lambda: mailbox
    yield auth_helpers.new_browser()
    app.dependency_overrides.clear()


class Clock:
    """A clock the test moves by hand. Starts at the beginning of a rate limit window."""

    def __init__(self, moment=None):
        self.moment = moment or datetime(2030, 6, 15, 12, 0, 0, tzinfo=timezone.utc)

    def advance(self, **how_much):
        self.moment += timedelta(**how_much)

    def __call__(self):
        return self.moment


NOON = Clock().moment


@pytest.fixture
def clock(monkeypatch):
    """Replaces the rate limiter's clock. The database's own clock is not touched."""
    fake = Clock()
    monkeypatch.setattr(rate_limit, "now", fake)
    return fake
