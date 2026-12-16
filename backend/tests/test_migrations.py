"""Migration runner and accounts schema tests. All people here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import shutil

import psycopg
import pytest
from conftest import TEST_DATABASE, require_test_database
from talent_helpers import make_talent

from app import database, migrations

TOKEN_HASH = bytes(range(32))  # stands in for a SHA-256 hash


def add_user(db, email="ana@example.com", role="player", name="Ana Invented"):
    return db.execute(
        "INSERT INTO accounts.users (email, password_hash, role, display_name, date_of_birth) "
        "VALUES (%s, 'not-a-real-hash', %s, %s, DATE '1990-01-01') RETURNING user_id",
        (email, role, name),
    ).fetchone()[0]


def versions(db):
    return [r[0] for r in db.execute("SELECT version FROM schema_migrations ORDER BY version")]


def exists(db, name):
    return db.execute("SELECT to_regclass(%s)", (name,)).fetchone()[0] is not None


def write_files(directory, files):
    for name, text in files.items():
        (directory / name).write_text(text, encoding="utf-8")
    return directory


# --- The runner ------------------------------------------------------------


def test_first_run_applies_the_accounts_migration(unmigrated):
    applied = ["001_accounts.sql", "002_talents.sql", "003_signal_status.sql",
               "004_scout_verification.sql", "005_reports.sql",
        "006_account_deletion.sql", "007_contact_requests.sql",
        "008_request_contacts.sql",
        "009_request_reports.sql",
        "010_shadow_xi.sql", "011_consents.sql"]
    assert migrations.run_migrations(unmigrated) == applied

    assert versions(unmigrated) == applied
    tables = unmigrated.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = 'accounts' ORDER BY table_name"
    ).fetchall()
    assert [t[0] for t in tables] == [
        "admin_log", "auth_attempts", "consents", "email_tokens", "sessions", "users"]


def test_second_run_changes_nothing(unmigrated):
    migrations.run_migrations(unmigrated)
    before = unmigrated.execute("SELECT xmin::text, * FROM schema_migrations").fetchall()

    assert migrations.run_migrations(unmigrated) == []

    assert unmigrated.execute("SELECT xmin::text, * FROM schema_migrations").fetchall() == before


def test_files_run_in_number_order_and_other_files_are_ignored(unmigrated, tmp_path):
    directory = write_files(tmp_path, {
        "002_second.sql": "INSERT INTO probe VALUES ('second');",  # needs 001 first
        "001_first.sql": "CREATE TEMP TABLE probe (step text); INSERT INTO probe VALUES ('first');",
        "notes.txt": "not SQL at all",
        "1_short.sql": "this is not SQL either",
    })

    assert migrations.run_migrations(unmigrated, directory) == ["001_first.sql", "002_second.sql"]


def test_two_files_with_one_number_are_refused(unmigrated, tmp_path):
    directory = write_files(tmp_path, {"001_a.sql": "SELECT 1;", "001_b.sql": "SELECT 2;"})

    with pytest.raises(RuntimeError, match="same number"):
        migrations.run_migrations(unmigrated, directory)

    assert not exists(unmigrated, "schema_migrations")


def test_a_failed_file_changes_nothing(unmigrated, tmp_path):
    directory = write_files(tmp_path, {
        "001_ok.sql": "CREATE TEMP TABLE kept (x int);",
        "002_bad.sql": "CREATE TEMP TABLE half_done (x int); SELECT 1 / 0;",
    })

    with pytest.raises(psycopg.errors.DivisionByZero):
        migrations.run_migrations(unmigrated, directory)

    assert versions(unmigrated) == ["001_ok.sql"]
    assert exists(unmigrated, "kept")
    assert not exists(unmigrated, "half_done")


def test_a_changed_file_is_refused(unmigrated, tmp_path):
    directory = write_files(tmp_path, {"001_x.sql": "SELECT 1;"})
    migrations.run_migrations(unmigrated, directory)
    (directory / "001_x.sql").write_text("SELECT 2;", encoding="utf-8")

    with pytest.raises(RuntimeError, match="changed after"):
        migrations.run_migrations(unmigrated, directory)


def test_line_endings_do_not_count_as_a_change(unmigrated, tmp_path):
    directory = write_files(tmp_path, {"001_x.sql": "SELECT 1;\nSELECT 2;\n"})
    migrations.run_migrations(unmigrated, directory)
    (directory / "001_x.sql").write_bytes(b"SELECT 1;\r\nSELECT 2;\r\n")

    assert migrations.run_migrations(unmigrated, directory) == []


def test_the_command_can_choose_the_database(monkeypatch):
    asked = []

    def refuse(name):  # no connection is made
        asked.append(name)
        raise migrations.DatabaseNotConfigured("stop here")

    monkeypatch.setattr(migrations, "connect", refuse)
    for arguments, expected in [([], "metrikxi"), (["--database", "other"], "other")]:
        monkeypatch.setattr("sys.argv", ["migrations", *arguments])
        with pytest.raises(SystemExit, match="stop here"):
            migrations.main()
        assert asked[-1] == expected


# --- The accounts schema ---------------------------------------------------


@pytest.mark.parametrize("role", ["scout", "player", "admin"])
def test_the_three_roles_are_accepted(migrated, role):
    add_user(migrated, role=role)


def test_any_other_role_is_refused(migrated):
    with pytest.raises(psycopg.errors.CheckViolation):
        add_user(migrated, role="owner")


@pytest.mark.parametrize("email", ["Ana@Example.com", " ana@example.com", "a@", ""])
def test_an_email_must_be_trimmed_lower_case_and_long_enough(migrated, email):
    with pytest.raises(psycopg.errors.CheckViolation):
        add_user(migrated, email=email)


def test_one_email_is_one_account(migrated):
    add_user(migrated)

    with pytest.raises(psycopg.errors.UniqueViolation):
        add_user(migrated, role="scout")


def test_a_name_cannot_be_blank(migrated):
    with pytest.raises(psycopg.errors.CheckViolation):
        add_user(migrated, name="   ")


def test_deleting_a_user_deletes_their_sessions_and_tokens(migrated):
    user_id = add_user(migrated)
    migrated.execute(
        "INSERT INTO accounts.sessions (token_hash, user_id, expires_at) "
        "VALUES (%s, %s, now() + interval '30 days')", (TOKEN_HASH, user_id),
    )
    migrated.execute(
        "INSERT INTO accounts.email_tokens (token_hash, user_id, purpose, expires_at) "
        "VALUES (%s, %s, 'password_reset', now() + interval '30 minutes')",
        (TOKEN_HASH, user_id),
    )

    migrated.execute("DELETE FROM accounts.users WHERE user_id = %s", (user_id,))

    for table in ("sessions", "email_tokens"):
        assert migrated.execute(f"SELECT count(*) FROM accounts.{table}").fetchone()[0] == 0


def test_a_token_hash_must_be_32_bytes(migrated):
    user_id = add_user(migrated)

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(
            "INSERT INTO accounts.sessions (token_hash, user_id, expires_at) "
            "VALUES (%s, %s, now() + interval '1 day')", (b"too short", user_id),
        )


def test_an_email_token_has_one_of_two_purposes_and_expires_later(migrated):
    user_id = add_user(migrated)
    insert = (
        "INSERT INTO accounts.email_tokens (token_hash, user_id, purpose, expires_at) "
        "VALUES (%s, %s, %s, now() + %s::interval)"
    )

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(insert, (TOKEN_HASH, user_id, "login", "30 minutes"))
    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(insert, (TOKEN_HASH, user_id, "password_reset", "-1 minute"))
    migrated.execute(insert, (TOKEN_HASH, user_id, "email_verification", "1 day"))


# --- The accounts schema stands alone ---------------------------------------


def test_accounts_points_at_no_other_schema(migrated):
    links = migrated.execute(
        "SELECT count(*) FROM information_schema.table_constraints c "
        "JOIN information_schema.constraint_column_usage u USING (constraint_name) "
        "WHERE c.constraint_type = 'FOREIGN KEY' AND c.table_schema = 'accounts' "
        "AND u.table_schema <> 'accounts'"
    ).fetchone()[0]

    assert links == 0


# --- 011: stored consent ----------------------------------------------------


def test_011_has_only_the_columns_it_needs(migrated):
    columns = migrated.execute(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_schema = 'accounts' AND table_name = 'consents' ORDER BY ordinal_position"
    ).fetchall()

    # No IP address, no browser details.
    assert [c[0] for c in columns] == [
        "user_id", "document", "version", "accepted_at", "age_confirmed"]


def test_011_refuses_a_bad_row_and_a_second_acceptance_of_one_version(migrated):
    user_id = add_user(migrated)
    insert = ("INSERT INTO accounts.consents (user_id, document, version, age_confirmed) "
              "VALUES (%s, %s, %s, %s)")
    migrated.execute(insert, (user_id, "privacy", "v1", True))
    for row, error in [
        ((user_id, "privacy", "v1", True), psycopg.errors.UniqueViolation),  # the same again
        ((user_id, "terms", "v1", True), psycopg.errors.CheckViolation),  # unknown document
        ((user_id, "privacy", "", True), psycopg.errors.CheckViolation),  # no version
        ((user_id, "privacy", "x" * 41, True), psycopg.errors.CheckViolation),  # too long
        ((user_id, "privacy", "v2", None), psycopg.errors.NotNullViolation),  # age not answered
        ((user_id + 999, "privacy", "v2", True), psycopg.errors.ForeignKeyViolation),
    ]:
        with pytest.raises(error):
            migrated.execute(insert, row)
    migrated.execute(insert, (user_id, "privacy", "v2", True))  # a later version is fine


# --- 003: the signal's choice -----------------------------------------------


def test_003_turns_an_existing_yes_into_trials(unmigrated, tmp_path):
    for name in ("001_accounts.sql", "002_talents.sql"):
        shutil.copy(migrations.MIGRATIONS / name, tmp_path / name)
    migrations.run_migrations(unmigrated, tmp_path)
    yes = make_talent(unmigrated, "Yes Y.")
    no = make_talent(unmigrated, "No N.")
    for public_id, answer in ((yes, True), (no, False)):
        unmigrated.execute(
            "INSERT INTO talents.signals (profile_id, open_to_trials, play_areas) "
            "SELECT profile_id, %s, '{city}' FROM talents.profiles WHERE public_id = %s",
            (answer, public_id),
        )

    assert migrations.run_migrations(unmigrated) == [
        "003_signal_status.sql", "004_scout_verification.sql", "005_reports.sql",
        "006_account_deletion.sql", "007_contact_requests.sql",
        "008_request_contacts.sql",
        "009_request_reports.sql",
        "010_shadow_xi.sql", "011_consents.sql"]

    rows = unmigrated.execute(
        "SELECT p.display_name, s.status, s.open_to_trials, s.play_areas "
        "FROM talents.signals s JOIN talents.profiles p USING (profile_id) ORDER BY 1"
    ).fetchall()
    assert rows == [("No N.", None, False, ["city"]), ("Yes Y.", "trials", True, ["city"])]


# --- The write connection --------------------------------------------------


def test_the_write_connection_can_write_and_the_api_connection_cannot(monkeypatch, db):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    read, write = database.get_connection(), database.get_write_connection()
    read_connection, write_connection = next(read), next(write)
    for connection in (read_connection, write_connection):
        require_test_database(connection)

    assert read_connection.execute("SHOW transaction_read_only").fetchone()[0] == "on"
    assert write_connection.execute("SHOW transaction_read_only").fetchone()[0] == "off"
    read.close()
    write.close()


# --- Scout verification (004) ----------------------------------------------


def test_a_scout_from_before_the_migration_starts_unverified(unmigrated, tmp_path):
    """Nobody was checked, so nobody is verified by the migration."""
    only_first = tmp_path / "before"
    only_first.mkdir()
    for path in migrations.MIGRATIONS.iterdir():
        if path.name < "004":
            (only_first / path.name).write_text(path.read_text(encoding="utf-8"), encoding="utf-8")
    migrations.run_migrations(unmigrated, only_first)
    add_user(unmigrated, role="scout")

    assert migrations.run_migrations(unmigrated) == [
        "004_scout_verification.sql", "005_reports.sql",
        "006_account_deletion.sql", "007_contact_requests.sql",
        "008_request_contacts.sql",
        "009_request_reports.sql",
        "010_shadow_xi.sql", "011_consents.sql"]

    assert unmigrated.execute(
        "SELECT scout_verified_at FROM accounts.users").fetchone() == (None,)


def test_the_admin_log_accepts_only_known_actions(migrated):
    row = ("INSERT INTO accounts.admin_log (action, user_id, email, database) "
           "VALUES (%s, 1, 'ana@example.com', 'metrikxi')")
    migrated.execute(row, ("verify_scout",))
    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(row, ("delete_everything",))
