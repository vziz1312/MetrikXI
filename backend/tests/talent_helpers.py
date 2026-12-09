"""Shared by the talent API tests. Every person here is invented."""

from datetime import timedelta
from uuid import uuid4

from auth_helpers import add_user, log_in, new_browser, sign_up

from app.repositories import accounts
from app.security import COOKIE_NAME
from app.services import auth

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
    "email_verified", "missing", "signal", "clips", "public_link",
}
SIGNAL_KEYS = {"status", "play_areas", "available_from", "open_to_trials"}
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


def make_talent(db, name="Ziad H.", *, born="2000-03-10", status="published",
                published="2030-01-01T10:00:00+00:00", disabled=False, email=None,
                play_areas=None, available_from=None, open_to_trials=None, signal=None, clips=(),
                **fields):
    """A person and their profile, written straight to the tables. Returns the public_id.

    It can make what the API never would, such as a published minor. Nobody can
    log in as this person. A signal row is made only if one of its values is given.
    """
    email = email or f"{uuid4().hex}@example.com"
    user = db.execute(
        "INSERT INTO accounts.users (email, password_hash, role, display_name, date_of_birth, "
        "disabled_at) VALUES (%s, 'not-a-real-hash', 'player', 'Private Account Name', %s, "
        "CASE WHEN %s THEN now() END) RETURNING user_id",
        (email, born, disabled),
    ).fetchone()[0]
    values = {"position": "CM", "strong_foot": "right", "city": "Tunis", "country": "TN"}
    values.update(fields)
    values.update(user_id=user, display_name=name, status=status,
                  published_at=published if status == "published" else None)
    profile_id, public_id = db.execute(
        f"INSERT INTO talents.profiles ({', '.join(values)}) "
        f"VALUES ({', '.join(['%s'] * len(values))}) RETURNING profile_id, public_id",
        list(values.values()),
    ).fetchone()
    if any(v is not None for v in (play_areas, available_from, open_to_trials, signal)):
        signal = signal or ("trials" if open_to_trials else None)
        db.execute(
            "INSERT INTO talents.signals (profile_id, status, play_areas, available_from, "
            "open_to_trials) VALUES (%s, %s, %s, %s, %s)",
            (profile_id, signal, play_areas or [], available_from,
             signal in ("trials", "abroad")),
        )
    for slot, url in enumerate(clips, start=1):
        db.execute("INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, %s, %s)",
                   (profile_id, slot, url))
    return str(public_id)


def browser_for(db, role="scout", email=None, verified=True, checked=True, **options):
    """A signed-in browser, made straight in the tables: no password work, no rate counters.

    The email address counts as confirmed unless verified=False. A scout counts as
    verified by MetrikXI unless checked=False.
    """
    email = email or f"{uuid4().hex}@example.com"
    user = add_user(db, email, role)
    if verified:
        db.execute("UPDATE accounts.users SET email_verified_at = now() WHERE user_id = %s",
                   (user,))
    if checked and role == "scout":
        accounts.set_scout_verified(db, user, True)
    token = uuid4().hex
    accounts.create_session(db, token_hash=auth.hash_token(token), user_id=user,
                            lifetime=timedelta(days=1))
    browser = new_browser(**options)
    browser.cookies.set(COOKIE_NAME, token)
    return browser
