"""The owner's Shadow XI commands, and what delete_account says about saves.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import shutil
from datetime import date

import psycopg
import pytest
from auth_helpers import add_user
from talent_helpers import make_talent, user_id
from test_cli import TEST_DATABASE, tool, typed  # noqa: F401  (fixtures)

from app import cli, migrations

SCOUT = "sami@example.com"
OTHER_SCOUT = "ines@example.com"
PLAYER = "secret.player@example.com"
# Words that must never reach the screen or the log.
PLAYER_SECRETS = ("Zzsecret N.", "Zzsecret City", "Zzsecret bio", PLAYER, "1993")


def player(db, email=PLAYER, **fields):
    return make_talent(db, "Zzsecret N.", email=email, city="Zzsecret City", bio="Zzsecret bio",
                       born="1993-11-27", **fields)


def save(db, scout, public_id, slot=None, when="2030-03-14 10:00+00"):
    db.execute(
        "INSERT INTO talents.shadow_saves (user_id, profile_id, slot, created_at) "
        "SELECT %s, profile_id, %s, %s FROM talents.profiles WHERE public_id = %s",
        (user_id(db, scout), slot, when, public_id))


def choose(db, scout, formation):
    db.execute("INSERT INTO talents.shadow_xis (user_id, formation) VALUES (%s, %s)",
               (user_id(db, scout), formation))


def saves(db, scout):
    return db.execute("SELECT count(*) FROM talents.shadow_saves WHERE user_id = %s",
                      (user_id(db, scout),)).fetchone()[0]


def log_rows(db):
    return db.execute("SELECT action, email, saved_count, report_id, request_id "
                      "FROM accounts.admin_log ORDER BY log_id").fetchall()


def whole_log(db):
    return str(db.execute("SELECT * FROM accounts.admin_log").fetchall())


@pytest.fixture
def squad(db, tool):
    """Sami has one player in goal, one hidden in LB and one unplaced; Ines has one."""
    add_user(db, SCOUT, "scout", name="Sami Invented")
    add_user(db, OTHER_SCOUT, "scout", name="Ines Invented")
    choose(db, SCOUT, "4-4-2")
    keeper = player(db)
    hidden = player(db, "hidden@example.com", status="draft")
    listed = player(db, "listed@example.com")
    others = player(db, "others@example.com")
    save(db, SCOUT, hidden, "LB", "2030-03-15 10:00+00")
    save(db, SCOUT, keeper, "GK", "2030-03-14 10:00+00")
    save(db, SCOUT, listed, None, "2030-03-16 10:00+00")
    save(db, OTHER_SCOUT, others, "ST")
    return {"keeper": keeper, "hidden": hidden, "listed": listed, "others": others}


# --- list_shadow_xi ---------------------------------------------------------


def test_list_shows_the_formation_slots_ids_and_dates(tool, db, capsys, squad):
    tool("list_shadow_xi", " SAMI@example.com ")

    number = user_id(db, SCOUT)
    assert capsys.readouterr().out.splitlines() == [
        f"Account {number}: {SCOUT}",
        "  Formation:     4-4-2",
        "  Saved players: 3",
        f"    GK        {squad['keeper']}  saved 2030-03-14",
        f"    LB        {squad['hidden']}  saved 2030-03-15  (hidden from the scout)",
        f"    unplaced  {squad['listed']}  saved 2030-03-16",
    ]
    assert log_rows(db) == [("show_shadow_xi", SCOUT, 3, None, None)]


def test_list_says_nothing_about_a_player_or_another_scout(tool, db, capsys, squad):
    tool("list_shadow_xi", SCOUT)

    shown = capsys.readouterr().out
    for secret in (*PLAYER_SECRETS, "hidden@example.com", OTHER_SCOUT, "Ines", squad["others"]):
        assert secret not in shown, secret
    # The log holds a number about them, and not even an ID.
    logged = whole_log(db)
    for secret in (*PLAYER_SECRETS, *squad.values(), OTHER_SCOUT, "4-4-2"):
        assert secret not in logged, secret


def test_list_for_a_scout_who_saved_nothing(tool, db, capsys):
    add_user(db, SCOUT, "scout")

    tool("list_shadow_xi", SCOUT)

    assert capsys.readouterr().out.splitlines()[1:] == [
        "  Formation:     4-3-3", "  Saved players: 0"]
    assert log_rows(db) == [("show_shadow_xi", SCOUT, 0, None, None)]


def test_show_log_gives_the_count(tool, db, capsys, squad):
    tool("list_shadow_xi", SCOUT)
    capsys.readouterr()

    tool("show_log")

    line = capsys.readouterr().out
    assert "show_shadow_xi" in line and line.rstrip().endswith("saved players 3")


# --- clear_shadow_xi --------------------------------------------------------


def test_clear_asks_first_and_deletes_only_that_scouts(tool, db, capsys, monkeypatch, squad):
    seen = []

    def read_then_type(prompt):
        seen.append((capsys.readouterr().out, prompt, saves(db, SCOUT)))
        return " SAMI@example.com "

    monkeypatch.setattr("builtins.input", read_then_type)

    tool("clear_shadow_xi", SCOUT)

    [(shown, prompt, still_there)] = seen
    assert prompt == "Type the email address again to clear it: "
    assert still_there == 3
    assert "Saved players: 3" in shown and "cannot be undone" in shown
    for secret in (*PLAYER_SECRETS, *squad.values(), OTHER_SCOUT):
        assert secret not in shown, secret
    assert capsys.readouterr().out == (
        f"The Shadow XI of {SCOUT} is cleared. Saved players removed: 3.\n")
    assert saves(db, SCOUT) == 0 and saves(db, OTHER_SCOUT) == 1
    assert db.execute("SELECT count(*) FROM talents.shadow_xis").fetchone() == (0,)
    assert db.execute("SELECT count(*) FROM talents.profiles").fetchone() == (4,)
    assert log_rows(db) == [("clear_shadow_xi", SCOUT, 3, None, None)]
    for secret in (*PLAYER_SECRETS, *squad.values()):
        assert secret not in whole_log(db), secret


@pytest.mark.parametrize("answer", ["", "yes", OTHER_SCOUT, "sami@example.co"])
def test_clear_with_the_wrong_address_changes_nothing(tool, db, typed, squad, answer):
    typed(answer)

    with pytest.raises(SystemExit, match="Nothing was changed"):
        tool("clear_shadow_xi", SCOUT)

    assert saves(db, SCOUT) == 3 and log_rows(db) == []


def test_clear_with_no_one_to_type_changes_nothing(tool, db, monkeypatch, squad):
    def end(prompt):
        raise EOFError

    monkeypatch.setattr("builtins.input", end)

    with pytest.raises(SystemExit, match="Nothing was changed"):
        tool("clear_shadow_xi", SCOUT)

    assert saves(db, SCOUT) == 3 and log_rows(db) == []


def test_clearing_nothing_neither_asks_nor_logs(tool, db, capsys, monkeypatch):
    add_user(db, SCOUT, "scout")
    monkeypatch.setattr("builtins.input", lambda prompt: pytest.fail("asked"))

    tool("clear_shadow_xi", SCOUT)

    assert capsys.readouterr().out == f"{SCOUT} has no Shadow XI. Nothing was changed.\n"
    assert log_rows(db) == []


def test_a_formation_with_no_saves_can_be_cleared(tool, db, typed):
    add_user(db, SCOUT, "scout")
    choose(db, SCOUT, "3-5-2")
    typed(SCOUT)

    tool("clear_shadow_xi", SCOUT)

    assert db.execute("SELECT count(*) FROM talents.shadow_xis").fetchone() == (0,)
    assert log_rows(db) == [("clear_shadow_xi", SCOUT, 0, None, None)]


# --- Which accounts ---------------------------------------------------------


@pytest.mark.parametrize("command", ["list_shadow_xi", "clear_shadow_xi"])
@pytest.mark.parametrize("email, role, words", [
    ("nobody@example.com", None, "No account"),
    ("not-an-address", None, "not a valid email"),
    ("ana@example.com", "player", "not a scout"),
    ("boss@example.com", "admin", "not a scout"),
])
def test_only_a_scouts_account(tool, db, command, email, role, words):
    if role:
        add_user(db, email, role)

    with pytest.raises(SystemExit, match=words):
        tool(command, email)

    assert log_rows(db) == []


def test_a_disabled_scouts_squad_can_still_be_listed(tool, db, capsys, squad):
    cli.set_disabled(db, SCOUT, True)

    tool("list_shadow_xi", SCOUT)

    assert "Saved players: 3" in capsys.readouterr().out


# --- The log's count --------------------------------------------------------


@pytest.mark.parametrize("action, count", [("disable", 3), ("show_shadow_xi", -1)])
def test_the_count_belongs_to_the_shadow_xi_lines_only(migrated, action, count):
    with pytest.raises(psycopg.errors.CheckViolation, match="saved_count"):
        migrated.execute(
            "INSERT INTO accounts.admin_log (action, user_id, email, database, saved_count) "
            "VALUES (%s, 1, 'sami@example.com', %s, %s)", (action, TEST_DATABASE, count))


# --- delete_account ---------------------------------------------------------


@pytest.mark.parametrize("email, line", [
    (SCOUT, "  Saved players:       3"),       # hidden ones too: all of them go
    (OTHER_SCOUT, "  Saved players:       1"),
])
def test_delete_account_says_how_many_players_a_scout_saved(
    tool, db, capsys, typed, squad, email, line
):
    typed("no")

    with pytest.raises(SystemExit):
        tool("delete_account", email)

    shown = capsys.readouterr().out
    assert line in shown.splitlines()
    for secret in (*PLAYER_SECRETS, *squad.values()):
        assert secret not in shown, secret


def test_delete_account_shows_0_for_a_scout_with_none(tool, db, capsys, typed):
    add_user(db, SCOUT, "scout")
    typed("no")

    with pytest.raises(SystemExit):
        tool("delete_account", SCOUT)

    assert "  Saved players:       0" in capsys.readouterr().out.splitlines()


def test_delete_account_does_not_show_a_player_who_saved_them(tool, db, capsys, typed, squad):
    typed("no")

    with pytest.raises(SystemExit):
        tool("delete_account", PLAYER)

    shown = capsys.readouterr().out
    assert "Saved players" not in shown and SCOUT not in shown


# --- Before migration 010 ---------------------------------------------------


def test_before_010_the_older_commands_work_and_these_say_why(
    unmigrated, tmp_path, capsys, typed
):
    """The dev database gets 010 when the owner applies it."""
    for path in migrations.MIGRATIONS.iterdir():
        if path.name < "010":
            shutil.copy(path, tmp_path / path.name)
    migrations.run_migrations(unmigrated, tmp_path)
    add_user(unmigrated, SCOUT, "scout")

    for command in (cli.list_shadow_xi, cli.clear_shadow_xi):
        with pytest.raises(cli.CommandError, match="app.migrations"):
            command(unmigrated, SCOUT)

    cli.set_disabled(unmigrated, SCOUT, True)
    assert len(cli.show_log(unmigrated)) == 1
    typed(SCOUT)
    assert "is deleted" in cli.delete_account(unmigrated, SCOUT)
    assert "  Saved players:       0" in capsys.readouterr().out.splitlines()
