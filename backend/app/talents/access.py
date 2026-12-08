"""Who may look for players. One place, on purpose.

The list asks this, and so does a profile whose public link is off. When Phase 3
adds "the scout must be verified", it is added here and nowhere else.
"""

DISCOVER_ROLES = ("scout", "admin")


def can_discover(user):
    """`user` is the signed-in person as app.security gives it, or None for a stranger."""
    return user is not None and user["role"] in DISCOVER_ROLES
