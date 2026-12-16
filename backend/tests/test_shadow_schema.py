"""The Shadow XI tables (migration 010). Every person here is invented.

These tests need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import shutil

import psycopg
import pytest
from auth_helpers import add_user
from conftest import TEST_DATABASE
from talent_helpers import make_talent, user_id

from app import migrations


def scout(db, email="sami@example.com"):
    return add_user(db, email=email, role="scout")


def player(db, name="Ziad H.", **fields):
    """A published player's profile_id."""
    public_id = make_talent(db, name, **fields)
    return db.execute("SELECT profile_id FROM talents.profiles WHERE public_id = %s",
                      (public_id,)).fetchone()[0]


def save(db, who, profile_id, slot=None):
    db.execute("INSERT INTO talents.shadow_saves (user_id, profile_id, slot) VALUES (%s, %s, %s)",
               (who, profile_id, slot))


def choose(db, who, formation="4-3-3"):
    db.execute("INSERT INTO talents.shadow_xis (user_id, formation) VALUES (%s, %s)",
               (who, formation))


def saves(db):
    return db.execute("SELECT user_id, profile_id, slot FROM talents.shadow_saves "
                      "ORDER BY user_id, profile_id").fetchall()


def formations(db):
    return db.execute("SELECT user_id, formation FROM talents.shadow_xis "
                      "ORDER BY user_id").fetchall()


# --- One save per player, one player per slot ------------------------------


def test_a_player_is_saved_once_by_each_scout(migrated):
    me, ziad = scout(migrated), player(migrated)
    save(migrated, me, ziad)

    with pytest.raises(psycopg.errors.UniqueViolation, match="shadow_saves_pkey"):
        save(migrated, me, ziad, "LB")


def test_a_slot_holds_one_player(migrated):
    me = scout(migrated)
    first, second = player(migrated), player(migrated, "Nour A.")
    save(migrated, me, first, "LB")

    with pytest.raises(psycopg.errors.UniqueViolation, match="shadow_saves_one_per_slot"):
        save(migrated, me, second, "LB")


def test_the_shortlist_has_no_limit_of_one(migrated):
    me = scout(migrated)

    save(migrated, me, player(migrated))
    save(migrated, me, player(migrated, "Nour A."))

    assert len(saves(migrated)) == 2


def test_two_scouts_may_save_the_same_player_in_the_same_slot(migrated):
    first, second = scout(migrated), scout(migrated, "ines@example.com")
    ziad = player(migrated)

    save(migrated, first, ziad, "LB")
    save(migrated, second, ziad, "LB")

    assert len(saves(migrated)) == 2


def test_one_formation_for_each_scout(migrated):
    me = scout(migrated)
    choose(migrated, me)

    with pytest.raises(psycopg.errors.UniqueViolation):
        choose(migrated, me, "4-4-2")


def test_the_formation_starts_as_4_3_3(migrated):
    me = scout(migrated)
    migrated.execute("INSERT INTO talents.shadow_xis (user_id) VALUES (%s)", (me,))

    assert formations(migrated) == [(me, "4-3-3")]


# --- Cascades, from both sides ---------------------------------------------


@pytest.fixture
def two_scouts(migrated):
    """Two scouts who have each saved the same two players."""
    first, second = scout(migrated), scout(migrated, "ines@example.com")
    ziad = player(migrated, email="ziad@example.com")
    nour = player(migrated, "Nour A.", email="nour@example.com")
    for who in (first, second):
        choose(migrated, who)
        save(migrated, who, ziad, "LB")
        save(migrated, who, nour)
    return migrated, first, second, ziad, nour


def test_deleting_a_scout_deletes_their_xi_and_saves(two_scouts):
    db, first, second, ziad, nour = two_scouts

    db.execute("DELETE FROM accounts.users WHERE user_id = %s", (first,))

    assert saves(db) == [(second, ziad, "LB"), (second, nour, None)]
    assert formations(db) == [(second, "4-3-3")]


@pytest.mark.parametrize("statement", [
    "DELETE FROM accounts.users WHERE email = 'ziad@example.com'",
    "DELETE FROM talents.profiles WHERE user_id = "
    "(SELECT user_id FROM accounts.users WHERE email = 'ziad@example.com')",
])
def test_deleting_a_player_deletes_every_save_of_them(two_scouts, statement):
    db, first, second, ziad, nour = two_scouts

    db.execute(statement)

    assert saves(db) == [(first, nour, None), (second, nour, None)]
    assert formations(db) == [(first, "4-3-3"), (second, "4-3-3")]


@pytest.mark.parametrize("statement", [
    "UPDATE talents.profiles SET status = 'draft', published_at = NULL WHERE profile_id = %s",
    "UPDATE accounts.users SET disabled_at = now() WHERE user_id = "
    "(SELECT user_id FROM talents.profiles WHERE profile_id = %s)",
])
def test_hiding_a_player_removes_no_save(two_scouts, statement):
    """The owner's decision: a hidden player is kept, and reappears when visible again."""
    db, first, second, ziad, nour = two_scouts
    before = saves(db)

    db.execute(statement, (ziad,))

    assert saves(db) == before


@pytest.mark.parametrize("who, about", [(10**9, None), (None, 10**9)])
def test_a_save_must_point_at_a_real_account_and_profile(migrated, who, about):
    me, ziad = scout(migrated), player(migrated)

    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        save(migrated, who or me, about or ziad)


# --- Only the listed values ------------------------------------------------


NOT_ALLOWED = [
    "sami@example.com", "+216 20 123 456", "@sami.scout", "14/03/2007", "2007-03-14",
    "", "lb", "5-4-1",
]


@pytest.mark.parametrize("value", NOT_ALLOWED)
def test_the_slot_takes_nothing_else(migrated, value):
    me, ziad = scout(migrated), player(migrated)

    with pytest.raises(psycopg.errors.CheckViolation, match="shadow_saves_slot_check"):
        save(migrated, me, ziad, value)


@pytest.mark.parametrize("value", NOT_ALLOWED)
def test_the_formation_takes_nothing_else(migrated, value):
    me = scout(migrated)

    with pytest.raises(psycopg.errors.CheckViolation, match="shadow_xis_formation_check"):
        choose(migrated, me, value)


@pytest.mark.parametrize("table, column", [
    ("shadow_saves", "created_at"), ("shadow_xis", "updated_at"),
])
def test_a_time_column_cannot_hold_a_birth_date(migrated, table, column):
    me, ziad = scout(migrated), player(migrated)
    save(migrated, me, ziad)
    choose(migrated, me)

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(f"UPDATE talents.{table} SET {column} = DATE '2007-03-14'")


def test_the_tables_have_these_columns_and_no_others(migrated):
    """A new column must be added here, after checking it can hold no contact or birth date."""
    columns = migrated.execute(
        "SELECT table_name, column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = 'talents' AND table_name LIKE 'shadow%' "
        "ORDER BY table_name, ordinal_position"
    ).fetchall()

    assert columns == [
        ("shadow_saves", "user_id", "bigint"),
        ("shadow_saves", "profile_id", "bigint"),
        ("shadow_saves", "slot", "text"),
        ("shadow_saves", "created_at", "timestamp with time zone"),
        ("shadow_xis", "user_id", "bigint"),
        ("shadow_xis", "formation", "text"),
        ("shadow_xis", "updated_at", "timestamp with time zone"),
    ]


# --- The admin log ---------------------------------------------------------


def log(db, action, number, email):
    db.execute("INSERT INTO accounts.admin_log (action, user_id, email, database) "
               "VALUES (%s, %s, %s, %s)", (action, number, email, TEST_DATABASE))


@pytest.mark.parametrize("action", ["show_shadow_xi", "clear_shadow_xi"])
def test_the_log_takes_the_shadow_xi_commands_with_an_account(migrated, action):
    log(migrated, action, 1, "sami@example.com")
    log(migrated, action, 1, None)  # the address blanked when the account is deleted

    with pytest.raises(psycopg.errors.CheckViolation):
        log(migrated, action, None, None)


# --- Migration 010 and the old table ---------------------------------------


def up_to_009(db, directory):
    for path in migrations.MIGRATIONS.iterdir():
        if path.name < "010":
            shutil.copy(path, directory / path.name)
    migrations.run_migrations(db, directory)


def exists(db, name):
    return db.execute("SELECT to_regclass(%s)", (name,)).fetchone()[0] is not None


def test_010_drops_an_empty_saved_twins(unmigrated, tmp_path):
    up_to_009(unmigrated, tmp_path)
    assert exists(unmigrated, "talents.saved_twins")

    assert migrations.run_migrations(unmigrated) == ["010_shadow_xi.sql", "011_consents.sql"]

    assert not exists(unmigrated, "talents.saved_twins")
    assert exists(unmigrated, "talents.shadow_saves")
    assert exists(unmigrated, "talents.shadow_xis")


def test_010_stops_if_saved_twins_has_rows(unmigrated, tmp_path):
    up_to_009(unmigrated, tmp_path)
    make_talent(unmigrated, email="ziad@example.com")
    me = scout(unmigrated)
    unmigrated.execute(
        "INSERT INTO talents.saved_twins (user_id, twin_profile_id) "
        "SELECT %s, profile_id FROM talents.profiles WHERE user_id = %s",
        (me, user_id(unmigrated, "ziad@example.com")))
    kept = unmigrated.execute("SELECT * FROM talents.saved_twins").fetchall()

    with pytest.raises(psycopg.errors.RaiseException, match="saved_twins has rows"):
        migrations.run_migrations(unmigrated)

    # Nothing of the file was done, and it is not marked as applied.
    assert unmigrated.execute("SELECT * FROM talents.saved_twins").fetchall() == kept
    assert not exists(unmigrated, "talents.shadow_saves")
    assert not exists(unmigrated, "talents.shadow_xis")
    assert unmigrated.execute(
        "SELECT count(*) FROM schema_migrations WHERE version = '010_shadow_xi.sql'"
    ).fetchone() == (0,)
    with pytest.raises(psycopg.errors.CheckViolation):
        log(unmigrated, "show_shadow_xi", me, "sami@example.com")

    # Once the rows are dealt with, it applies.
    unmigrated.execute("DELETE FROM talents.saved_twins")
    assert migrations.run_migrations(unmigrated) == ["010_shadow_xi.sql", "011_consents.sql"]
