"""Connecting to the local PostgreSQL database."""

import os
from pathlib import Path

import psycopg

BACKEND = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"
PORT = 5433
USER = "metrikxi"
DATABASE = "metrikxi"


class DatabaseNotConfigured(Exception):
    """No password is available."""


def read_password():
    """Take the password from the environment or backend/.env. Never print it."""
    password = os.environ.get("POSTGRES_PASSWORD")
    env_file = BACKEND / ".env"
    if not password and env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "POSTGRES_PASSWORD":
                password = value.strip()
    if not password:
        raise DatabaseNotConfigured("POSTGRES_PASSWORD is not set. See backend/.env.example.")
    return password


def connect(database, **options):
    return psycopg.connect(
        host=HOST, port=PORT, user=USER, password=read_password(), dbname=database,
        autocommit=True, connect_timeout=3, **options,
    )


def get_connection():
    """One read-only connection per API request."""
    with connect(DATABASE, options="-c default_transaction_read_only=on") as connection:
        yield connection


def get_write_connection():
    """One connection per API request that may change the accounts tables.

    Only accounts code should use it. Nothing stops this connection from
    writing the Pro tables, because it is the same database user; a separate
    database role could enforce that later.
    """
    with connect(DATABASE) as connection:
        yield connection
