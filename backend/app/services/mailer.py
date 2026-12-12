"""Sending email. Only the standard library is used.

Two senders sit behind one interface, so the rest of the code never knows which:
SmtpSender talks to a mail server (Mailpit in development) and MemorySender keeps
messages in a list, for tests.

Some emails here carry a secret link. Nothing in this module logs a message, an
address or a link.
"""

import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage

from app import settings

logger = logging.getLogger("metrikxi")

LINK_LIFETIME_TEXT = "30 minutes"  # keep in step with the token lifetime in the router


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    body: str


class EmailSender:
    """The interface: send one plain-text message."""

    def send(self, mail):
        raise NotImplementedError


class MemorySender(EmailSender):
    def __init__(self):
        self.outbox = []

    def send(self, mail):
        self.outbox.append(mail)


class SmtpSender(EmailSender):
    """Plain SMTP to the local Mailpit; for any other host it insists on STARTTLS first."""

    def __init__(self, host, port, sender, username=None, password=None):
        self.host, self.port, self.sender = host, port, sender
        self.username, self.password = username, password

    def __repr__(self):  # never shows the password
        return f"SmtpSender({self.host}:{self.port})"

    def send(self, mail):
        message = EmailMessage()  # refuses a line break in any header
        message["From"] = self.sender
        message["To"] = mail.to
        message["Subject"] = mail.subject
        message.set_content(mail.body)

        with smtplib.SMTP(self.host, self.port, timeout=10) as server:
            if self.host not in settings.LOCAL_HOSTS:
                server.starttls(context=ssl.create_default_context())  # no passwords in the clear
            if self.username:
                server.login(self.username, self.password or "")
            server.send_message(message)


def get_sender():
    """The sender to use. A FastAPI dependency, so a test can swap it."""
    return SmtpSender(**settings.mail_settings())


def send_safely(sender, mail, what):
    """Send, and never let a failure show. Used after the reply has gone.

    The person must get the same reply whether or not an email could go out, or
    whether there was an account at all. The log says what failed, not to whom.
    """
    try:
        sender.send(mail)
    except Exception as error:  # a mail server can fail in many ways
        logger.error("Could not send the %s email: %s", what, type(error).__name__)


def password_reset_mail(to, link):
    return Mail(
        to=to,
        subject="Reset your MetrikXI password",
        body=(
            "Someone asked to reset the password of the MetrikXI account for this address.\n\n"
            f"To choose a new password, open this link within {LINK_LIFETIME_TEXT}:\n{link}\n\n"
            "The link works once. If you did not ask for this, ignore this email: "
            "your password has not changed.\n"
        ),
    )


def email_verification_mail(to, link):
    return Mail(
        to=to,
        subject="Confirm your email address for MetrikXI",
        body=(
            "Confirm that this address is yours by opening this link "
            f"within {LINK_LIFETIME_TEXT}:\n{link}\n\n"
            "The link works once. If you did not sign up to MetrikXI, ignore this email.\n"
        ),
    )


def account_deleted_mail(to):
    return Mail(
        to=to,
        subject="Your MetrikXI account was deleted",
        body=(
            "The MetrikXI account for this address was deleted. "
            "Backup copies made earlier may still hold your data.\n\n"
            "If you did not do this, someone knew your password. If you use it anywhere "
            "else, change it there.\n"
        ),
    )


def new_request_mail(to):
    """To a player: a scout has sent a request. It says nothing else on purpose.

    No name, message or reason: a name and a message are free text, which could be
    used to write to people from our address. The link carries no secret.
    """
    return Mail(
        to=to,
        subject="You have a new request on MetrikXI",
        body=(
            "A verified scout sent you a request.\n\n"
            f"Log in to read it:\n{settings.app_base_url()}/open-talent/requests\n\n"
            "You do not have to answer. Nobody gets your contact unless you share it. "
            "MetrikXI never asks for money.\n"
        ),
    )


def link(page, token):
    """The address in the email. The token is after the #, so a browser never sends it
    to any server and it stays out of logs and Referer headers."""
    return f"{settings.app_base_url()}/{page}#token={token}"
