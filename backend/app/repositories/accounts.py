"""SQL for accounts. Values are always passed as parameters.

Every function takes a connection from get_write_connection.
"""

from psycopg.rows import dict_row


def create_user(connection, *, email, password_hash, role, display_name, date_of_birth):
    """Returns the new user's ID, or None if the email already has an account."""
    row = connection.execute(
        "INSERT INTO accounts.users (email, password_hash, role, display_name, date_of_birth) "
        "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (email) DO NOTHING RETURNING user_id",
        (email, password_hash, role, display_name, date_of_birth),
    ).fetchone()
    return row[0] if row else None


def user_for_login(connection, email):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT user_id, password_hash, disabled_at, display_name, role, "
            "email_verified_at IS NOT NULL AS email_verified "
            "FROM accounts.users WHERE email = %s",
            (email,),
        ).fetchone()


def replace_password_hash(connection, user_id, password_hash):
    connection.execute(
        "UPDATE accounts.users SET password_hash = %s, updated_at = now() WHERE user_id = %s",
        (password_hash, user_id),
    )


def record_login(connection, user_id):
    connection.execute(
        "UPDATE accounts.users SET last_login_at = now() WHERE user_id = %s", (user_id,)
    )


def create_session(connection, *, token_hash, user_id, lifetime):
    connection.execute(
        "INSERT INTO accounts.sessions (token_hash, user_id, expires_at) "
        "VALUES (%s, %s, now() + %s)",
        (token_hash, user_id, lifetime),
    )


def delete_session(connection, token_hash):
    connection.execute("DELETE FROM accounts.sessions WHERE token_hash = %s", (token_hash,))


def delete_ended_sessions(connection, user_id, idle_limit):
    """Tidy up: this person's sessions that can no longer be used."""
    connection.execute(
        "DELETE FROM accounts.sessions WHERE user_id = %s "
        "AND (expires_at <= now() OR last_seen_at <= now() - %s)",
        (user_id, idle_limit),
    )


def user_for_session(connection, token_hash, idle_limit):
    """The signed-in person, or None. A valid session is marked as just used."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "UPDATE accounts.sessions s SET last_seen_at = now() "
            "FROM accounts.users u WHERE u.user_id = s.user_id "
            "AND s.token_hash = %s AND s.expires_at > now() "
            "AND s.last_seen_at > now() - %s AND u.disabled_at IS NULL "
            "RETURNING u.user_id, u.email, u.display_name, u.role, "
            "u.email_verified_at IS NOT NULL AS email_verified",
            (token_hash, idle_limit),
        ).fetchone()
