"""The one email a player gets about a new request.

Every person here is invented. Nothing is really sent: the mailbox fixture keeps
the messages. These tests need the local database and run only against
metrikxi_test.
"""

import logging

import pytest
from auth_helpers import new_browser
from request_helpers import UNKNOWN_ID, add_request, scout, send, stored
from talent_helpers import browser_for, make_talent, user_id

from app.main import app
from app.services import mailer

PLAYER = "ziad.owner@example.com"
SUBJECT = "You have a new request on MetrikXI"
BODY = (
    "A verified scout sent you a request.\n\n"
    "Log in to read it:\nhttp://localhost:4200/open-talent/requests\n\n"
    "You do not have to answer. Nobody gets your contact unless you share it. "
    "MetrikXI never asks for money.\n"
)


@pytest.fixture(autouse=True)
def local_mail(monkeypatch):
    """The development inbox, whatever backend/.env says on this computer."""
    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("SMTP_PORT", "1025")


def confirmed_player(db, email=PLAYER, **profile):
    public_id = make_talent(db, email=email, **profile)
    db.execute("UPDATE accounts.users SET email_verified_at = now() WHERE email = %s", (email,))
    return public_id


@pytest.fixture
def target(client, db):
    return confirmed_player(db)


def test_a_new_request_sends_this_one_email(db, target, mailbox):
    assert send(scout(db)[0], target).status_code == 201

    [mail] = mailbox.outbox
    assert (mail.to, mail.subject, mail.body) == (PLAYER, SUBJECT, BODY)


def test_it_holds_nothing_about_the_scout_the_message_or_the_player(db, client, mailbox):
    public_id = confirmed_player(
        db, name="Ziad Zarrouk", city="Kairouan", current_club="Invented Rovers",
        bio="Quick winger.", position="LW")
    sender = scout(db, email="sami.secret@example.com")[0]
    db.execute("UPDATE accounts.users SET display_name = 'Sami Invented' WHERE email = %s",
               ("sami.secret@example.com",))

    response = send(sender, public_id, "Come to our pitch on Friday.", "watch_match")

    [mail] = mailbox.outbox
    said = f"{mail.subject}\n{mail.body}".lower()
    for forbidden in (
        "sami", "secret", "@",                                    # the scout, any address
        "pitch", "friday", "watch", "match",                      # the note and the reason
        "ziad", "zarrouk", "kairouan", "rovers", "winger", "lw",  # the player and profile
        public_id, response.json()["request_id"],
    ):
        assert forbidden.lower() not in said, forbidden
    assert said.count("http") == 1
    assert "?" not in mail.body and "#" not in mail.body and "token" not in said


def test_one_in_any_24_hours_for_each_player(db, target, mailbox, clock):
    other = confirmed_player(db, "lina@example.com")

    for hours, expected in ((0, 1), (13, 1), (10, 1)):  # noon, 01:00, 11:00 next day
        clock.advance(hours=hours)
        assert send(scout(db)[0], target).status_code == 201
        assert len(mailbox.outbox) == expected, hours
    assert send(scout(db)[0], other).status_code == 201
    assert [mail.to for mail in mailbox.outbox] == [PLAYER, "lina@example.com"]

    clock.advance(hours=1)  # exactly 24 hours after the first
    assert send(scout(db)[0], target).status_code == 201
    assert [mail.to for mail in mailbox.outbox][2:] == [PLAYER]


def test_a_failed_send_changes_nothing_about_the_reply(db, target, mailbox, caplog):
    class Broken(mailer.EmailSender):
        def send(self, mail):
            raise OSError(f"could not reach the server for {mail.to}")

    working = send(scout(db)[0], confirmed_player(db, "lina@example.com"))
    app.dependency_overrides[mailer.get_sender] = lambda: Broken()
    caplog.set_level(logging.DEBUG)

    failed = send(scout(db)[0], target)

    assert (failed.status_code, set(failed.json())) == (working.status_code, set(working.json()))
    assert failed.headers.keys() == working.headers.keys()
    assert len(stored(db)) == 2
    assert "Could not send the new_request email: OSError" in caplog.text
    assert PLAYER not in caplog.text


def test_no_email_when_the_request_is_refused(db, target, mailbox, clock):
    draft = confirmed_player(db, "draft@example.com", status="draft")
    declined_by = scout(db)
    add_request(db, declined_by[1], target, status="declined", decided_days_ago=1)
    open_with = scout(db)
    add_request(db, open_with[1], target)

    refused = [
        send(new_browser(), target),                                  # 401
        send(browser_for(db, "player"), target),                      # 403
        send(scout(db, checked=False)[0], target),                    # 403
        send(scout(db)[0], target, ""),                               # 422
        send(scout(db)[0], target, "Call 20 123 456"),                # 422
        send(scout(db)[0], UNKNOWN_ID),                               # 404
        send(scout(db)[0], draft),                                    # 404
        send(open_with[0], target),                                   # 409 open
        send(declined_by[0], target),                                 # 409 not possible
    ]
    busy = scout(db)[0]
    for _ in range(3):
        send(busy, UNKNOWN_ID)
    refused.append(send(busy, target))                                # 429

    assert [r.status_code for r in refused] == [401, 403, 403, 422, 422, 404, 404, 409, 409, 429]
    assert mailbox.outbox == []
    # None of them used up the day's email either.
    assert send(scout(db)[0], target).status_code == 201
    assert [mail.to for mail in mailbox.outbox] == [PLAYER]


def test_no_email_to_an_address_that_is_not_confirmed(db, client, mailbox):
    public_id = make_talent(db, email=PLAYER)

    assert send(scout(db)[0], public_id).status_code == 201
    assert mailbox.outbox == []


def test_no_email_through_a_real_mail_server(db, target, mailbox, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")

    assert send(scout(db)[0], target).status_code == 201
    assert mailbox.outbox == []

    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    assert send(scout(db)[0], target).status_code == 201
    assert len(mailbox.outbox) == 1  # the held one used up nothing


def test_the_counter_holds_no_address(db, target, mailbox):
    send(scout(db)[0], target)

    rows = db.execute("SELECT * FROM accounts.auth_attempts "
                      "WHERE action = 'contact_request_mail'").fetchall()
    assert len(rows) == 1
    assert PLAYER not in str(rows) and str(user_id(db, PLAYER)) != str(rows[0][1])
