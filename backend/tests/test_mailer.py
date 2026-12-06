"""Sending email, and the settings behind it. Nothing leaves this computer:
the only mail server used here is a tiny one built inside the test.
"""

import email as email_parser
import logging
import smtplib
import socketserver
import threading

import pytest

from app import database, settings
from app.services import auth, mailer
from app.services.mailer import Mail, MemorySender, SmtpSender

MAIL = Mail(to="ana@example.com", subject="Hello", body="Open http://localhost:4200/x#token=abc\n")


# --- A small SMTP server, so that real smtplib code can be tried -----------


class Handler(socketserver.StreamRequestHandler):
    def reply(self, text):
        self.wfile.write(text.encode() + b"\r\n")

    def handle(self):
        self.reply("220 fake ready")
        while line := self.rfile.readline():
            word = line.decode().strip().upper()
            if word.startswith("DATA"):
                self.reply("354 go on")
                lines = []
                while (data := self.rfile.readline()) not in (b".\r\n", b""):
                    lines.append(data.decode())
                self.server.received.append("".join(lines))
                self.reply("250 queued")
            elif word.startswith("QUIT"):
                self.reply("221 bye")
                return
            else:
                self.reply("250 ok")


@pytest.fixture
def smtp_server():
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
    server.received = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()
    server.server_close()


def sender_for(server, **options):
    return SmtpSender("127.0.0.1", server.server_address[1], "MetrikXI <no-reply@metrikxi.local>",
                      **options)


def test_a_message_reaches_the_mail_server_whole(smtp_server):
    sender_for(smtp_server).send(MAIL)

    [raw] = smtp_server.received
    message = email_parser.message_from_string(raw)
    assert message["To"] == "ana@example.com"
    assert message["From"] == "MetrikXI <no-reply@metrikxi.local>"
    assert message["Subject"] == "Hello"
    assert "http://localhost:4200/x#token=abc" in message.get_payload()


@pytest.mark.parametrize("field", ["to", "subject"])
def test_a_line_break_cannot_add_a_header(smtp_server, field):
    evil = {"to": "ana@example.com", "subject": "Hello", "body": "text"}
    evil[field] += "\r\nBcc: stranger@example.com"

    with pytest.raises(ValueError):
        sender_for(smtp_server).send(Mail(**evil))

    assert smtp_server.received == []


def test_nothing_listening_is_an_error_for_the_sender(smtp_server):
    port = smtp_server.server_address[1]
    smtp_server.shutdown()
    smtp_server.server_close()

    with pytest.raises(OSError):
        SmtpSender("127.0.0.1", port, "x@metrikxi.local").send(MAIL)


# --- Other servers need an encrypted connection ----------------------------


class FakeSMTP:
    """Stands in for smtplib.SMTP, and notes what was done and in what order."""

    calls = []

    def __init__(self, host, port, timeout=None):
        FakeSMTP.calls = [("connect", host, port)]

    def __enter__(self):
        return self

    def __exit__(self, *details):
        return False

    def starttls(self, context=None):
        FakeSMTP.calls.append(("starttls", context is not None and context.verify_mode.name))

    def login(self, user, password):
        FakeSMTP.calls.append(("login", user, password))

    def send_message(self, message):
        FakeSMTP.calls.append(("send", message["To"]))


@pytest.fixture
def fake_smtp(monkeypatch):
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    return FakeSMTP


def test_another_host_gets_starttls_before_the_password_and_the_message(fake_smtp):
    SmtpSender("smtp.provider.example", 587, "x@metrikxi.example", "user", "s3cret").send(MAIL)

    assert fake_smtp.calls == [
        ("connect", "smtp.provider.example", 587),
        ("starttls", "CERT_REQUIRED"),  # and the certificate is checked
        ("login", "user", "s3cret"),
        ("send", "ana@example.com"),
    ]


def test_this_computer_needs_no_encryption(fake_smtp):
    SmtpSender("127.0.0.1", 1025, "x@metrikxi.local").send(MAIL)

    assert fake_smtp.calls == [("connect", "127.0.0.1", 1025), ("send", "ana@example.com")]


def test_the_password_is_never_shown():
    sender = SmtpSender("smtp.provider.example", 587, "x@metrikxi.example", "user", "s3cret")

    assert "s3cret" not in repr(sender) and "s3cret" not in str(sender)


# --- A failure stays quiet -------------------------------------------------


class Broken(mailer.EmailSender):
    def send(self, mail):
        raise ConnectionRefusedError(f"cannot reach the server for {mail.to}: {mail.body}")


def test_a_failed_send_is_logged_without_the_address_or_the_link(caplog):
    caplog.set_level(logging.DEBUG)

    mailer.send_safely(Broken(), MAIL, "password_reset")  # does not raise

    assert caplog.messages == ["Could not send the password_reset email: ConnectionRefusedError"]
    assert "ana@example.com" not in caplog.text and "abc" not in caplog.text


def test_a_good_send_is_not_logged(caplog):
    caplog.set_level(logging.DEBUG)
    memory = MemorySender()

    mailer.send_safely(memory, MAIL, "password_reset")

    assert memory.outbox == [MAIL]
    assert caplog.text == ""


# --- The emails ------------------------------------------------------------


def test_the_reset_email_says_what_it_is_and_what_to_do():
    mail = mailer.password_reset_mail("ana@example.com", "http://localhost:4200/reset-password#token=abc")

    assert mail.to == "ana@example.com"
    assert "reset" in mail.subject.lower()
    assert "http://localhost:4200/reset-password#token=abc" in mail.body
    assert "30 minutes" in mail.body and "works once" in mail.body
    assert "ignore this email" in mail.body


def test_the_confirmation_email_says_what_it_is_and_what_to_do():
    mail = mailer.email_verification_mail("ana@example.com", "http://localhost:4200/verify-email#token=abc")

    assert "confirm" in mail.subject.lower()
    assert "http://localhost:4200/verify-email#token=abc" in mail.body
    assert "30 minutes" in mail.body and "ignore this email" in mail.body


def test_the_time_in_the_emails_is_the_time_the_link_lasts():
    assert mailer.LINK_LIFETIME_TEXT == f"{int(auth.EMAIL_TOKEN_LIFETIME.total_seconds() // 60)} minutes"


# --- Settings --------------------------------------------------------------


@pytest.fixture
def no_env_file(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "BACKEND", tmp_path)
    for name in ("APP_BASE_URL", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM"):
        monkeypatch.delenv(name, raising=False)


def test_the_default_base_address_is_the_angular_dev_server(no_env_file):
    assert settings.app_base_url() == "http://localhost:4200"
    assert mailer.link("reset-password", "abc") == "http://localhost:4200/reset-password#token=abc"


@pytest.mark.parametrize("text, expected", [
    ("https://metrikxi.example", "https://metrikxi.example"),
    ("https://metrikxi.example/", "https://metrikxi.example"),
    (" https://metrikxi.example/app/ ", "https://metrikxi.example/app"),
    ("http://localhost:4200/", "http://localhost:4200"),
    ("http://127.0.0.1:4200", "http://127.0.0.1:4200"),
])
def test_a_good_base_address(no_env_file, monkeypatch, text, expected):
    monkeypatch.setenv("APP_BASE_URL", text)

    assert settings.app_base_url() == expected
    assert mailer.link("verify-email", "t") == f"{expected}/verify-email#token=t"


@pytest.mark.parametrize("text", [
    "", "metrikxi.example", "//metrikxi.example", "ftp://metrikxi.example",
    "javascript:alert(1)", "https://", "http://metrikxi.example",
    "https://metrikxi.example/?next=x", "https://metrikxi.example/#x",
    "https://user:pass@metrikxi.example",
])
def test_a_bad_base_address_is_an_error_not_a_guess(no_env_file, monkeypatch, text):
    monkeypatch.setenv("APP_BASE_URL", text)

    with pytest.raises(ValueError, match="APP_BASE_URL"):
        settings.app_base_url()


def test_the_default_mail_server_is_the_local_mailpit(no_env_file):
    assert settings.mail_settings() == {
        "host": "127.0.0.1", "port": 1025, "sender": "MetrikXI <no-reply@metrikxi.local>",
        "username": None, "password": None,
    }


def test_the_mail_server_can_be_chosen(no_env_file, monkeypatch):
    for name, value in [("SMTP_HOST", "smtp.provider.example"), ("SMTP_PORT", "587"),
                        ("SMTP_USER", "me"), ("SMTP_PASSWORD", "pw"),
                        ("MAIL_FROM", "MetrikXI <hello@metrikxi.example>")]:
        monkeypatch.setenv(name, value)

    assert settings.mail_settings() == {
        "host": "smtp.provider.example", "port": 587,
        "sender": "MetrikXI <hello@metrikxi.example>", "username": "me", "password": "pw"}


@pytest.mark.parametrize("port", ["abc", "0", "70000", "-1", "25.5", ""])
def test_a_bad_port_is_an_error(no_env_file, monkeypatch, port):
    monkeypatch.setenv("SMTP_PORT", port)

    with pytest.raises(ValueError, match="SMTP_PORT"):
        settings.mail_settings()


def test_the_default_sender_is_a_real_smtp_sender(no_env_file):
    sender = mailer.get_sender()

    assert isinstance(sender, SmtpSender) and repr(sender) == "SmtpSender(127.0.0.1:1025)"
