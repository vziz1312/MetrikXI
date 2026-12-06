"""The emails that carry a secret link: password reset and address confirmation."""

from app.repositories import accounts as repository
from app.services import auth, mailer

# purpose -> (the web page the link opens, how to write the email)
KINDS = {
    "password_reset": ("reset-password", mailer.password_reset_mail),
    "email_verification": ("verify-email", mailer.email_verification_mail),
}


def create_link(connection, *, user_id, purpose):
    """Make a one-time link for this person and return it. Only its hash is saved.

    A new link replaces any older one of the same kind.
    """
    page, _ = KINDS[purpose]
    token = auth.new_email_token()
    link = mailer.link(page, token)  # before saving: a bad APP_BASE_URL stops here
    repository.replace_email_token(
        connection, token_hash=auth.hash_token(token), user_id=user_id, purpose=purpose,
        lifetime=auth.EMAIL_TOKEN_LIFETIME,
    )
    return link


def queue_link_email(connection, background, sender, *, user_id, to, purpose):
    """Make a one-time link and email it after the reply has gone.

    Sending happens in the background, so how long it takes (or whether it
    fails) cannot show in the reply.
    """
    link = create_link(connection, user_id=user_id, purpose=purpose)
    mail = KINDS[purpose][1](to, link)
    background.add_task(mailer.send_safely, sender, mail, purpose)
