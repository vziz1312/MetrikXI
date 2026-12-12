"""Who may look for players. One place, on purpose.

The list asks this, and so does a profile whose public link is off. A scout must
have confirmed their email address AND been verified by MetrikXI (checked by hand,
with app.cli verify_scout). A change to who may search is made here and nowhere else.
"""

DISCOVER_ROLES = ("scout", "admin")


def can_discover(user):
    """`user` is the signed-in person as app.security gives it, or None for a stranger.

    Admins are made by hand (app.cli), so neither their address nor a check is asked about.
    """
    if user is None or user["role"] not in DISCOVER_ROLES:
        return False
    return user["role"] == "admin" or bool(user["email_verified"] and user["scout_verified"])


def can_request(user):
    """May this person ask a player for contact? Verified scouts only, never an admin."""
    return user["role"] == "scout" and can_discover(user)
