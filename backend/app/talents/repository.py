"""SQL for talent profiles. Values are always passed as parameters.

Every function takes a connection from get_write_connection. Nothing here
reads a Pro table.
"""

from psycopg import sql
from psycopg.rows import dict_row

from app.talents import signal_rules

# The columns a person can change. The names are fixed here, never taken from a request.
EDITABLE = (
    "display_name", "position", "secondary_positions", "strong_foot", "city", "country",
    "current_club", "height_cm", "pace", "dribbling", "passing", "finishing", "physical", "bio",
    "public_link",
)

# The date of birth comes back only so that the caller can work out an age. It
# is never put into an answer.
_SELECT = (
    "SELECT p.profile_id, p.public_id, p.status, p.position_group, p.published_at, "
    "p.updated_at, " + ", ".join(f"p.{column}" for column in EDITABLE) + ", u.date_of_birth "
    "FROM talents.profiles p JOIN accounts.users u ON u.user_id = p.user_id "
    "WHERE p.user_id = %s"
)


def ensure_profile(connection, user_id):
    """Make an empty draft if this person has none.

    Safe when two requests arrive together: the second waits for the first, then
    finds the draft and does nothing, instead of failing on the one-profile rule.
    """
    connection.execute(
        "INSERT INTO talents.profiles (user_id) VALUES (%s) ON CONFLICT (user_id) DO NOTHING",
        (user_id,),
    )


def get_profile(connection, user_id):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_SELECT, (user_id,)).fetchone()


def lock_profile(connection, user_id):
    """The profile, held until the transaction ends so that changes happen one at a time."""
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_SELECT + " FOR UPDATE OF p", (user_id,)).fetchone()


def update_profile(connection, profile_id, changes):
    """Write only the columns in `changes`. Does nothing for an empty change."""
    if not changes:
        return
    if not set(changes) <= set(EDITABLE):
        raise ValueError("Not an editable column.")
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = {}").format(sql.Identifier(column), sql.Placeholder())
        for column in changes
    )
    connection.execute(
        sql.SQL("UPDATE talents.profiles SET {}, updated_at = now() WHERE profile_id = {}").format(
            assignments, sql.Placeholder()
        ),
        [*changes.values(), profile_id],
    )


def set_status(connection, profile_id, status):
    """Make a profile public or private again, keeping everything else.

    The published time is set when it goes public and cleared when it goes back
    to a draft, as the table requires. Callers check first that it is a change.
    """
    if status not in ("draft", "published"):
        raise ValueError("Not a status.")
    connection.execute(
        "UPDATE talents.profiles SET status = %s, "
        "published_at = CASE WHEN %s = 'published' THEN now() ELSE NULL END, "
        "updated_at = now() WHERE profile_id = %s",
        (status, status, profile_id),
    )


def get_signal(connection, profile_id):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT status, play_areas, available_from, open_to_trials "
            "FROM talents.signals WHERE profile_id = %s",
            (profile_id,),
        ).fetchone()


def save_signal(connection, profile_id, status, play_areas, available_from):
    """Make the signal exactly this, whether or not there was one."""
    connection.execute(
        "INSERT INTO talents.signals "
        "(profile_id, status, play_areas, available_from, open_to_trials) "
        "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (profile_id) DO UPDATE SET "
        "status = EXCLUDED.status, play_areas = EXCLUDED.play_areas, "
        "available_from = EXCLUDED.available_from, "
        "open_to_trials = EXCLUDED.open_to_trials, updated_at = now()",
        (profile_id, status, play_areas, available_from,
         signal_rules.is_open_to_trials(status)),
    )


def get_quiz_answers(connection, user_id):
    """This person's answers as stored, question key to answer key."""
    return dict(connection.execute(
        "SELECT question_key, answer_key FROM talents.quiz_answers WHERE user_id = %s",
        (user_id,),
    ).fetchall())


def replace_quiz_answers(connection, user_id, answers):
    """Make the answers exactly these. Safe when two requests arrive together."""
    connection.execute(
        "DELETE FROM talents.quiz_answers WHERE user_id = %s AND NOT (question_key = ANY(%s))",
        (user_id, list(answers)),
    )
    for question, answer in answers.items():
        connection.execute(
            "INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
            "VALUES (%s, %s, %s) ON CONFLICT (user_id, question_key) DO UPDATE SET "
            "answer_key = EXCLUDED.answer_key, answered_at = now()",
            (user_id, question, answer),
        )


def replace_clips(connection, profile_id, clips):
    """Make the clip links exactly these, in this order, in slots 1, 2, 3."""
    connection.execute("DELETE FROM talents.clip_links WHERE profile_id = %s", (profile_id,))
    for slot, clip in enumerate(clips, start=1):
        connection.execute(
            "INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, %s, %s)",
            (profile_id, slot, clip.url),
        )


def get_clips(connection, profile_id):
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(
            "SELECT url, platform FROM talents.clip_links WHERE profile_id = %s ORDER BY slot",
            (profile_id,),
        ).fetchall()
