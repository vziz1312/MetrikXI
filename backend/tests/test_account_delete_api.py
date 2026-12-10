"""POST /auth/me/delete: deleting your own account. All people here are invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import logging

import pytest
from auth_helpers import GOOD, OTHER, count, log_in, new_browser, sign_up
from talent_helpers import FULL, PROFILE_URL, browser_for, make_talent, user_id

from app.repositories import accounts
from app.services import mailer, passwords
from app.talents import quiz_rules, report_repository, repository

URL = "/auth/me/delete"
ANA = "ana@example.com"
UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
GONE = {"detail": "That is no longer there. Reload the page."}


def delete(browser, password=GOOD, **options):
    return browser.post(URL, json={"password": password}, **options)


def signed_up(client, mailbox, role="player", email=ANA):
    """A real sign-up and log-in, so that there is a real password to type."""
    assert sign_up(client, email=email, role=role).status_code == 202
    assert log_in(client, email).status_code == 200
    mailbox.outbox.clear()  # the confirmation email
    return client


def is_there(db, email=ANA):
    return db.execute("SELECT count(*) FROM accounts.users WHERE email = %s",
                      (email,)).fetchone()[0] == 1


def publish(db, browser, email=ANA):
    assert browser.patch(PROFILE_URL, json=FULL).status_code == 200
    return str(db.execute(
        "UPDATE talents.profiles SET status = 'published', published_at = now() "
        "WHERE user_id = %s RETURNING public_id", (user_id(db, email),)).fetchone()[0])


def delete_by_hand(db, email=ANA):
    db.execute("DELETE FROM accounts.users WHERE email = %s", (email,))


# --- Deleting ---------------------------------------------------------------


@pytest.mark.parametrize("role", ["player", "scout"])
def test_a_player_or_scout_deletes_their_account(client, db, mailbox, role):
    signed_up(client, mailbox, role)

    response = delete(client)

    assert (response.status_code, response.content) == (204, b"")
    cookie = response.headers["set-cookie"]
    assert cookie.startswith('mx_session=""') and "Max-Age=0" in cookie
    assert not is_there(db)
    assert count(db, "sessions") == 0 and count(db, "email_tokens") == 0
    assert db.execute("SELECT action, email FROM accounts.admin_log").fetchall() == [
        ("delete_account", None)]


def test_the_old_cookie_stops_working_everywhere(client, db, mailbox):
    signed_up(client, mailbox)
    stolen = client.cookies.get("mx_session")
    second = new_browser()
    assert log_in(second).status_code == 200

    assert delete(client).status_code == 204

    client.cookies.set("mx_session", stolen)  # as if the browser had kept it
    for browser in (client, second):
        assert browser.get("/auth/me").status_code == 401
        assert browser.get("/talents/me").status_code == 401
        assert delete(browser).status_code == 401


def test_the_profile_gives_the_usual_404(client, db, mailbox):
    public_id = publish(db, signed_up(client, mailbox))
    assert new_browser().get(f"/talents/{public_id}").status_code == 200

    delete(client)

    gone, unknown = (new_browser().get(f"/talents/{each}") for each in (public_id, UNKNOWN_ID))
    assert (gone.status_code, gone.json()) == (404, unknown.json())


def test_the_email_can_sign_up_again(client, db, mailbox):
    signed_up(client, mailbox)
    first = user_id(db)
    delete(client)

    again = signed_up(new_browser(), mailbox)

    assert user_id(db) != first
    assert again.get("/talents/me").json() == {"profile": None}


def test_someone_else_is_untouched(client, db, mailbox):
    other = make_talent(db, "Ben B.", email="ben@example.com")
    signed_up(client, mailbox)

    delete(client)

    assert is_there(db, "ben@example.com")
    assert new_browser().get(f"/talents/{other}").status_code == 200


# --- The email --------------------------------------------------------------


def test_the_email_goes_to_them_after_the_deletion(client, db, mailbox, monkeypatch):
    signed_up(client, mailbox)
    there_when_sent = []

    def send(mail):
        there_when_sent.append(is_there(db))
        mailbox.outbox.append(mail)

    monkeypatch.setattr(mailbox, "send", send)

    delete(client)

    assert there_when_sent == [False]
    [mail] = mailbox.outbox
    assert (mail.to, mail.subject) == (ANA, "Your MetrikXI account was deleted")
    assert "Backup copies" in mail.body and "token" not in mail.body


def test_a_failing_mail_server_changes_nothing(client, db, mailbox, monkeypatch, caplog):
    signed_up(client, mailbox)

    def fail(mail):
        raise OSError(f"cannot reach the server for {ANA}")

    monkeypatch.setattr(mailbox, "send", fail)

    with caplog.at_level(logging.ERROR):
        response = delete(client)

    assert (response.status_code, response.content) == (204, b"")
    assert not is_there(db)
    assert "Could not send the account_deleted email: OSError" in caplog.text
    assert ANA not in caplog.text


def test_a_failed_deletion_sends_no_email(client, db, mailbox, monkeypatch):
    signed_up(client, mailbox)

    def fail(*arguments, **options):
        raise RuntimeError("the log cannot be written")

    monkeypatch.setattr(accounts, "write_admin_log", fail)

    with pytest.raises(RuntimeError):
        delete(client)

    assert is_there(db) and mailbox.outbox == []
    assert client.get("/auth/me").status_code == 200


# --- Who is refused ---------------------------------------------------------


def refused(db, mailbox, response, status):
    assert response.status_code == status
    assert is_there(db) and mailbox.outbox == []


def test_signed_out_is_refused(client, db, mailbox):
    signed_up(client, mailbox)

    refused(db, mailbox, delete(new_browser()), 401)


@pytest.mark.parametrize("origin", ["https://evil.example", "null", ""])
def test_a_foreign_origin_is_refused(client, db, mailbox, origin):
    signed_up(client, mailbox)

    refused(db, mailbox, delete(client, headers={"Origin": origin}), 403)


def test_an_admin_is_refused_even_with_the_right_password(client, db, mailbox):
    signed_up(client, mailbox)
    db.execute("UPDATE accounts.users SET role = 'admin'")

    refused(db, mailbox, delete(client), 403)


def test_only_json_with_a_password_and_nothing_else(client, db, mailbox):
    signed_up(client, mailbox)

    refused(db, mailbox, client.post(URL, data={"password": GOOD}), 415)
    refused(db, mailbox, client.post(URL, json={}), 422)
    refused(db, mailbox, client.post(URL, json={"password": ""}), 422)
    refused(db, mailbox, client.post(URL, json={"password": GOOD, "user_id": 1}), 422)
    refused(db, mailbox, client.post(URL, json={"password": "x" * 20000}), 413)


# --- The password and the limit ----------------------------------------------


def test_a_wrong_password_is_a_422_and_keeps_them_signed_in(client, db, mailbox):
    signed_up(client, mailbox)

    response = delete(client, OTHER)

    refused(db, mailbox, response, 422)
    assert response.json()["detail"][0]["msg"] == "Wrong password."
    assert OTHER not in response.text
    assert client.get("/auth/me").status_code == 200


def test_five_wrong_tries_then_even_the_right_one_waits(client, db, mailbox, clock):
    signed_up(client, mailbox)
    for _ in range(5):
        assert delete(client, OTHER).status_code == 422

    blocked = delete(client)

    refused(db, mailbox, blocked, 429)
    assert blocked.headers["retry-after"] == "900"
    clock.advance(minutes=15)
    assert delete(client).status_code == 204


def test_the_limit_follows_the_account_not_the_address(client, db, mailbox, clock):
    signed_up(client, mailbox)
    for _ in range(5):
        delete(client, OTHER)
    elsewhere = new_browser(client=("203.0.113.9", 50000))
    assert log_in(elsewhere).status_code == 200

    refused(db, mailbox, delete(elsewhere), 429)
    # Another account is not slowed down by it.
    assert delete(signed_up(new_browser(), mailbox, email="bob@example.com")).status_code == 204


def test_a_busy_server_counts_no_try(client, db, mailbox, monkeypatch):
    signed_up(client, mailbox)

    def busy(*arguments):
        raise passwords.TooBusy

    monkeypatch.setattr(passwords, "verify_password", busy)

    refused(db, mailbox, delete(client), 503)
    assert db.execute("SELECT count(*) FROM accounts.auth_attempts "
                      "WHERE action = 'delete_failures_user'").fetchone() == (0,)


# --- A write that meets a deletion -------------------------------------------
# Each test deletes the row at the worst moment: after the request has looked,
# before it writes. The answer is never a server error.


def before(monkeypatch, module, name, action):
    real = getattr(module, name)

    def wrapped(*arguments, **options):
        action()
        return real(*arguments, **options)

    monkeypatch.setattr(module, name, wrapped)


def after(monkeypatch, module, name, action):
    real = getattr(module, name)

    def wrapped(*arguments, **options):
        result = real(*arguments, **options)
        action()
        return result

    monkeypatch.setattr(module, name, wrapped)


@pytest.mark.parametrize("who", ["reported@example.com", "reporter@example.com"])
def test_a_report_while_either_account_is_deleted(client, db, monkeypatch, caplog, who):
    public_id = make_talent(db, "Target T.", email="reported@example.com")
    reporter = browser_for(db, "player", "reporter@example.com")
    after(monkeypatch, report_repository, "reportable", lambda: delete_by_hand(db, who))

    response = reporter.post(f"/talents/{public_id}/reports", json={"note": "Invented."})

    assert (response.status_code, response.json()) == (409, GONE)
    assert db.execute("SELECT count(*) FROM talents.profile_reports").fetchone() == (0,)
    assert who not in caplog.text


def test_a_first_profile_edit_while_the_account_is_deleted(client, db, monkeypatch):
    browser = browser_for(db, "player", ANA)
    before(monkeypatch, repository, "ensure_profile", lambda: delete_by_hand(db))

    response = browser.patch(PROFILE_URL, json=FULL)

    assert (response.status_code, response.json()) == (409, GONE)


def test_a_profile_edit_that_finds_the_profile_gone(client, db, monkeypatch):
    browser = browser_for(db, "player", ANA)
    assert browser.patch(PROFILE_URL, json=FULL).status_code == 200
    after(monkeypatch, repository, "ensure_profile", lambda: delete_by_hand(db))

    assert browser.patch(PROFILE_URL, json=FULL).status_code == 401


def test_a_quiz_answer_while_the_account_is_deleted(client, db, monkeypatch):
    browser = browser_for(db, "player", ANA)
    monkeypatch.setattr(quiz_rules, "clean_answers", lambda answers: [])
    before(monkeypatch, repository, "replace_quiz_answers", lambda: delete_by_hand(db))

    response = browser.put("/talents/me/quiz", json={"answers": {"side": "left"}})

    assert (response.status_code, response.json()) == (409, GONE)
