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


def record_consent(connection, user_id, *, document, version):
    """Says that this account accepted this version of a document, now.

    Only for a new account, in the same transaction as create_user. The person
    passed the sign-up age check in the same request, so age_confirmed is true.
    Stores nothing else: no IP address, no browser details.
    """
    connection.execute(
        "INSERT INTO accounts.consents (user_id, document, version, age_confirmed) "
        "VALUES (%s, %s, %s, true)",
        (user_id, document, version),
    )


def user_for_login(connection, email):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT user_id, password_hash, disabled_at, display_name, role, "
            "email_verified_at IS NOT NULL AS email_verified, "
            "(role = 'scout' AND scout_verified_at IS NOT NULL) AS scout_verified "
            "FROM accounts.users WHERE email = %s",
            (email,),
        ).fetchone()


def password_hash(connection, user_id):
    row = connection.execute(
        "SELECT password_hash FROM accounts.users WHERE user_id = %s", (user_id,)
    ).fetchone()
    return row[0] if row else None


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
            "u.email_verified_at IS NOT NULL AS email_verified, "
            "(u.role = 'scout' AND u.scout_verified_at IS NOT NULL) AS scout_verified",
            (token_hash, idle_limit),
        ).fetchone()


# --- Links sent by email (password reset, address confirmation) -------------


def user_for_email_link(connection, email):
    """The account to email, or None. A disabled account gets no email."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT user_id, email, email_verified_at IS NOT NULL AS email_verified "
            "FROM accounts.users WHERE email = %s AND disabled_at IS NULL",
            (email,),
        ).fetchone()


def replace_email_token(connection, *, token_hash, user_id, purpose, lifetime):
    """Only the newest link of each kind works: older ones are deleted."""
    with connection.transaction():
        connection.execute(
            "DELETE FROM accounts.email_tokens WHERE user_id = %s AND purpose = %s",
            (user_id, purpose),
        )
        connection.execute(  # tidy up: long finished, for anyone
            "DELETE FROM accounts.email_tokens WHERE expires_at < now() - interval '1 day'"
        )
        connection.execute(
            "INSERT INTO accounts.email_tokens (token_hash, user_id, purpose, expires_at) "
            "VALUES (%s, %s, %s, now() + %s)",
            (token_hash, user_id, purpose, lifetime),
        )


def user_for_token(connection, token_hash, purpose):
    """Whose link this is, if it still works. Does not use it up."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT u.user_id, u.email FROM accounts.email_tokens t "
            "JOIN accounts.users u ON u.user_id = t.user_id "
            "WHERE t.token_hash = %s AND t.purpose = %s AND t.used_at IS NULL "
            "AND t.expires_at > now() AND u.disabled_at IS NULL",
            (token_hash, purpose),
        ).fetchone()


def use_token(connection, token_hash, purpose):
    """Use the link up, once. Returns the user's ID, or None if it no longer works.

    One statement does the check and the marking, so two requests at the same
    moment cannot both succeed.
    """
    row = connection.execute(
        "UPDATE accounts.email_tokens t SET used_at = now() FROM accounts.users u "
        "WHERE u.user_id = t.user_id AND t.token_hash = %s AND t.purpose = %s "
        "AND t.used_at IS NULL AND t.expires_at > now() AND u.disabled_at IS NULL "
        "RETURNING t.user_id",
        (token_hash, purpose),
    ).fetchone()
    return row[0] if row else None


def delete_email_tokens(connection, user_id, purpose):
    connection.execute(
        "DELETE FROM accounts.email_tokens WHERE user_id = %s AND purpose = %s",
        (user_id, purpose),
    )


def delete_user_sessions(connection, user_id):
    connection.execute("DELETE FROM accounts.sessions WHERE user_id = %s", (user_id,))


def mark_email_verified(connection, user_id):
    """Keeps the first date if it was already confirmed."""
    connection.execute(
        "UPDATE accounts.users SET email_verified_at = COALESCE(email_verified_at, now()), "
        "updated_at = now() WHERE user_id = %s",
        (user_id,),
    )


# --- The owner's commands (app/cli.py) --------------------------------------


def account_for_admin(connection, email):
    """One account by address, disabled or not, and locked until the transaction ends."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT user_id, email, role, display_name, disabled_at IS NOT NULL AS disabled, "
            "email_verified_at IS NOT NULL AS email_verified, "
            "scout_verified_at IS NOT NULL AS scout_verified "
            "FROM accounts.users WHERE email = %s FOR UPDATE",
            (email,),
        ).fetchone()


def set_scout_verified(connection, user_id, verified):
    connection.execute(
        "UPDATE accounts.users SET scout_verified_at = CASE WHEN %s THEN now() END, "
        "updated_at = now() WHERE user_id = %s",
        (verified, user_id),
    )


def set_disabled(connection, user_id, disabled):
    """Closing also ends every session, so opening again needs a new log-in."""
    connection.execute(
        "UPDATE accounts.users SET disabled_at = CASE WHEN %s THEN now() END, "
        "updated_at = now() WHERE user_id = %s",
        (disabled, user_id),
    )
    if disabled:
        connection.execute("DELETE FROM accounts.sessions WHERE user_id = %s", (user_id,))


def write_admin_log(connection, *, action, user_id, email, database, report_id=None,
                    request_id=None, saved_count=None):
    row = {"action": action, "user_id": user_id, "email": email, "database": database,
           "report_id": report_id}
    # Named only when there is one: these columns come with migrations 009 and 010,
    # and the older commands must keep working on a database without them.
    if request_id is not None:
        row["request_id"] = request_id
    if saved_count is not None:
        row["saved_count"] = saved_count
    connection.execute(
        f"INSERT INTO accounts.admin_log ({', '.join(row)}) "
        f"VALUES ({', '.join(['%s'] * len(row))})",
        list(row.values()),
    )


def read_admin_log(connection, email=None, limit=50):
    """Newest first."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT * FROM accounts.admin_log "  # some columns are there only after 009 or 010
            "WHERE %s::text IS NULL OR email = %s ORDER BY log_id DESC LIMIT %s",
            (email, email, limit),
        ).fetchall()


# --- Deleting an account (app/services/account_deletion.py) -----------------


def lock_role(connection, user_id):
    """The account's role, or None. The row stays locked until the transaction ends."""
    row = connection.execute(
        "SELECT role FROM accounts.users WHERE user_id = %s FOR UPDATE", (user_id,)
    ).fetchone()
    return row[0] if row else None


def deletion_summary(connection, user_id):
    """For the owner to read before deleting: the profile's state and the reports."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT p.status AS profile, "
            "(SELECT count(*) FROM talents.profile_reports r "
            "WHERE r.profile_id = p.profile_id) AS reports_about, "
            "ARRAY(SELECT r.report_id FROM talents.profile_reports r "
            "WHERE r.profile_id = p.profile_id AND r.status = 'open' "
            "ORDER BY r.report_id) AS open_reports, "
            "(SELECT count(*) FROM talents.profile_reports r "
            "WHERE r.reporter_user_id = u.user_id) AS reports_made "
            "FROM accounts.users u LEFT JOIN talents.profiles p ON p.user_id = u.user_id "
            "WHERE u.user_id = %s",
            (user_id,),
        ).fetchone()


def delete_user(connection, user_id):
    """The foreign keys take everything that is theirs with the row (001 and 002)."""
    connection.execute("DELETE FROM accounts.users WHERE user_id = %s", (user_id,))


def blank_log_emails(connection, user_id):
    connection.execute("UPDATE accounts.admin_log SET email = NULL WHERE user_id = %s", (user_id,))


def current_database(connection):
    return connection.execute("SELECT current_database()").fetchone()[0]
