"""Shared by the account tests. Every person and password here is invented."""

from datetime import date

from argon2 import PasswordHasher
from fastapi.testclient import TestClient

from app.consent import PRIVACY_VERSIONS
from app.main import app

ORIGIN = "http://localhost:4200"
TODAY = date(2030, 6, 15)
GOOD = "kV9#xQ2$pL-fish"
OTHER = "Zq7!other-phrase"
WEAK_HASHER = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
KNOWN_VERSION = PRIVACY_VERSIONS[0]
WRONG_LOGIN = {"detail": "Wrong email or password."}


def new_browser(**options):
    """Another browser: its own cookies. client=(address, port) sets where it connects from."""
    return TestClient(app, headers={"Origin": ORIGIN}, **options)


def sign_up(client, **changes):
    body = {
        "email": "ana@example.com", "password": GOOD, "role": "player",
        "display_name": "Ana Invented", "date_of_birth": "1990-01-01",
        "consent_version": KNOWN_VERSION,
    }
    body.update(changes)
    return client.post("/auth/register", json=body)


def log_in(client, email="ana@example.com", password=GOOD):
    return client.post("/auth/login", json={"email": email, "password": password})


def count(db, table="users"):
    return db.execute(f"SELECT count(*) FROM accounts.{table}").fetchone()[0]


def session_hashes(db):
    return [bytes(row[0]) for row in db.execute("SELECT token_hash FROM accounts.sessions")]


def signed_in(client, db):
    assert sign_up(client).status_code == 202
    assert log_in(client).status_code == 200
    return client.cookies.get("mx_session")


def add_user(db, email="ana@example.com", role="player", name="Ana Invented", disabled=False):
    """A row straight into the database, for tests that do not need a real sign-up.

    The password hash is not real: nobody can log in as this person."""
    return db.execute(
        "INSERT INTO accounts.users (email, password_hash, role, display_name, date_of_birth, "
        "disabled_at) VALUES (%s, 'not-a-real-hash', %s, %s, DATE '1990-01-01', "
        "CASE WHEN %s THEN now() END) RETURNING user_id",
        (email, role, name, disabled),
    ).fetchone()[0]
