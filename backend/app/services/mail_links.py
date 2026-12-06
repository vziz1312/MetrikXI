"""The emails that carry a secret link: password reset and address confirmation."""

from app.repositories import accounts as repository
from app.services import auth, mailer

# purpose -> (the web page the link opens, how to write the email)
KINDS = {
    "password_reset": ("reset-password", mailer.password_reset_mail),
    "email_verification": ("verify-email", mailer.email_verification_mail),
}


def queue_link_email(connection, background, sender, *, user_id, to, purpose):
    """Make a one-time link for this person and email it after the reply has gone.

    Sending happens in the background, so how long it takes (or whether it
    fails) cannot show in the reply. A new link replaces any older one.
    """
    page, write = KINDS[purpose]
    token = auth.new_email_token()
    mail = write(to, mailer.link(page, token))  # before saving: a bad APP_BASE_URL stops here
    repository.replace_email_token(
        connection, token_hash=auth.hash_token(token), user_id=user_id, purpose=purpose,
        lifetime=auth.EMAIL_TOKEN_LIFETIME,
    )
    background.add_task(mailer.send_safely, sender, mail, purpose)
