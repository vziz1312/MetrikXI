"""Deleting an account: migration 006 and the function. All people here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import shutil
from datetime import timedelta

import psycopg
import pytest
from conftest import TEST_DATABASE
from talent_helpers import make_talent, user_id

from app import migrations
from app.repositories import accounts
from app.services.account_deletion import AdminAccount, delete_account

CLIP = "https://youtu.be/abc"

# Every table that holds data. A new one must be added here, after deciding what
# deleting an account does to it.
TABLES = [
    "accounts.admin_log", "accounts.auth_attempts", "accounts.consents", "accounts.email_tokens",
    "accounts.sessions", "accounts.users", "talents.clip_links", "talents.contact_requests",
    "talents.profile_reports", "talents.profiles", "talents.quiz_answers", "talents.request_contacts", "talents.request_reports",
    "talents.shadow_saves", "talents.shadow_xis", "talents.signals",
]


def snapshot(db):
    """Every row of every table, as text."""
    return {
        table: sorted(row[0] for row in db.execute(f"SELECT t::text FROM {table} t"))
        for table in TABLES
    }


def profile_id(db, email):
    return db.execute("SELECT profile_id FROM talents.profiles WHERE user_id = %s",
                      (user_id(db, email),)).fetchone()[0]


def add_person(db, email, name):
    """A person with something in every table that belongs to one person."""
    make_talent(db, name, email=email, clips=[CLIP], open_to_trials=True)
    number = user_id(db, email)
    token = bytes([number % 256]) * 32
    accounts.create_session(db, token_hash=token, user_id=number,
                            lifetime=timedelta(days=1))
    db.execute(
        "INSERT INTO accounts.email_tokens (token_hash, user_id, purpose, expires_at) "
        "VALUES (%s, %s, 'password_reset', now() + interval '30 minutes')", (token, number))
    db.execute("INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
               "VALUES (%s, 'side', 'left')", (number,))
    db.execute("INSERT INTO accounts.consents (user_id, document, version, age_confirmed) "
               "VALUES (%s, 'privacy', 'test-version', true)", (number,))
    db.execute("INSERT INTO accounts.auth_attempts (action, key_hash, window_start, attempts) "
               "VALUES ('login', %s, now(), 1)", (token,))
    return number


def report(db, about, by, note):
    db.execute(
        "INSERT INTO talents.profile_reports (profile_id, reporter_user_id, note, profile_copy) "
        "VALUES (%s, %s, %s, '{}')", (profile_id(db, about), user_id(db, by), note))


def contact_request(db, by, about, words):
    """A request from one person to another's profile, with a shared contact and
    the report of it. The database asks nothing about who is a scout."""
    number = db.execute(
        "INSERT INTO talents.contact_requests (scout_user_id, profile_id, reason, note, status, "
        "decided_at) VALUES (%s, %s, 'hello', %s, 'accepted', now()) RETURNING request_id",
        (user_id(db, by), profile_id(db, about), words)).fetchone()[0]
    db.execute("INSERT INTO talents.request_contacts (request_id, slot, kind, value) "
               "VALUES (%s, 1, 'text', %s)", (number, f"Shared: {words}"))
    db.execute("INSERT INTO talents.request_reports (request_id, reporter_user_id, note) "
               "VALUES (%s, %s, %s)", (number, user_id(db, about), f"Report: {words}"))


def shadow_save(db, who, about, slot=None):
    db.execute(
        "INSERT INTO talents.shadow_saves (user_id, profile_id, slot) VALUES (%s, %s, %s)",
        (user_id(db, who), profile_id(db, about), slot))


def log(db, action, email, report_id=None):
    accounts.write_admin_log(db, action=action, user_id=user_id(db, email), email=email,
                             database=TEST_DATABASE, report_id=report_id)


def log_rows(db):
    return db.execute("SELECT action, user_id, email, report_id FROM accounts.admin_log "
                      "ORDER BY log_id").fetchall()


@pytest.fixture
def people(migrated):
    """Ben and Cleo, who stay, and Ana, who is tied to both of them."""
    add_person(migrated, "ben@example.com", "Ben B.")
    add_person(migrated, "cleo@example.com", "Cleo C.")
    add_person(migrated, "ana@example.com", "Ana A.")
    report(migrated, "ana@example.com", "ben@example.com", "About Ana.")
    report(migrated, "ben@example.com", "ana@example.com", "Made by Ana.")
    # Ana sent one and received one; Ben and Cleo have one each way between them.
    contact_request(migrated, "ana@example.com", "ben@example.com", "Sent by Ana.")
    contact_request(migrated, "ben@example.com", "ana@example.com", "Received by Ana.")
    contact_request(migrated, "ben@example.com", "cleo@example.com", "Ben to Cleo.")
    contact_request(migrated, "cleo@example.com", "ben@example.com", "Cleo to Ben.")
    for name in ("ana", "ben", "cleo"):
        migrated.execute("INSERT INTO talents.shadow_xis (user_id) VALUES (%s)",
                         (user_id(migrated, f"{name}@example.com"),))
    # Ana saved Ben, and Ben saved Ana; Ben and Cleo have one each way between them.
    shadow_save(migrated, "ana@example.com", "ben@example.com", "LB")
    shadow_save(migrated, "ben@example.com", "ana@example.com", "ST")
    shadow_save(migrated, "ben@example.com", "cleo@example.com", "GK")
    shadow_save(migrated, "cleo@example.com", "ben@example.com")
    log(migrated, "disable", "ana@example.com")
    log(migrated, "show_report", "ana@example.com", report_id=1)
    log(migrated, "enable", "ben@example.com")
    return migrated


def test_the_list_of_tables_is_complete(migrated):
    found = migrated.execute(
        "SELECT table_schema || '.' || table_name FROM information_schema.tables "
        "WHERE table_schema IN ('accounts', 'talents') ORDER BY 1").fetchall()

    assert [row[0] for row in found] == TABLES


def test_everything_of_theirs_goes(people):
    ana = user_id(people, "ana@example.com")
    ana_profile = profile_id(people, "ana@example.com")

    assert delete_account(people, ana) is True

    for table, column, value in [
        ("accounts.users", "user_id", ana), ("accounts.sessions", "user_id", ana),
        ("accounts.email_tokens", "user_id", ana), ("accounts.consents", "user_id", ana),
        ("talents.profiles", "user_id", ana),
        ("talents.signals", "profile_id", ana_profile),
        ("talents.clip_links", "profile_id", ana_profile),
        ("talents.quiz_answers", "user_id", ana),
        ("talents.shadow_xis", "user_id", ana),
        ("talents.shadow_saves", "user_id", ana),
        ("talents.shadow_saves", "profile_id", ana_profile),
        ("talents.profile_reports", "profile_id", ana_profile),
        ("talents.contact_requests", "scout_user_id", ana),
        ("talents.contact_requests", "profile_id", ana_profile),
        ("talents.request_reports", "reporter_user_id", ana),
    ]:
        count = people.execute(f"SELECT count(*) FROM {table} WHERE {column} = %s",
                               (value,)).fetchone()[0]
        assert count == 0, f"{table}.{column}"
    everything = str(snapshot(people))
    assert "ana@example.com" not in everything
    assert "Ana A." not in everything and "About Ana." not in everything
    assert "Sent by Ana." not in everything and "Received by Ana." not in everything
    assert "Ben to Cleo." in everything and "Cleo to Ben." in everything


def test_other_peoples_rows_are_untouched(people):
    ana = user_id(people, "ana@example.com")
    before = snapshot(people)

    delete_account(people, ana)

    after = snapshot(people)
    # These change on purpose, and have their own tests below.
    changed = {"accounts.admin_log", "talents.profile_reports"}
    for table in set(TABLES) - changed:
        assert set(after[table]) <= set(before[table]), table  # nothing was rewritten
        kept = len(before[table]) if table == "accounts.auth_attempts" else 2
        assert len(after[table]) == kept, table


def test_a_report_they_made_stays_without_their_name(people):
    delete_account(people, user_id(people, "ana@example.com"))

    rows = people.execute(
        "SELECT note, reporter_user_id FROM talents.profile_reports").fetchall()
    assert rows == [("Made by Ana.", None)]


def test_other_peoples_saves_of_other_players_stay(people):
    delete_account(people, user_id(people, "ana@example.com"))

    rows = people.execute(
        "SELECT user_id, profile_id, slot FROM talents.shadow_saves ORDER BY user_id").fetchall()
    assert rows == [
        (user_id(people, "ben@example.com"), profile_id(people, "cleo@example.com"), "GK"),
        (user_id(people, "cleo@example.com"), profile_id(people, "ben@example.com"), None),
    ]


def test_the_log_keeps_their_lines_without_the_address(people):
    ana, ben = user_id(people, "ana@example.com"), user_id(people, "ben@example.com")

    delete_account(people, ana)

    assert log_rows(people) == [
        ("disable", ana, None, None),
        ("show_report", ana, None, 1),
        ("enable", ben, "ben@example.com", None),
        ("delete_account", ana, None, None),
    ]
    assert people.execute("SELECT database FROM accounts.admin_log "
                          "WHERE action = 'delete_account'").fetchone() == (TEST_DATABASE,)


def test_a_failure_half_way_deletes_nothing(people, monkeypatch):
    def fail(*arguments, **options):
        raise RuntimeError("the log cannot be written")

    monkeypatch.setattr(accounts, "write_admin_log", fail)
    ana = user_id(people, "ana@example.com")
    before = snapshot(people)

    with pytest.raises(RuntimeError, match="cannot be written"):
        delete_account(people, ana)

    assert snapshot(people) == before


def test_an_admin_is_refused(people):
    people.execute("UPDATE accounts.users SET role = 'admin' WHERE email = 'ana@example.com'")
    ana = user_id(people, "ana@example.com")
    before = snapshot(people)

    with pytest.raises(AdminAccount):
        delete_account(people, ana)

    assert snapshot(people) == before


def test_a_number_with_no_account_does_nothing(people):
    before = snapshot(people)

    assert delete_account(people, 999_999) is False

    assert snapshot(people) == before


def test_deleting_twice_logs_once(people):
    ana = user_id(people, "ana@example.com")

    assert delete_account(people, ana) is True
    assert delete_account(people, ana) is False

    assert [row[0] for row in log_rows(people)].count("delete_account") == 1


def test_the_email_can_sign_up_again(people):
    delete_account(people, user_id(people, "ana@example.com"))

    add_person(people, "ana@example.com", "Ana Again")


# --- Migration 006 ----------------------------------------------------------


def test_006_keeps_the_log_lines_already_there(unmigrated, tmp_path):
    for path in migrations.MIGRATIONS.iterdir():
        if path.name < "006":
            shutil.copy(path, tmp_path / path.name)
    migrations.run_migrations(unmigrated, tmp_path)
    unmigrated.execute(
        "INSERT INTO accounts.admin_log (action, user_id, email, database) VALUES "
        "('verify_scout', 1, 'sami@example.com', 'metrikxi'), "
        "('list_reports', NULL, NULL, 'metrikxi')")
    before = log_rows(unmigrated)

    assert migrations.run_migrations(unmigrated) == [
        "006_account_deletion.sql", "007_contact_requests.sql",
        "008_request_contacts.sql",
        "009_request_reports.sql",
        "010_shadow_xi.sql", "011_consents.sql"]

    assert log_rows(unmigrated) == before


@pytest.mark.parametrize("action, number, email", [
    ("delete_account", 1, "ana@example.com"),  # a deletion keeps no address
    ("delete_account", None, None),            # and is always about an account
    ("list_reports", None, "ana@example.com"),
    ("disable", None, None),
])
def test_the_log_refuses(migrated, action, number, email):
    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(
            "INSERT INTO accounts.admin_log (action, user_id, email, database) "
            "VALUES (%s, %s, %s, 'metrikxi')", (action, number, email))
