"""What the accounts routes return. A field that is not listed here is never sent."""

from pydantic import BaseModel


# --- Accounts. Never includes the password, its hash or the date of birth. ---


class SessionUser(BaseModel):
    display_name: str
    role: str  # scout, player or admin
    email_verified: bool
    scout_verified: bool  # checked by MetrikXI; always false for anyone but a scout


class CurrentUser(SessionUser):
    """What /auth/me sends. The email address appears here and nowhere else."""

    email: str


class Message(BaseModel):
    message: str
