"""Password reset and address confirmation. Every person and password is invented,
and every email goes to a list in memory: nothing is sent anywhere.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test.
"""

import logging
import re
import threading
from datetime import timedelta

import pytest
from auth_helpers import GOOD, OTHER, count, log_in, new_browser, sign_up, signed_in

from app.main import app
from app.routers.auth import ACCOUNT_REQUEST_RECEIVED
from app.routers.recovery import (
    EMAIL_CONFIRMED, LINK_FAILED, PASSWORD_CHANGED, RESET_REQUESTED, VERIFICATION_REQUESTED,
)
from app.services import auth, mailer, passwords

NEW = "Mn4$rT8!new-phrase"
TOO_MANY = {"detail": "Too many attempts. Try again later."}
OWNER = ("203.0.113.5", 4001)
ATTACKER = ("198.51.100.66", 4000)


def ask_reset(client, email="ana@example.com", **options):
    return client.post("/auth/password-reset/request", json={"email": email}, **options)


def reset(client, token, password=NEW):
    return client.post("/auth/password-reset/confirm", json={"token": token, "password": password})


def confirm(client, token):
    return client.post("/auth/email-verification/confirm", json={"token": token})


def mails(mailbox, word):
    """The emails whose subject has this word."""
    return [m for m in mailbox.outbox if word in m.subject.lower()]


def token_in(mail):
    return re.search(r"#token=([A-Za-z0-9_-]+)", mail.body).group(1)


def last_token(mailbox, word):
    return token_in(mails(mailbox, word)[-1])


def counted(db, kind=""):
    rows = db.execute("SELECT action, sum(attempts)::int FROM accounts.auth_attempts "
                      "WHERE action LIKE %s GROUP BY action", (kind + "%",)).fetchall()
    return dict(rows)


def token_rows(db, purpose=None):
    return db.execute("SELECT purpose, token_hash, expires_at - created_at, used_at "
                      "FROM accounts.email_tokens WHERE %s::text IS NULL OR purpose = %s",
                      (purpose, purpose)).fetchall()


def expire_tokens(db):
    db.execute("UPDATE accounts.email_tokens SET created_at = now() - interval '2 hours', "
               "expires_at = now() - interval '1 hour'")


# --- Asking for a reset link -----------------------------------------------


def test_an_account_gets_a_reset_email_with_a_one_time_link(client, db, mailbox):
    sign_up(client)

    response = ask_reset(client)

    assert (response.status_code, response.json()) == (202, {"message": RESET_REQUESTED})
    [mail] = mails(mailbox, "reset")
    assert mail.to == "ana@example.com"
    assert mail.body.count("http") == 1
    assert re.search(r"http://localhost:4200/reset-password#token=[A-Za-z0-9_-]{43}\n", mail.body)
    for private in ("Ana Invented", "1990", GOOD, "argon2"):
        assert private not in mail.body + mail.subject


def test_only_a_hash_of_the_link_is_stored_and_it_lasts_thirty_minutes(client, db, mailbox):
    sign_up(client)
    ask_reset(client)

    [(purpose, stored, lifetime, used_at)] = token_rows(db, "password_reset")

    assert purpose == "password_reset" and used_at is None
    assert bytes(stored) == auth.hash_token(last_token(mailbox, "reset"))
    assert lifetime == auth.EMAIL_TOKEN_LIFETIME == timedelta(minutes=30)
    assert last_token(mailbox, "reset").encode() not in bytes(stored)


def test_the_email_goes_to_the_address_on_file_however_it_was_typed(client, db, mailbox):
    sign_up(client)

    ask_reset(client, " ANA@Example.com ")

    assert [m.to for m in mails(mailbox, "reset")] == ["ana@example.com"]


def test_the_reply_is_the_same_whether_or_not_there_is_an_account(client, db, mailbox):
    sign_up(client)
    sign_up(client, email="gone@example.com")
    db.execute("UPDATE accounts.users SET disabled_at = now() WHERE email = 'gone@example.com'")
    mailbox.outbox.clear()

    replies = [ask_reset(client, email) for email in
               ("ana@example.com", "nobody@example.com", "gone@example.com")]

    assert {(r.status_code, r.text) for r in replies} == {(202, replies[0].text)}
    headers = [{k: v for k, v in r.headers.items() if k != "date"} for r in replies]
    assert headers[0] == headers[1] == headers[2]
    assert [m.to for m in mailbox.outbox] == ["ana@example.com"]  # only the real, active account
    assert len(token_rows(db, "password_reset")) == 1


@pytest.mark.parametrize("email", ["", "ana", "ana@", "añá@example.com", "a" * 250 + "@example.com"])
def test_a_badly_written_address_is_refused_and_not_counted(client, db, clock, email):
    response = ask_reset(client, email)

    assert response.status_code == 422
    assert counted(db) == {}


def test_a_stranger_cannot_choose_where_the_link_points(client, db, mailbox):
    sign_up(client)

    ask_reset(client, headers={"Host": "evil.example", "X-Forwarded-Host": "evil.example",
                               "X-Forwarded-Proto": "https", "Forwarded": "host=evil.example"})

    [mail] = mails(mailbox, "reset")
    assert "evil.example" not in mail.body
    assert "http://localhost:4200/reset-password#token=" in mail.body


def test_the_link_is_built_from_the_configured_address(client, db, mailbox, monkeypatch):
    monkeypatch.setenv("APP_BASE_URL", "https://metrikxi.example/")
    sign_up(client)

    ask_reset(client)

    assert "https://metrikxi.example/reset-password#token=" in mails(mailbox, "reset")[0].body
    assert "https://metrikxi.example/verify-email#token=" in mails(mailbox, "confirm")[0].body


def test_a_new_link_replaces_the_old_one(client, db, mailbox):
    sign_up(client)
    ask_reset(client)
    ask_reset(client)
    old, new = (token_in(m) for m in mails(mailbox, "reset"))

    assert reset(client, old).status_code == 400
    assert reset(client, new).status_code == 200


def test_a_mail_server_that_fails_changes_nothing_the_caller_can_see(client, db, mailbox, caplog):
    class Broken(mailer.EmailSender):
        def send(self, mail):
            raise RuntimeError("the mail server is down")

    sign_up(client)
    working = ask_reset(client, "nobody@example.com")
    app.dependency_overrides[mailer.get_sender] = lambda: Broken()
    caplog.set_level(logging.DEBUG)

    failing = ask_reset(client)

    assert (failing.status_code, failing.text) == (working.status_code, working.text)
    ours = [r.getMessage() for r in caplog.records if r.name == "metrikxi"]
    assert ours == ["Could not send the password_reset email: RuntimeError"]
    assert "ana@example.com" not in caplog.text and "reset-password" not in caplog.text


# --- Limits on reset emails ------------------------------------------------


def test_the_fourth_request_for_one_address_in_an_hour_is_refused(client, db, clock, mailbox):
    sign_up(client)
    for _ in range(3):
        assert ask_reset(client).status_code == 202

    response = ask_reset(client)

    assert (response.status_code, response.json()) == (429, TOO_MANY)
    assert response.headers["retry-after"] == str(60 * 60)
    assert len(mails(mailbox, "reset")) == 3


def test_an_address_with_no_account_is_limited_in_the_same_way(client, db, clock):
    for _ in range(3):
        assert ask_reset(client, "nobody@example.com").status_code == 202

    assert ask_reset(client, "nobody@example.com").status_code == 429


def test_the_address_limit_holds_whoever_asks(client, db, clock):
    sign_up(client)
    for _ in range(3):
        ask_reset(new_browser(client=ATTACKER))

    assert ask_reset(new_browser(client=OWNER)).status_code == 429


def test_ten_requests_from_one_network_address_in_an_hour_is_the_most(client, db, clock):
    for number in range(10):
        assert ask_reset(client, f"person{number}@example.com").status_code == 202

    assert ask_reset(client, "person11@example.com").status_code == 429
    assert ask_reset(new_browser(client=OWNER), "person11@example.com").status_code == 202


def test_a_refusal_for_the_address_does_not_use_up_the_network_budget(client, db, clock):
    for _ in range(3):
        ask_reset(client)
    assert ask_reset(client).status_code == 429

    assert counted(db, "reset") == {"reset_ip": 3, "reset_email": 4}


def test_requests_are_allowed_again_after_the_hour(client, db, clock, mailbox):
    sign_up(client)
    for _ in range(4):
        ask_reset(client)

    clock.advance(hours=1)

    assert ask_reset(client).status_code == 202


# --- Using the reset link --------------------------------------------------


def start_reset(client, mailbox):
    sign_up(client)
    ask_reset(client)
    return last_token(mailbox, "reset")


def test_a_reset_sets_the_new_password_and_the_old_one_stops_working(client, db, mailbox):
    token = start_reset(client, mailbox)

    response = reset(client, token)

    assert (response.status_code, response.json()) == (200, {"message": PASSWORD_CHANGED})
    assert log_in(client, password=GOOD).status_code == 401
    assert log_in(client, password=NEW).status_code == 200
    assert "ana@example.com" not in response.text and "set-cookie" not in response.headers


def test_a_reset_logs_out_every_browser(client, db, mailbox):
    start_reset(client, mailbox)
    first, second = new_browser(), new_browser()
    assert log_in(first).status_code == log_in(second).status_code == 200
    ask_reset(client)

    assert reset(client, last_token(mailbox, "reset")).status_code == 200

    assert first.get("/auth/me").status_code == second.get("/auth/me").status_code == 401
    assert count(db, "sessions") == 0


def test_a_link_works_only_once(client, db, mailbox):
    token = start_reset(client, mailbox)
    assert reset(client, token).status_code == 200

    again = reset(new_browser(), token, OTHER)

    assert (again.status_code, again.json()) == (400, {"detail": LINK_FAILED})
    assert log_in(client, password=NEW).status_code == 200  # the second attempt changed nothing


def test_every_other_reset_link_is_gone_after_a_reset(client, db, mailbox):
    start_reset(client, mailbox)
    ask_reset(client)

    reset(client, last_token(mailbox, "reset"))

    assert token_rows(db, "password_reset") == []


@pytest.mark.parametrize("how", ["unknown", "expired", "used", "other_kind", "disabled"])
def test_a_link_that_does_not_work_gets_one_plain_answer(client, db, mailbox, how):
    token = start_reset(client, mailbox)
    if how == "unknown":
        token = auth.new_email_token()
    elif how == "expired":
        expire_tokens(db)
    elif how == "used":
        reset(client, token)
    elif how == "other_kind":  # the address-confirmation link cannot reset a password
        token = last_token(mailbox, "confirm")
    elif how == "disabled":
        db.execute("UPDATE accounts.users SET disabled_at = now()")

    response = reset(client, token, OTHER)

    assert (response.status_code, response.json()) == (400, {"detail": LINK_FAILED})
    assert log_in(client, password=OTHER).status_code == 401  # the password was not changed


@pytest.mark.parametrize("password, reason", [
    ("short", "at least 10"),
    ("1234567890", "too common"),
    ("ana@example.com", "different from your email"),
    ("kV9#" * 33, "at most 128"),
])
def test_a_weak_new_password_is_refused_and_the_link_still_works(client, db, mailbox, password, reason):
    token = start_reset(client, mailbox)

    response = reset(client, token, password)

    assert response.status_code == 422
    assert reason in response.json()["detail"][0]["msg"]
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert log_in(client, password=GOOD).status_code == 200  # nothing changed
    assert reset(client, token).status_code == 200  # and the link was not used up


def test_a_reset_changes_only_the_password_and_the_confirmation(client, db, mailbox):
    token = start_reset(client, mailbox)
    columns = "email, role, display_name, date_of_birth, disabled_at"
    before = db.execute(f"SELECT {columns} FROM accounts.users").fetchone()

    reset(client, token)

    assert db.execute(f"SELECT {columns} FROM accounts.users").fetchone() == before


def test_a_reset_confirms_the_address(client, db, mailbox):
    token = start_reset(client, mailbox)
    assert db.execute("SELECT email_verified_at FROM accounts.users").fetchone() == (None,)

    reset(client, token)

    assert db.execute("SELECT email_verified_at IS NOT NULL FROM accounts.users").fetchone() == (True,)
    log_in(client, password=NEW)
    assert client.get("/auth/me").json()["email_verified"] is True


def test_a_reset_keeps_an_earlier_confirmation_date_and_drops_the_unused_confirmation_link(
        client, db, mailbox):
    token = start_reset(client, mailbox)
    unused_confirmation = last_token(mailbox, "confirm")
    db.execute("UPDATE accounts.users SET email_verified_at = now() - interval '3 days'")
    earlier = db.execute("SELECT email_verified_at FROM accounts.users").fetchone()[0]

    reset(client, token)

    assert db.execute("SELECT email_verified_at FROM accounts.users").fetchone()[0] == earlier
    assert token_rows(db, "email_verification") == []
    assert confirm(client, unused_confirmation).status_code == 400


@pytest.mark.parametrize("how", ["weak password", "unknown link", "expired link"])
def test_a_reset_that_fails_confirms_nothing(client, db, mailbox, how):
    token = start_reset(client, mailbox)
    if how == "unknown link":
        token = auth.new_email_token()
    elif how == "expired link":
        expire_tokens(db)

    reset(client, token, "short" if how == "weak password" else NEW)

    assert db.execute("SELECT email_verified_at FROM accounts.users").fetchone() == (None,)


def test_two_requests_with_one_link_cannot_both_succeed(client, db, mailbox):
    token = start_reset(client, mailbox)
    results = []
    start = threading.Barrier(2)

    def go(password):
        browser = new_browser()
        start.wait()
        results.append(reset(browser, token, password).status_code)

    threads = [threading.Thread(target=go, args=(password,)) for password in (NEW, OTHER)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [200, 400]
    winner = NEW if log_in(client, password=NEW).status_code == 200 else OTHER
    assert log_in(new_browser(), password=winner).status_code == 200


def test_a_reset_does_not_repeat_what_was_sent(client, db, mailbox):
    response = client.post("/auth/password-reset/confirm", json={
        "token": "secret-token-xyz", "password": "secret-password-xyz", "extra": "secret-extra"})

    assert response.status_code == 422
    for secret in ("secret-token-xyz", "secret-password-xyz", "secret-extra"):
        assert secret not in response.text


def test_a_busy_server_does_not_use_up_the_link_or_the_count(client, db, mailbox, clock, monkeypatch):
    token = start_reset(client, mailbox)
    slots = threading.BoundedSemaphore(1)
    slots.acquire()
    monkeypatch.setattr(passwords, "WAIT_SECONDS", 0.05)
    with monkeypatch.context() as busy:
        busy.setattr(passwords, "_slots", slots)
        response = reset(client, token)

    assert response.status_code == 503
    assert counted(db, "link_failures") == {}
    assert reset(client, token).status_code == 200  # the link was kept


def test_failed_links_are_limited_and_a_working_link_gives_its_count_back(client, db, mailbox, clock):
    token = start_reset(client, mailbox)
    for _ in range(9):
        assert reset(client, auth.new_email_token()).status_code == 400
    assert reset(client, token).status_code == 200  # a working link is no failure

    assert reset(client, auth.new_email_token()).status_code == 400  # the 10th failure
    response = reset(client, auth.new_email_token())

    assert (response.status_code, response.json()) == (429, TOO_MANY)
    assert response.headers["retry-after"] == str(60 * 60)
    clock.advance(hours=1)
    assert reset(client, auth.new_email_token()).status_code == 400


# --- Confirming the address ------------------------------------------------


def test_signing_up_sends_one_confirmation_email(client, db, mailbox):
    response = sign_up(client)

    assert response.json() == {"message": ACCOUNT_REQUEST_RECEIVED}
    [mail] = mails(mailbox, "confirm")
    assert mail.to == "ana@example.com"
    assert re.search(r"http://localhost:4200/verify-email#token=[A-Za-z0-9_-]{43}\n", mail.body)
    [(purpose, stored, lifetime, used_at)] = token_rows(db)
    assert (purpose, used_at) == ("email_verification", None)
    assert bytes(stored) == auth.hash_token(token_in(mail))
    assert lifetime == auth.EMAIL_TOKEN_LIFETIME


def test_signing_up_with_a_taken_address_sends_nothing_and_says_the_same(client, db, mailbox):
    first = sign_up(client)
    mailbox.outbox.clear()

    second = sign_up(client, password=OTHER)

    assert (second.status_code, second.text) == (first.status_code, first.text)
    assert mailbox.outbox == []
    assert len(token_rows(db)) == 1


def test_a_refused_sign_up_sends_nothing(client, db, mailbox):
    sign_up(client, password="short")

    assert mailbox.outbox == [] and count(db) == 0


def test_the_link_confirms_the_address_once(client, db, mailbox):
    sign_up(client)
    token = last_token(mailbox, "confirm")
    log_in(client)
    assert client.get("/auth/me").json()["email_verified"] is False

    response = confirm(new_browser(), token)  # opened in another browser: no login needed

    assert (response.status_code, response.json()) == (200, {"message": EMAIL_CONFIRMED})
    assert client.get("/auth/me").json()["email_verified"] is True
    assert confirm(new_browser(), token).status_code == 400


@pytest.mark.parametrize("how", ["unknown", "expired", "other_kind", "disabled"])
def test_a_confirmation_link_that_does_not_work_gets_one_plain_answer(client, db, mailbox, how):
    sign_up(client)
    ask_reset(client)
    token = last_token(mailbox, "confirm")
    if how == "unknown":
        token = auth.new_email_token()
    elif how == "expired":
        expire_tokens(db)
    elif how == "other_kind":
        token = last_token(mailbox, "reset")
    elif how == "disabled":
        db.execute("UPDATE accounts.users SET disabled_at = now()")

    response = confirm(client, token)

    assert (response.status_code, response.json()) == (400, {"detail": LINK_FAILED})
    assert db.execute("SELECT email_verified_at FROM accounts.users").fetchone() == (None,)


def test_confirming_again_keeps_the_first_date(client, db, mailbox):
    signed_in(client, db)
    confirm(client, last_token(mailbox, "confirm"))
    first = db.execute("SELECT email_verified_at FROM accounts.users").fetchone()[0]
    client.post("/auth/email-verification/request")  # not sent: already confirmed
    db.execute("INSERT INTO accounts.email_tokens (token_hash, user_id, purpose, expires_at) "
               "SELECT %s, user_id, 'email_verification', now() + interval '10 minutes' "
               "FROM accounts.users", (auth.hash_token("late"),))

    assert confirm(client, "late").status_code == 200

    assert db.execute("SELECT email_verified_at FROM accounts.users").fetchone()[0] == first


def test_the_link_can_be_sent_again_to_someone_signed_in(client, db, mailbox):
    signed_in(client, db)
    old = last_token(mailbox, "confirm")

    response = client.post("/auth/email-verification/request")

    assert (response.status_code, response.json()) == (202, {"message": VERIFICATION_REQUESTED})
    assert len(mails(mailbox, "confirm")) == 2
    assert confirm(client, old).status_code == 400  # the new link replaced it
    assert confirm(client, last_token(mailbox, "confirm")).status_code == 200


def test_nothing_is_sent_to_an_address_already_confirmed(client, db, mailbox):
    signed_in(client, db)
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    mailbox.outbox.clear()

    response = client.post("/auth/email-verification/request")

    assert (response.status_code, response.json()) == (202, {"message": VERIFICATION_REQUESTED})
    assert mailbox.outbox == []


def test_sending_the_link_again_needs_a_login(client, db, mailbox):
    sign_up(client)
    mailbox.outbox.clear()

    response = client.post("/auth/email-verification/request")

    assert response.status_code == 401
    assert mailbox.outbox == []


def test_the_link_can_be_sent_again_only_three_times_an_hour(client, db, mailbox, clock):
    signed_in(client, db)
    for _ in range(3):
        assert client.post("/auth/email-verification/request").status_code == 202

    response = client.post("/auth/email-verification/request")

    assert (response.status_code, response.json()) == (429, TOO_MANY)
    assert response.headers["retry-after"] == str(60 * 60)
    clock.advance(hours=1)
    assert client.post("/auth/email-verification/request").status_code == 202


def test_failed_confirmation_links_are_limited(client, db, mailbox, clock):
    for _ in range(10):
        assert confirm(client, auth.new_email_token()).status_code == 400

    assert confirm(client, auth.new_email_token()).status_code == 429


# --- Every change is checked the same way ----------------------------------

POSTS = [
    ("/auth/password-reset/request", {"email": "ana@example.com"}),
    ("/auth/password-reset/confirm", {"token": "t", "password": "kV9#xQ2$pL-fish"}),
    ("/auth/email-verification/request", None),
    ("/auth/email-verification/confirm", {"token": "t"}),
]


@pytest.mark.parametrize("url, body", POSTS)
def test_a_change_from_another_origin_is_refused(client, db, mailbox, url, body):
    sign_up(client)
    mailbox.outbox.clear()

    response = new_browser().post(url, json=body, headers={"Origin": "https://evil.example"})

    assert response.status_code == 403
    assert mailbox.outbox == [] and counted(db, "reset") == {}


@pytest.mark.parametrize("url, body", [p for p in POSTS if p[1]])
def test_only_json_is_accepted(client, db, url, body):
    response = client.post(url, content="a=b", headers={"Content-Type": "text/plain"})

    assert response.status_code == 415


@pytest.mark.parametrize("url", ["/auth/password-reset/request", "/auth/email-verification/confirm"])
def test_an_extra_field_is_refused(client, db, url):
    assert client.post(url, json={"email": "a@example.com", "token": "t", "admin": True}).status_code == 422


# --- The wording of the replies ----------------------------------------------


def test_the_replies_are_short_fixed_sentences_that_never_say_whether_an_account_exists():
    """Each is one constant, so it is the same for every address."""
    assert ACCOUNT_REQUEST_RECEIVED == (
        "Your request was received. Email is not switched on yet, "
        "so no confirmation link was sent. You can log in now.")
    assert RESET_REQUESTED == (
        "Request received. Email is not switched on yet, so no link was sent to your inbox.")
    assert VERIFICATION_REQUESTED == RESET_REQUESTED
    for text in (ACCOUNT_REQUEST_RECEIVED, RESET_REQUESTED, VERIFICATION_REQUESTED):
        assert "Email is not switched on yet" in text
        # No promise of an email, and no word about an account: it holds for every address.
        for promise in ("on its way", "check your inbox", "emailed you", "has an account"):
            assert promise not in text.lower()
