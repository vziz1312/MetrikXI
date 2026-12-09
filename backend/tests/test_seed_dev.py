"""The development seed script. Every person here is invented.

These run only against metrikxi_test. The script's guard refuses that database
too, so the tests of what it writes call its functions, or replace the guard.
"""

from contextlib import contextmanager

import pytest
from auth_helpers import add_user, count, log_in, new_browser
from conftest import TEST_DATABASE, require_test_database
from talent_helpers import make_talent

from app import database
from app.services import passwords
from scripts import seed_dev

DEV = {
    "host": "127.0.0.1", "hostaddr": "127.0.0.1", "port": 5433, "dbname": "metrikxi",
    "current_database": "metrikxi", "app_url": "http://localhost:4200",
}


@pytest.fixture
def tool(migrated, monkeypatch):
    """Points the script's connection at metrikxi_test. The guard stays as it is."""
    asked = []

    @contextmanager
    def test_connection(name):
        asked.append(name)
        with database.connect(TEST_DATABASE) as connection:
            require_test_database(connection)
            yield connection

    monkeypatch.setattr(seed_dev, "connect", test_connection)
    monkeypatch.setenv("APP_BASE_URL", "http://localhost:4200")

    def run(*arguments):
        seed_dev.main(list(arguments))

    run.asked = asked
    return run


def emails(db):
    return {row[0] for row in db.execute("SELECT email FROM accounts.users")}


def one(db, query, *values):
    return db.execute(query, values).fetchone()[0]


def totals(db):
    return [one(db, f"SELECT count(*) FROM {table}") for table in (
        "accounts.users", "talents.profiles", "talents.clip_links", "talents.signals")]


# --- The guard ---------------------------------------------------------------


def test_the_local_dev_database_is_accepted():
    seed_dev.check_target(**DEV)
    seed_dev.check_target(**{**DEV, "host": "localhost", "hostaddr": "::1"})


@pytest.mark.parametrize("change", [
    {"dbname": "metrikxi_test", "current_database": "metrikxi_test"},
    {"current_database": "something_else"},
    {"dbname": "production"},
    {"host": "db.example.com"},
    {"hostaddr": "203.0.113.9"},  # "localhost" by name, sent somewhere else
    {"port": 5432},
    {"app_url": "https://metrikxi.example"},
])
def test_anything_else_is_refused(change):
    with pytest.raises(seed_dev.Refused, match="Refusing to run"):
        seed_dev.check_target(**{**DEV, **change})


def test_the_guard_reads_the_open_connection(db):
    with pytest.raises(seed_dev.Refused, match="metrikxi_test, not metrikxi"):
        seed_dev.require_dev_database(db)


@pytest.mark.parametrize("arguments", [(), ("--remove",)])
def test_the_command_refuses_a_wrong_database_and_changes_nothing(tool, db, arguments):
    add_user(db, "seed.scout@example.com", "scout", name="Sami Scout (fictional)")

    with pytest.raises(SystemExit, match="Refusing to run"):
        tool(*arguments)

    assert tool.asked == ["metrikxi"]  # it always asks for the dev database
    assert emails(db) == {"seed.scout@example.com"}


def test_there_is_no_way_to_name_another_database():
    for arguments in (["--database", "x"], ["--force"]):
        with pytest.raises(SystemExit) as stopped:
            seed_dev.main(arguments)
        assert stopped.value.code == 2


# --- What it makes -----------------------------------------------------------


def test_everyone_is_clearly_fictional_and_at_example_com():
    assert len(seed_dev.PEOPLE) == 38
    addresses = [person.email for person in seed_dev.PEOPLE]
    assert len(set(addresses)) == len(addresses)
    for person in seed_dev.PEOPLE:
        assert person.email.startswith("seed.") and person.email.endswith("@example.com")
        assert person.name.endswith(" (fictional)")
        assert person.age >= 18
        if person.profile:
            assert person.profile["display_name"] == person.name
    assert passwords.password_problem(seed_dev.DEV_PASSWORD) is None


def test_it_makes_what_the_filters_and_visibility_rules_need(client, db):
    made, taken = seed_dev.seed(db)

    assert (made, taken) == (38, [])
    published = "FROM talents.profiles WHERE status = 'published'"
    assert one(db, f"SELECT count(*) {published}") > 24  # a second page
    assert one(db, "SELECT count(*) FROM talents.profiles WHERE status = 'draft'") >= 3
    assert one(db, f"SELECT count(*) {published} AND NOT public_link") >= 3
    assert one(db, f"SELECT count(DISTINCT position) {published}") >= 10
    assert one(db, f"SELECT count(DISTINCT strong_foot) {published}") == 3
    assert one(db, f"SELECT count(DISTINCT country) {published}") >= 5
    assert one(db, f"SELECT count(*) {published} AND country = 'TN'") > 15
    assert one(db, f"SELECT count(*) {published} AND pace IS NULL") >= 3
    assert one(db, "SELECT count(*) FROM talents.profiles p WHERE NOT EXISTS "
                   "(SELECT 1 FROM talents.clip_links c WHERE c.profile_id = p.profile_id)") >= 5


def test_it_makes_every_signal_choice(migrated, db):
    seed_dev.seed(db)

    chosen = {row[0] for row in db.execute("SELECT status FROM talents.signals")}
    assert chosen == {"trials", "abroad", "not", None}
    assert one(db, "SELECT count(*) FROM talents.signals "
                   "WHERE available_from < date_trunc('month', now())") == 0


def test_the_four_logins_work_as_described(client, db):
    seed_dev.seed(db)

    def browser(who):
        signed_in = new_browser()
        response = log_in(signed_in, f"seed.{who}@example.com", seed_dev.DEV_PASSWORD)
        assert response.status_code == 200, who
        return signed_in, response.json()

    scout, me = browser("scout")
    assert (me["role"], me["email_verified"]) == ("scout", True)
    first = scout.get("/talents").json()
    assert first["has_next"] is True
    assert first["items"][0]["display_name"] == "Yassine Testani (fictional)"

    # The scouts: one verified, one waiting, one whose email is not confirmed.
    assert (me["scout_verified"], first["items"] != []) == (True, True)
    waiting, me = browser("scout.pending")
    assert (me["role"], me["email_verified"], me["scout_verified"]) == ("scout", True, False)
    assert waiting.get("/talents").status_code == 403
    unconfirmed_scout, me = browser("scout.unconfirmed")
    assert (me["email_verified"], me["scout_verified"]) == (False, False)
    assert unconfirmed_scout.get("/talents").status_code == 403
    assert one(db, "SELECT count(*) FROM accounts.admin_log") == 0  # seeding is not the owner's act

    _, me = browser("admin")
    assert (me["role"], me["email_verified"]) == ("admin", True)

    player, me = browser("player")
    profile = player.get("/talents/me").json()["profile"]
    assert (profile["status"], profile["missing"]) == ("published", [])

    unconfirmed, me = browser("unconfirmed")
    assert (me["role"], me["email_verified"]) == ("player", False)
    assert unconfirmed.get("/talents/me").json() == {"profile": None}


def test_running_it_twice_adds_nothing(migrated, db):
    seed_dev.seed(db)
    before = totals(db)
    db.execute("UPDATE talents.profiles SET city = 'Changed by hand'")

    assert seed_dev.seed(db) == (0, [])

    assert totals(db) == before
    assert one(db, "SELECT count(DISTINCT city) FROM talents.profiles") == 1  # left as it was


# --- Removing ----------------------------------------------------------------


def test_remove_deletes_only_what_the_script_made(tool, db, monkeypatch, capsys):
    monkeypatch.setattr(seed_dev, "require_dev_database", lambda connection: None)
    add_user(db, "ana@example.com")
    make_talent(db, "Real R.", email="real@example.com", clips=["https://youtu.be/abc"])
    # Someone else's account on one of the script's addresses.
    add_user(db, "seed.scout@example.com", "scout", name="My Own Scout")
    before = totals(db)

    tool()
    assert "Left alone" in capsys.readouterr().out
    assert one(db, "SELECT count(*) FROM accounts.users") == before[0] + 37

    tool("--remove")

    assert capsys.readouterr().out == "Removed 37 fictional accounts.\n"
    assert emails(db) == {"ana@example.com", "real@example.com", "seed.scout@example.com"}
    assert totals(db) == before
    assert count(db, "sessions") == 0

    tool("--remove")
    assert capsys.readouterr().out == "Removed 0 fictional accounts.\n"
