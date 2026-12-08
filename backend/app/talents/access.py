"""Who may look for players. One place, on purpose.

The list asks this, and so does a profile whose public link is off. A scout must
have confirmed their email address. When Phase 3 adds "the scout must be
verified", it is added here and nowhere else.
"""

DISCOVER_ROLES = ("scout", "admin")


def can_discover(user):
    """`user` is the signed-in person as app.security gives it, or None for a stranger.

    Admins are made by hand (app.cli), so their address is not asked about.
    """
    if user is None or user["role"] not in DISCOVER_ROLES:
        return False
    return user["role"] == "admin" or user["email_verified"]
