"""Shared by the database tests: they may only touch metrikxi_test."""

import pytest

from app.database import connect
from importer import import_data

TEST_DATABASE = "metrikxi_test"


def require_test_database(connection):
    """Refuse to go on unless we are connected to the test database."""
    name = connection.execute("SELECT current_database()").fetchone()[0]
    if name != TEST_DATABASE:
        raise RuntimeError(f"Refusing to run tests against database '{name}'.")


@pytest.fixture
def db():
    """A connection to freshly created, empty tables in metrikxi_test."""
    with connect(TEST_DATABASE) as connection:
        require_test_database(connection)  # before anything is dropped
        connection.execute(
            "DROP TABLE IF EXISTS import_runs, player_stats, appearances, games, "
            "players, clubs, competitions CASCADE"
        )
        import_data.apply_schema(connection)
        yield connection
