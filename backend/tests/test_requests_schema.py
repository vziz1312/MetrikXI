"""The contact request table (migration 007). Every person here is invented.

These tests need the local database (docker compose up -d --wait) and run only
against metrikxi_test, through the migrated fixture.
"""

import itertools

import psycopg
import pytest
from auth_helpers import add_user
from test_talents_schema import publish

from app import migrations

COLUMNS = [
    "request_id", "public_id", "scout_user_id", "profile_id", "reason", "note", "status",
    "blocked", "created_at", "decided_at",
]
SCOUTS = itertools.count(1)


def scout(db):
    return add_user(db, email=f"scout{next(SCOUTS)}@example.com", role="scout")


def ask(db, scout_id, profile_id, *, reason="trial", note="We liked your clip.",
        status="pending", blocked=False, decided=None):
    """One request, straight into the table. `decided` is SQL, such as 'now()'."""
    decided = decided or ("now()" if status != "pending" else "NULL")
    return db.execute(
        "INSERT INTO talents.contact_requests "
        "(scout_user_id, profile_id, reason, note, status, blocked, decided_at) "
        f"VALUES (%s, %s, %s, %s, %s, %s, {decided}) RETURNING request_id",
        (scout_id, profile_id, reason, note, status, blocked),
    ).fetchone()[0]


def total(db):
    return db.execute("SELECT count(*) FROM talents.contact_requests").fetchone()[0]


@pytest.fixture
def pair(migrated):
    """A scout and the profile of a published talent."""
    return scout(migrated), publish(migrated)


# --- What exists ------------------------------------------------------------


def test_the_migration_is_numbered_007_and_creates_the_table(unmigrated):
    applied = migrations.run_migrations(unmigrated)

    assert "007_contact_requests.sql" in applied
    assert applied[-1] >= "007_contact_requests.sql"


def test_the_table_has_these_columns_and_no_others(migrated):
    names = [
        r[0] for r in migrated.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'talents' AND table_name = 'contact_requests' "
            "ORDER BY ordinal_position"
        )
    ]

    assert names == COLUMNS


def test_a_new_request_is_pending_and_open(migrated, pair):
    request_id = ask(migrated, *pair)

    row = migrated.execute(
        "SELECT status, blocked, decided_at, public_id IS NOT NULL, created_at IS NOT NULL "
        "FROM talents.contact_requests WHERE request_id = %s", (request_id,),
    ).fetchone()
    assert row == ("pending", False, None, True, True)


def test_every_request_gets_its_own_public_id(migrated, pair):
    scout_id, profile_id = pair
    first = ask(migrated, scout_id, profile_id, status="declined")
    second = ask(migrated, scout_id, profile_id)

    ids = migrated.execute(
        "SELECT public_id FROM talents.contact_requests WHERE request_id IN (%s, %s)",
        (first, second),
    ).fetchall()
    assert len({row[0] for row in ids}) == 2


# --- Reason and note --------------------------------------------------------


@pytest.mark.parametrize("reason", ["trial", "watch_match", "more_clips", "hello"])
def test_the_four_reasons_are_accepted(migrated, pair, reason):
    ask(migrated, *pair, reason=reason)

    assert total(migrated) == 1


@pytest.mark.parametrize("reason", ["", "Trial", "money", "other", "contact"])
def test_any_other_reason_is_refused(migrated, pair, reason):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, reason=reason)

    assert total(migrated) == 0


@pytest.mark.parametrize("note", [
    "x", "x" * 300, "Two lines.\nThe second one.", "Café, 10:00. Sousse: 14/12!",
])
def test_a_note_of_one_to_300_characters_is_accepted(migrated, pair, note):
    ask(migrated, *pair, note=note)

    assert total(migrated) == 1


@pytest.mark.parametrize("note", [
    "", " ", "\n\n", "x" * 301, "Call me <now>", "a<b", "tab\there", "bell\x07", "nul\x7f",
])
def test_an_empty_blank_long_or_marked_up_note_is_refused(migrated, pair, note):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, note=note)

    assert total(migrated) == 0


def test_a_note_is_required(migrated, pair):
    with pytest.raises(psycopg.errors.NotNullViolation):
        migrated.execute(
            "INSERT INTO talents.contact_requests (scout_user_id, profile_id, reason) "
            "VALUES (%s, %s, 'hello')", pair,
        )


# --- Status and the time it was decided ----------------------------------------


@pytest.mark.parametrize("status", ["accepted", "declined", "expired"])
def test_a_decided_request_has_a_decision_time(migrated, pair, status):
    ask(migrated, *pair, status=status)

    assert total(migrated) == 1


@pytest.mark.parametrize("status", ["accepted", "declined", "expired"])
def test_a_decided_request_without_a_decision_time_is_refused(migrated, pair, status):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, status=status, decided="NULL")


def test_a_pending_request_with_a_decision_time_is_refused(migrated, pair):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, status="pending", decided="now()")


def test_an_unknown_status_is_refused(migrated, pair):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, status="withdrawn")


def test_a_request_cannot_be_decided_before_it_was_made(migrated, pair):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, status="declined", decided="now() - interval '1 day'")


def test_answering_a_pending_request_is_one_update(migrated, pair):
    request_id = ask(migrated, *pair)

    migrated.execute(
        "UPDATE talents.contact_requests SET status = 'accepted', decided_at = now() "
        "WHERE request_id = %s", (request_id,),
    )

    assert migrated.execute(
        "SELECT status FROM talents.contact_requests WHERE request_id = %s", (request_id,)
    ).fetchone() == ("accepted",)


def test_putting_an_answered_request_back_to_pending_is_refused(migrated, pair):
    request_id = ask(migrated, *pair, status="declined")

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(
            "UPDATE talents.contact_requests SET status = 'pending' WHERE request_id = %s",
            (request_id,),
        )


# --- The block ----------------------------------------------------------------


def test_a_declined_request_can_carry_the_block(migrated, pair):
    ask(migrated, *pair, status="declined", blocked=True)

    assert migrated.execute("SELECT blocked FROM talents.contact_requests").fetchone() == (True,)


@pytest.mark.parametrize("status", ["pending", "accepted", "expired"])
def test_only_a_declined_request_can_be_blocked(migrated, pair, status):
    with pytest.raises(psycopg.errors.CheckViolation):
        ask(migrated, *pair, status=status, blocked=True)


# --- One open request per scout and talent -----------------------------------------


@pytest.mark.parametrize("first, second", [
    ("pending", "pending"), ("pending", "accepted"), ("accepted", "pending"),
    ("accepted", "accepted"),
])
def test_a_pair_cannot_have_two_open_requests(migrated, pair, first, second):
    ask(migrated, *pair, status=first)

    with pytest.raises(psycopg.errors.UniqueViolation):
        ask(migrated, *pair, status=second)

    assert total(migrated) == 1


@pytest.mark.parametrize("closed", ["declined", "expired"])
def test_after_a_request_is_closed_the_pair_may_have_a_new_one(migrated, pair, closed):
    ask(migrated, *pair, status=closed)

    ask(migrated, *pair, status="pending")

    assert total(migrated) == 2


def test_closed_requests_of_a_pair_may_pile_up(migrated, pair):
    for status in ("declined", "expired", "declined"):
        ask(migrated, *pair, status=status)

    assert total(migrated) == 3


def test_another_scout_may_ask_the_same_talent(migrated, pair):
    _, profile_id = pair
    ask(migrated, pair[0], profile_id)

    ask(migrated, scout(migrated), profile_id)

    assert total(migrated) == 2


def test_the_same_scout_may_ask_another_talent(migrated, pair):
    scout_id, _ = pair
    ask(migrated, scout_id, pair[1])

    ask(migrated, scout_id, publish(migrated))

    assert total(migrated) == 2


def test_closing_a_request_makes_room_for_the_next(migrated, pair):
    request_id = ask(migrated, *pair)
    migrated.execute(
        "UPDATE talents.contact_requests SET status = 'declined', decided_at = now() "
        "WHERE request_id = %s", (request_id,),
    )

    ask(migrated, *pair)

    assert total(migrated) == 2


# --- Who it points at ------------------------------------------------------------


def test_a_request_needs_a_real_scout_account_and_a_real_profile(migrated, pair):
    scout_id, profile_id = pair

    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        ask(migrated, 999999, profile_id)
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        ask(migrated, scout_id, 999999)


def test_deleting_the_scout_deletes_their_requests_and_leaves_the_talent(migrated, pair):
    scout_id, profile_id = pair
    other = scout(migrated)
    ask(migrated, scout_id, profile_id)
    kept = ask(migrated, other, profile_id)

    migrated.execute("DELETE FROM accounts.users WHERE user_id = %s", (scout_id,))

    left = migrated.execute("SELECT request_id FROM talents.contact_requests").fetchall()
    assert left == [(kept,)]
    assert migrated.execute("SELECT count(*) FROM talents.profiles").fetchone() == (1,)


def test_deleting_the_talent_deletes_the_requests_they_received(migrated, pair):
    scout_id, profile_id = pair
    ask(migrated, scout_id, profile_id)
    ask(migrated, scout_id, publish(migrated))  # another talent's, which stays
    owner = migrated.execute(
        "SELECT user_id FROM talents.profiles WHERE profile_id = %s", (profile_id,)
    ).fetchone()[0]

    migrated.execute("DELETE FROM accounts.users WHERE user_id = %s", (owner,))

    assert total(migrated) == 1
    assert migrated.execute(
        "SELECT count(*) FROM accounts.users WHERE user_id = %s", (scout_id,)
    ).fetchone() == (1,)


def test_deleting_a_profile_deletes_its_requests(migrated, pair):
    ask(migrated, *pair)

    migrated.execute("DELETE FROM talents.profiles WHERE profile_id = %s", (pair[1],))

    assert total(migrated) == 0


# --- What the table does not hold ------------------------------------------------------


def test_no_column_holds_a_contact_a_name_or_a_birth_date(migrated):
    names = [
        r[0] for r in migrated.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'talents' AND table_name = 'contact_requests'"
        )
    ]

    forbidden = ("email", "phone", "mobile", "whatsapp", "contact", "tel", "address",
                 "birth", "dob", "password", "name", "value")
    assert [n for n in names if any(word in n for word in forbidden)] == []


def test_migrating_a_database_that_has_requests_changes_nothing_about_them(unmigrated):
    migrations.run_migrations(unmigrated)
    scout_id, profile_id = scout(unmigrated), publish(unmigrated)
    ask(unmigrated, scout_id, profile_id, status="accepted")
    before = unmigrated.execute("SELECT * FROM talents.contact_requests").fetchall()

    assert migrations.run_migrations(unmigrated) == []

    assert unmigrated.execute("SELECT * FROM talents.contact_requests").fetchall() == before
