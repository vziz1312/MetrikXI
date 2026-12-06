"""Shared by the talent API tests. Every person here is invented."""

from auth_helpers import log_in, new_browser, sign_up

PROFILE_URL = "/talents/me/profile"
ME_URL = "/talents/me"

# Everything a player can set, with valid values.
FULL = {
    "display_name": "Ziad H.", "position": "LW", "secondary_positions": ["RW", "CF"],
    "strong_foot": "left", "city": "Sfax", "country": "TN", "current_club": "AS Sfax U21",
    "height_cm": 178, "pace": 86, "dribbling": 88, "passing": 74, "finishing": 71,
    "physical": 63, "bio": "Left winger.\nLikes to cut inside.",
}

# The only keys an own profile may have. If one is added, this list changes on purpose.
PROFILE_KEYS = {
    "source", "public_id", "status", "display_name", "position", "position_group",
    "secondary_positions", "strong_foot", "age", "city", "country", "current_club", "height_cm",
    "pace", "dribbling", "passing", "finishing", "physical", "bio", "published_at", "updated_at",
    "email_verified", "missing", "signal", "clips",
}
SIGNAL_KEYS = {"play_areas", "available_from", "open_to_trials"}
CLIP_KEYS = {"url", "platform"}


def sign_in(client, email="ana@example.com", role="player"):
    """Sign up and log in. `client` is a browser from the client fixture or new_browser()."""
    assert sign_up(client, email=email, role=role).status_code == 202
    assert log_in(client, email).status_code == 200
    return client


def another_browser(email, role="player"):
    return sign_in(new_browser(), email, role)


def set_role(db, email, role):
    db.execute("UPDATE accounts.users SET role = %s WHERE email = %s", (role, email))


def user_id(db, email="ana@example.com"):
    return db.execute("SELECT user_id FROM accounts.users WHERE email = %s", (email,)).fetchone()[0]


def profile_rows(db):
    return db.execute("SELECT count(*) FROM talents.profiles").fetchone()[0]


def saved(db, email="ana@example.com"):
    """The profile row as stored, as a dict."""
    columns = ["display_name", "position", "secondary_positions", "strong_foot", "city",
               "country", "current_club", "height_cm", "pace", "dribbling", "passing",
               "finishing", "physical", "bio", "status", "updated_at"]
    row = db.execute(
        f"SELECT {', '.join('p.' + column for column in columns)} FROM talents.profiles p "
        "JOIN accounts.users u USING (user_id) WHERE u.email = %s", (email,),
    ).fetchone()
    return dict(zip(columns, row)) if row else None


def publish_directly(db, email="ana@example.com"):
    """Make a profile public by writing to the table: there is no publish endpoint yet."""
    db.execute(
        "UPDATE talents.profiles SET status = 'published', published_at = now() "
        "WHERE user_id = (SELECT user_id FROM accounts.users WHERE email = %s)", (email,),
    )
