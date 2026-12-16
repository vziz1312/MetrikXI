"""Stored consent at sign-up (migration 011). All people here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import pytest
from auth_helpers import GOOD, KNOWN_VERSION, add_user, count, log_in, sign_up

from app import consent
from app.repositories import accounts

SENTENCE = "Reload the page and try again."


def consents(db):
    return db.execute(
        "SELECT u.email, c.document, c.version, c.age_confirmed, c.accepted_at IS NOT NULL "
        "FROM accounts.consents c JOIN accounts.users u USING (user_id)"
    ).fetchall()


def test_the_only_known_version_is_the_real_notice():
    assert consent.PRIVACY_VERSIONS == ("2026-12-16",)
    assert KNOWN_VERSION == "2026-12-16"


def test_a_new_account_gets_one_row_with_the_version_it_sent(client, db):
    assert sign_up(client).status_code == 202

    assert consents(db) == [("ana@example.com", "privacy", KNOWN_VERSION, True, True)]


def test_the_row_holds_nothing_else(db):
    columns = db.execute(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_schema = 'accounts' AND table_name = 'consents'"
    ).fetchall()

    assert {c[0] for c in columns} == {
        "user_id", "document", "version", "accepted_at", "age_confirmed"}


def test_a_missing_version_is_a_422_and_makes_no_account(client, db):
    body = {"email": "ana@example.com", "password": "kV9#xQ2$pL-fish", "role": "player",
            "display_name": "Ana", "date_of_birth": "1990-01-01"}

    response = client.post("/auth/register", json=body)

    assert response.status_code == 422
    assert response.json()["detail"][0]["code"] == "required"
    assert count(db) == 0 and consents(db) == []


@pytest.mark.parametrize("version", ["", "2020-01-01", "PLACEHOLDER-UNAPPROVED"])
def test_an_unknown_version_is_a_422_with_the_reload_sentence(client, db, version):
    response = sign_up(client, consent_version=version)

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert [(d["loc"], d["msg"], d["code"]) for d in detail] == [
        (["body", "consent_version"], SENTENCE, "invalid_value")]
    assert "PLACEHOLDER" not in response.text and "2020" not in response.text
    assert count(db) == 0 and consents(db) == []


def test_a_huge_version_is_a_422_too(client, db):
    assert sign_up(client, consent_version="x" * 5000).status_code == 422
    assert count(db) == 0 and consents(db) == []


@pytest.mark.parametrize("value", [None, 1, ["x"], {"a": 1}])
def test_a_version_that_is_not_text_is_a_422(client, db, value):
    assert sign_up(client, consent_version=value).status_code == 422
    assert count(db) == 0 and consents(db) == []


def test_an_underage_sign_up_stores_nothing(client, db):
    response = sign_up(client, date_of_birth="2025-01-01")

    assert response.status_code == 422
    assert count(db) == 0 and consents(db) == []


def test_a_taken_email_gets_the_same_answer_and_writes_no_row(client, db):
    first = sign_up(client)
    before = consents(db)
    second = sign_up(client)

    assert (second.status_code, second.json()) == (first.status_code, first.json())
    assert count(db) == 1
    assert consents(db) == before and len(before) == 1


def test_a_taken_email_writes_no_row_even_with_another_version_sent(client, db, monkeypatch):
    sign_up(client)
    monkeypatch.setattr(consent, "PRIVACY_VERSIONS", (KNOWN_VERSION, "second-version"))

    assert sign_up(client, consent_version="second-version").status_code == 202

    assert [row[2] for row in consents(db)] == [KNOWN_VERSION]


def test_the_account_and_its_row_stand_or_fall_together(client, db, monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(accounts, "record_consent", broken)

    with pytest.raises(RuntimeError):
        sign_up(client)

    assert count(db) == 0 and consents(db) == []


def test_nothing_about_it_shows_in_auth_me(client, db):
    sign_up(client)
    log_in(client)

    me = client.get("/auth/me").json()

    assert "consent" not in str(me).lower() and "version" not in str(me).lower()
    assert KNOWN_VERSION not in str(me)


def test_an_account_from_before_has_no_row_and_nothing_is_filled_in(client, db):
    add_user(db, email="old@example.com")

    assert consents(db) == []


def test_deleting_the_account_deletes_the_row(client, db):
    sign_up(client)
    sign_up(client, email="ben@example.com", display_name="Ben Invented")
    log_in(client)

    assert client.post("/auth/me/delete", json={"password": GOOD}).status_code == 204

    assert [row[0] for row in consents(db)] == ["ben@example.com"]
