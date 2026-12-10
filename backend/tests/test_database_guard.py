"""The guard in conftest.py: no test can open any database but metrikxi_test."""

import psycopg
import pytest
from auth_helpers import new_browser

from app import database


@pytest.mark.parametrize("name", ["metrikxi", "postgres", "metrikxi_test_copy"])
def test_the_apps_own_connect_is_stopped(database_guard, name):
    with pytest.raises(RuntimeError, match="only open metrikxi_test"):
        database.connect(name)

    assert database_guard == [name]
    database_guard.clear()  # expected here: anywhere else this fails the test


@pytest.mark.parametrize("arguments, options", [
    (("dbname=metrikxi",), {}),
    (("postgresql://localhost/metrikxi",), {}),
    ((), {}),  # no name: the server would pick one
])
def test_every_way_of_connecting_is_stopped(database_guard, arguments, options):
    for connect in (psycopg.connect, psycopg.Connection.connect):
        with pytest.raises(RuntimeError, match="only open metrikxi_test"):
            connect(*arguments, **options)

    database_guard.clear()


def test_a_request_that_was_not_redirected_is_caught(database_guard):
    # No client fixture, so the API still points at the real database.
    with pytest.raises(RuntimeError, match="only open metrikxi_test"):
        new_browser().get("/talents/00000000-0000-4000-8000-000000000000")

    assert database_guard == [database.DATABASE]
    database_guard.clear()
