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
from app.talents import shadow_rules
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


# --- The demo Shadow XI ------------------------------------------------------


def squad(db):
    """Who is saved by anyone: (scout's address, slot or None, player's address)."""
    return set(db.execute(
        "SELECT scout.email, s.slot, player.email FROM talents.shadow_saves s "
        "JOIN accounts.users scout ON scout.user_id = s.user_id "
        "JOIN talents.profiles p ON p.profile_id = s.profile_id "
        "JOIN accounts.users player ON player.user_id = p.user_id"
    ))


def test_the_scout_gets_nine_placed_and_three_on_the_shortlist(client, db):
    seed_dev.seed(db)

    assert seed_dev.seed_shadow_xi(db) == (9, 3)

    assert {scout for scout, _, _ in squad(db)} == {"seed.scout@example.com"}
    browser = new_browser()
    log_in(browser, "seed.scout@example.com", seed_dev.DEV_PASSWORD)
    xi = browser.get("/scout/shadow-xi").json()
    assert xi["formation"] == "4-3-3"
    assert [slot["slot"] for slot in xi["slots"] if slot["player"] is None] == ["LB", "ST"]
    assert (xi["stats"]["filled"], len(xi["shortlist"])) == (9, 3)
    saved = [slot["player"] for slot in xi["slots"] if slot["player"]] + xi["shortlist"]
    assert all(player["display_name"].endswith(" (fictional)") for player in saved)


def test_the_places_are_for_players_of_the_right_position(migrated, db):
    seed_dev.seed(db)
    seed_dev.seed_shadow_xi(db)

    positions = dict(db.execute(
        "SELECT s.slot, p.position FROM talents.shadow_saves s "
        "JOIN talents.profiles p USING (profile_id) WHERE s.slot IS NOT NULL"
    ))
    assert all(position in shadow_rules.positions_for(slot)
               for slot, position in positions.items())


def test_a_second_run_leaves_the_squad_as_it_is(migrated, db):
    seed_dev.seed(db)
    seed_dev.seed_shadow_xi(db)
    db.execute("DELETE FROM talents.shadow_saves WHERE slot = 'GK'")  # by hand
    before = squad(db)

    assert seed_dev.seed_shadow_xi(db) is None

    assert squad(db) == before


def test_a_chosen_formation_is_left_alone(migrated, db):
    seed_dev.seed(db)
    db.execute(
        "INSERT INTO talents.shadow_xis (user_id, formation) "
        "SELECT user_id, '4-4-2' FROM accounts.users WHERE email = 'seed.scout@example.com'"
    )

    assert seed_dev.seed_shadow_xi(db) is None
    assert squad(db) == set()


def test_someone_elses_account_on_the_scouts_address_gets_nothing(migrated, db):
    add_user(db, "seed.scout@example.com", "scout", name="My Own Scout")
    seed_dev.seed(db)

    assert seed_dev.seed_shadow_xi(db) == (0, 0)
    assert squad(db) == set()


def test_a_player_who_cannot_be_seen_is_left_out(migrated, db):
    seed_dev.seed(db)
    db.execute(
        "UPDATE talents.profiles SET status = 'draft', published_at = NULL WHERE user_id = "
        "(SELECT user_id FROM accounts.users WHERE email = 'seed.p12@example.com')"
    )

    assert seed_dev.seed_shadow_xi(db) == (8, 3)
    assert "seed.p12@example.com" not in {player for _, _, player in squad(db)}


def test_the_command_says_what_it_did_and_remove_takes_it_away(tool, db, monkeypatch, capsys):
    monkeypatch.setattr(seed_dev, "require_dev_database", lambda connection: None)

    tool()
    assert ("Shadow XI demo for seed.scout@example.com: 9 placed in 4-3-3 "
            "(LB and ST empty), 3 on the shortlist.\n") in capsys.readouterr().out

    tool()
    second = capsys.readouterr().out
    assert second.startswith("Made 0 fictional accounts (38 were there already).\n"
                             "Shadow XI of seed.scout@example.com left as it is: "
                             "it has players or a formation already.\n")
    assert len(squad(db)) == 12

    tool("--remove")
    assert squad(db) == set()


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
