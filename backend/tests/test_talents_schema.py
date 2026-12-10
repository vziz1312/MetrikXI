"""The talents schema (migration 002). Every person and link here is invented.

These tests need the local database (docker compose up -d --wait) and run only
against metrikxi_test, through the migrated fixture.
"""

import itertools

import psycopg
import pytest
from auth_helpers import add_user
from psycopg import sql
from test_migrations import pro_columns

from app import migrations

TABLES = [
    "clip_links", "profile_reports", "profiles", "quiz_answers", "saved_twins", "signals",
]
SKILLS = ["pace", "dribbling", "passing", "finishing", "physical"]
CLIP = "https://www.youtube.com/watch?v=abc123"
PLAYERS = itertools.count(1)  # a new address for each player made by make_profile

COMPLETE = {  # what a profile needs before it can be public
    "display_name": "Ziad H.", "position": "LW", "strong_foot": "left",
    "city": "Sfax", "country": "TN",
}


def make_profile(db, user_id=None, **fields):
    """Insert one profile and return its ID. A new player is made if none is given."""
    if user_id is None:
        user_id = add_user(db, email=f"player{next(PLAYERS)}@example.com")
    columns = ["user_id", *fields]
    query = sql.SQL("INSERT INTO talents.profiles ({}) VALUES ({}) RETURNING profile_id").format(
        sql.SQL(", ").join(map(sql.Identifier, columns)),
        sql.SQL(", ").join(sql.Placeholder() * len(columns)),
    )
    return db.execute(query, [user_id, *fields.values()]).fetchone()[0]


def publish(db, **changes):
    return make_profile(
        db, **{**COMPLETE, "status": "published", "published_at": "2030-01-01", **changes}
    )


def count(db, table):
    return db.execute(f"SELECT count(*) FROM talents.{table}").fetchone()[0]


def refused(db, statement, *parameters):
    """The database says no, and nothing is left half done."""
    with pytest.raises(psycopg.errors.CheckViolation):
        db.execute(statement, parameters)


def two_players(db):
    return add_user(db, email="one@example.com"), add_user(db, email="two@example.com")


# --- What exists, and what does not ---------------------------------------


def test_the_migration_creates_the_talent_tables(migrated):
    tables = migrated.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = 'talents' ORDER BY table_name"
    ).fetchall()

    assert [t[0] for t in tables] == TABLES


def test_no_column_holds_a_contact_or_a_birth_date(migrated):
    names = [
        r[0] for r in migrated.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema = 'talents'"
        )
    ]

    forbidden = ("email", "phone", "mobile", "whatsapp", "contact", "tel", "address",
                 "birth", "dob", "date_of_birth", "password")
    assert [n for n in names if any(word in n for word in forbidden)] == []


def test_talents_point_only_at_accounts_users_and_themselves(migrated):
    links = migrated.execute(
        "SELECT DISTINCT u.table_schema, u.table_name "
        "FROM information_schema.table_constraints c "
        "JOIN information_schema.constraint_column_usage u USING (constraint_name) "
        "WHERE c.constraint_type = 'FOREIGN KEY' AND c.table_schema = 'talents' "
        "AND u.table_schema <> 'talents'"
    ).fetchall()

    assert links == [("accounts", "users")]


def test_the_migration_leaves_the_pro_tables_alone(unmigrated):
    before = pro_columns(unmigrated)

    migrations.run_migrations(unmigrated)

    assert pro_columns(unmigrated) == before
    assert before


def test_deleting_a_user_deletes_everything_of_theirs(migrated):
    user_id, other_id = two_players(migrated)
    mine = make_profile(migrated, user_id, **COMPLETE)
    theirs = make_profile(migrated, other_id)
    migrated.execute("INSERT INTO talents.signals (profile_id) VALUES (%s)", (mine,))
    migrated.execute(
        "INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, 1, %s)", (mine, CLIP)
    )
    migrated.execute(
        "INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
        "VALUES (%s, 'foot', 'left')", (user_id,),
    )
    migrated.execute(
        "INSERT INTO talents.saved_twins (user_id, twin_profile_id) VALUES (%s, %s)",
        (user_id, theirs),
    )

    migrated.execute("DELETE FROM accounts.users WHERE user_id = %s", (user_id,))

    for table in ("signals", "clip_links", "quiz_answers", "saved_twins"):
        assert count(migrated, table) == 0
    assert count(migrated, "profiles") == 1  # the other player's profile stays


# --- Profiles --------------------------------------------------------------


def test_a_draft_needs_nothing_but_a_person(migrated):
    profile_id = make_profile(migrated)

    row = migrated.execute(
        "SELECT status, published_at, display_name, position, secondary_positions, search_name "
        "FROM talents.profiles WHERE profile_id = %s", (profile_id,),
    ).fetchone()
    assert row == ("draft", None, None, None, [], "")


def test_one_person_has_one_profile(migrated):
    user_id = add_user(migrated)
    make_profile(migrated, user_id)

    with pytest.raises(psycopg.errors.UniqueViolation):
        make_profile(migrated, user_id)


def test_every_profile_gets_its_own_public_id(migrated):
    first, second = two_players(migrated)
    make_profile(migrated, first)
    make_profile(migrated, second)

    ids = [r[0] for r in migrated.execute("SELECT public_id FROM talents.profiles")]
    assert len(set(ids)) == 2
    assert all(len(str(i)) == 36 for i in ids)


@pytest.mark.parametrize("code", [
    "GK", "CB", "LB", "RB", "LWB", "RWB", "CDM", "CM", "CAM", "LM", "RM", "LW", "RW", "CF", "ST",
])
def test_the_fifteen_positions_are_accepted(migrated, code):
    make_profile(migrated, position=code)


@pytest.mark.parametrize("code", ["", "lw", "FW", "Striker", "SW"])
def test_any_other_position_is_refused(migrated, code):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, position=code)


@pytest.mark.parametrize("code, group", [
    ("GK", "Goalkeeper"),
    ("CB", "Defender"), ("LB", "Defender"), ("RB", "Defender"),
    ("LWB", "Defender"), ("RWB", "Defender"),
    ("CDM", "Midfield"), ("CM", "Midfield"), ("CAM", "Midfield"),
    ("LM", "Midfield"), ("RM", "Midfield"),
    ("LW", "Attack"), ("RW", "Attack"), ("CF", "Attack"), ("ST", "Attack"),
])
def test_the_position_group_follows_the_position(migrated, code, group):
    profile_id = make_profile(migrated, position=code)

    assert migrated.execute(
        "SELECT position_group FROM talents.profiles WHERE profile_id = %s", (profile_id,)
    ).fetchone()[0] == group


def test_no_position_means_no_group(migrated):
    profile_id = make_profile(migrated)

    assert migrated.execute(
        "SELECT position_group FROM talents.profiles WHERE profile_id = %s", (profile_id,)
    ).fetchone()[0] is None


def test_secondary_positions_are_valid_and_three_at_most(migrated):
    make_profile(migrated, position="LW", secondary_positions=["RW", "CF", "ST"])

    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, secondary_positions=["RW", "CF", "ST", "CAM"])
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, secondary_positions=["XX"])


def test_the_main_position_is_not_also_a_secondary_one(migrated):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, position="LW", secondary_positions=["LW"])


@pytest.mark.parametrize("foot", ["left", "right", "both"])
def test_three_feet_are_accepted(migrated, foot):
    make_profile(migrated, strong_foot=foot)


@pytest.mark.parametrize("foot", ["", "Left", "either"])
def test_any_other_foot_is_refused(migrated, foot):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, strong_foot=foot)


@pytest.mark.parametrize("country", ["TN", "FR", "AE"])
def test_a_country_is_two_capital_letters(migrated, country):
    make_profile(migrated, country=country)


@pytest.mark.parametrize("country", ["", "T", "tn", "TUN", "T1", "T N"])
def test_any_other_country_is_refused(migrated, country):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, country=country)


@pytest.mark.parametrize("height", [120, 178, 230])
def test_a_height_in_range_is_accepted(migrated, height):
    make_profile(migrated, height_cm=height)


@pytest.mark.parametrize("height", [0, 119, 231, 1780])
def test_a_height_out_of_range_is_refused(migrated, height):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, height_cm=height)


@pytest.mark.parametrize("skill", SKILLS)
def test_a_skill_goes_from_1_to_99_and_may_be_unknown(migrated, skill):
    make_profile(migrated, **{skill: 1})
    make_profile(migrated, **{skill: 99})
    make_profile(migrated, **{skill: None})  # Unknown, not 0

    for bad in (0, 100, -5):
        with pytest.raises(psycopg.errors.CheckViolation):
            make_profile(migrated, **{skill: bad})


@pytest.mark.parametrize("column", ["display_name", "city", "current_club"])
def test_short_text_is_trimmed_not_blank_and_at_most_80(migrated, column):
    make_profile(migrated, **{column: "A" * 80})

    for bad in ("", "   ", "A" * 81):
        with pytest.raises(psycopg.errors.CheckViolation):
            make_profile(migrated, **{column: bad})


@pytest.mark.parametrize("column", ["display_name", "city", "current_club", "bio"])
@pytest.mark.parametrize("bad", ["<b>Ziad</b>", "a<b", "a>b", "tab\there", "bell\x07", "x\x7f"])
def test_no_html_and_no_control_characters_in_text(migrated, column, bad):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, **{column: bad})


def test_a_bio_may_have_line_breaks_and_is_500_characters_at_most(migrated):
    make_profile(migrated, bio="Left winger.\nLikes to cut inside.")
    make_profile(migrated, bio="a" * 500)

    for bad in ("", "a" * 501):
        with pytest.raises(psycopg.errors.CheckViolation):
            make_profile(migrated, bio=bad)


def test_accents_are_allowed_in_names(migrated):
    make_profile(migrated, display_name="Zïad Hámdi", city="Gabès", current_club="Étoile du Sahel")


# --- Draft and published ---------------------------------------------------


def test_a_complete_profile_can_be_published(migrated):
    publish(migrated)


def test_the_status_is_draft_or_published(migrated):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, status="hidden")


def test_published_means_a_publish_time_and_draft_means_none(migrated):
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, **COMPLETE, status="published")  # no time
    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, status="draft", published_at="2030-01-01")


@pytest.mark.parametrize("missing", list(COMPLETE))
def test_a_profile_cannot_be_public_without_the_facts_scouts_search_on(migrated, missing):
    fields = {**COMPLETE, "status": "published", "published_at": "2030-01-01", missing: None}

    with pytest.raises(psycopg.errors.CheckViolation):
        make_profile(migrated, **fields)


def test_a_published_profile_can_go_back_to_draft(migrated):
    profile_id = publish(migrated)

    migrated.execute(
        "UPDATE talents.profiles SET status = 'draft', published_at = NULL WHERE profile_id = %s",
        (profile_id,),
    )


def test_a_published_profile_cannot_lose_a_required_fact(migrated):
    profile_id = publish(migrated)

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(
            "UPDATE talents.profiles SET city = NULL WHERE profile_id = %s", (profile_id,)
        )


# --- Search name -----------------------------------------------------------


def search_name(db, profile_id):
    return db.execute(
        "SELECT search_name FROM talents.profiles WHERE profile_id = %s", (profile_id,)
    ).fetchone()[0]


def test_the_search_name_is_lower_case_and_without_accents(migrated):
    profile_id = make_profile(migrated, display_name="Zïad HÁMDI")

    assert search_name(migrated, profile_id) == "ziad hamdi"


def test_the_search_name_follows_a_change_of_name(migrated):
    profile_id = make_profile(migrated, display_name="Ziad H.")

    migrated.execute(
        "UPDATE talents.profiles SET display_name = 'Karim D.' WHERE profile_id = %s", (profile_id,)
    )
    assert search_name(migrated, profile_id) == "karim d."

    migrated.execute(
        "UPDATE talents.profiles SET display_name = NULL WHERE profile_id = %s", (profile_id,)
    )
    assert search_name(migrated, profile_id) == ""


def test_a_search_name_cannot_be_set_by_hand(migrated):
    profile_id = make_profile(migrated, display_name="Ziad H.", search_name="something else")

    assert search_name(migrated, profile_id) == "ziad h."


# --- Signal ----------------------------------------------------------------


def test_a_signal_starts_closed_and_empty(migrated):
    profile_id = make_profile(migrated)
    migrated.execute("INSERT INTO talents.signals (profile_id) VALUES (%s)", (profile_id,))

    row = migrated.execute(
        "SELECT play_areas, available_from, open_to_trials FROM talents.signals"
    ).fetchone()
    assert row == ([], None, False)


def test_the_five_play_areas_are_accepted(migrated):
    profile_id = make_profile(migrated)

    migrated.execute(
        "INSERT INTO talents.signals (profile_id, play_areas) VALUES (%s, %s)",
        (profile_id, ["city", "country", "region", "europe", "gulf"]),
    )


@pytest.mark.parametrize("areas", [["asia"], ["Europe"], ["city", ""], ["city"] * 6])
def test_any_other_play_area_is_refused(migrated, areas):
    profile_id = make_profile(migrated)

    refused(
        migrated, "INSERT INTO talents.signals (profile_id, play_areas) VALUES (%s, %s)",
        profile_id, areas,
    )


@pytest.mark.parametrize("status, trials", [
    ("trials", False), ("abroad", False), ("not", True), (None, True), ("maybe", False),
])
def test_a_signal_cannot_contradict_its_choice(migrated, status, trials):
    profile_id = make_profile(migrated)

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(
            "INSERT INTO talents.signals (profile_id, status, open_to_trials) VALUES (%s, %s, %s)",
            (profile_id, status, trials),
        )


def test_a_profile_has_one_signal(migrated):
    profile_id = make_profile(migrated)
    migrated.execute("INSERT INTO talents.signals (profile_id) VALUES (%s)", (profile_id,))

    with pytest.raises(psycopg.errors.UniqueViolation):
        migrated.execute("INSERT INTO talents.signals (profile_id) VALUES (%s)", (profile_id,))


def test_deleting_a_profile_deletes_its_signal_and_clips(migrated):
    profile_id = make_profile(migrated)
    migrated.execute("INSERT INTO talents.signals (profile_id) VALUES (%s)", (profile_id,))
    migrated.execute(
        "INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, 1, %s)",
        (profile_id, CLIP),
    )

    migrated.execute("DELETE FROM talents.profiles WHERE profile_id = %s", (profile_id,))

    assert count(migrated, "signals") == 0
    assert count(migrated, "clip_links") == 0


# --- Clip links ------------------------------------------------------------


def add_clip(db, profile_id, url, slot=1):
    return db.execute(
        "INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, %s, %s) "
        "RETURNING platform", (profile_id, slot, url),
    ).fetchone()[0]


# Also used by test_talent_clips.py, to check that the rules and this CHECK agree.
CLIPS_ACCEPTED = [
    ("https://www.youtube.com/watch?v=abc123", "youtube"),
    ("https://youtube.com/shorts/abc123", "youtube"),
    ("https://m.youtube.com/watch?v=abc123", "youtube"),
    ("https://youtu.be/abc123", "youtube"),
    ("https://www.instagram.com/reel/abc123/", "instagram"),
    ("https://instagram.com/p/abc123", "instagram"),
    ("https://www.tiktok.com/@ziad/video/123", "tiktok"),
    ("https://vimeo.com/123456", "vimeo"),
    ("https://YouTube.com/watch?v=abc123", "youtube"),
    ("https://youtube.com", "youtube"),
]
CLIPS_REFUSED = [
    "http://www.youtube.com/watch?v=abc123",  # not https
    "ftp://youtube.com/x",
    "javascript:alert(1)",
    "//youtube.com/x",
    "youtube.com/watch?v=abc123",
    "https://example.com/watch?v=abc123",
    "https://youtube.com.example.com/watch",  # starts like an allowed site
    "https://notyoutube.com/watch",
    "https://evil-youtube.com/watch",
    "https://sub.youtube.com/watch",  # only www and m
    "https://youtube.com@example.com/watch",  # a user name, not a host
    "https://user:pass@youtube.com/watch",
    "https://youtube.com:8080/watch",
    "https://127.0.0.1/watch",
    "https://youtube.com/watch v=1",  # a space
    "https://youtube.com/<script>",
    'https://youtube.com/"x"',
    "https://youtube.com/" + "a" * 300,  # longer than 300
    "",
]


@pytest.mark.parametrize("url, platform", CLIPS_ACCEPTED)
def test_a_link_on_an_allowed_site_is_accepted_and_named(migrated, url, platform):
    assert add_clip(migrated, make_profile(migrated), url) == platform


@pytest.mark.parametrize("url", CLIPS_REFUSED)
def test_any_other_link_is_refused(migrated, url):
    profile_id = make_profile(migrated)

    with pytest.raises(psycopg.errors.CheckViolation):
        add_clip(migrated, profile_id, url)


def test_a_profile_has_three_clip_slots_and_no_more(migrated):
    profile_id = make_profile(migrated)
    for slot in (1, 2, 3):
        add_clip(migrated, profile_id, f"https://vimeo.com/{slot}", slot)

    with pytest.raises(psycopg.errors.CheckViolation):
        add_clip(migrated, profile_id, "https://vimeo.com/4", 4)
    with pytest.raises(psycopg.errors.CheckViolation):
        add_clip(migrated, profile_id, "https://vimeo.com/0", 0)
    with pytest.raises(psycopg.errors.UniqueViolation):  # a fourth link in a used slot
        add_clip(migrated, profile_id, "https://vimeo.com/5", 1)
    assert count(migrated, "clip_links") == 3


def test_the_same_link_cannot_be_added_twice(migrated):
    profile_id = make_profile(migrated)
    add_clip(migrated, profile_id, CLIP, 1)

    with pytest.raises(psycopg.errors.UniqueViolation):
        add_clip(migrated, profile_id, CLIP, 2)


def test_two_players_may_link_the_same_clip(migrated):
    first, second = two_players(migrated)
    add_clip(migrated, make_profile(migrated, first), CLIP)
    add_clip(migrated, make_profile(migrated, second), CLIP)


# --- Quiz answers ----------------------------------------------------------


def answer(db, user_id, question="foot", given="left"):
    db.execute(
        "INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
        "VALUES (%s, %s, %s)", (user_id, question, given),
    )


def test_a_quiz_answer_belongs_to_a_person_and_a_question_once(migrated):
    user_id = add_user(migrated)
    answer(migrated, user_id, "foot")
    answer(migrated, user_id, "zone", "wing")

    with pytest.raises(psycopg.errors.UniqueViolation):
        answer(migrated, user_id, "foot", "right")


def test_a_quiz_can_be_taken_without_a_profile(migrated):
    answer(migrated, add_user(migrated))

    assert count(migrated, "profiles") == 0


@pytest.mark.parametrize("bad", ["", "Foot", "foot answer", "a" * 33, "foot;drop"])
def test_quiz_keys_are_short_plain_words(migrated, bad):
    user_id = add_user(migrated)

    with pytest.raises(psycopg.errors.CheckViolation):
        answer(migrated, user_id, bad)
    with pytest.raises(psycopg.errors.CheckViolation):
        answer(migrated, user_id, "foot", bad)


# --- Saved twins -----------------------------------------------------------


def save(db, user_id, twin, liked=None):
    db.execute(
        "INSERT INTO talents.saved_twins (user_id, twin_profile_id, liked_profile_id) "
        "VALUES (%s, %s, %s)", (user_id, twin, liked),
    )


def test_a_twin_is_saved_once_per_person(migrated):
    me, other = two_players(migrated)
    twin = make_profile(migrated, other)
    save(migrated, me, twin)

    with pytest.raises(psycopg.errors.UniqueViolation):
        save(migrated, me, twin)


def test_two_people_may_save_the_same_twin(migrated):
    first, second = two_players(migrated)
    third = add_user(migrated, email="three@example.com")
    twin = make_profile(migrated, third)

    save(migrated, first, twin)
    save(migrated, second, twin)


def test_a_profile_is_not_its_own_twin(migrated):
    me = add_user(migrated)
    profile_id = make_profile(migrated, me)

    with pytest.raises(psycopg.errors.CheckViolation):
        save(migrated, me, profile_id, liked=profile_id)


def test_deleting_the_profile_a_twin_was_found_from_keeps_the_saved_twin(migrated):
    me, first = two_players(migrated)
    second = add_user(migrated, email="three@example.com")
    liked, twin = make_profile(migrated, first), make_profile(migrated, second)
    save(migrated, me, twin, liked)

    migrated.execute("DELETE FROM talents.profiles WHERE profile_id = %s", (liked,))

    assert migrated.execute(
        "SELECT twin_profile_id, liked_profile_id FROM talents.saved_twins"
    ).fetchall() == [(twin, None)]


def test_deleting_a_twin_deletes_the_saved_row(migrated):
    me, other = two_players(migrated)
    twin = make_profile(migrated, other)
    save(migrated, me, twin)

    migrated.execute("DELETE FROM talents.profiles WHERE profile_id = %s", (twin,))

    assert count(migrated, "saved_twins") == 0


# --- Reports ---------------------------------------------------------------


def report(db, profile_id, reporter, note="Photo is not them."):
    db.execute(
        "INSERT INTO talents.profile_reports (profile_id, reporter_user_id, note, profile_copy) "
        "VALUES (%s, %s, %s, '{}')", (profile_id, reporter, note),
    )


def handle(db, status="dismissed"):
    db.execute("UPDATE talents.profile_reports SET status = %s, handled_at = now(), "
               "handled_by = 'owner'", (status,))


def test_a_report_starts_open_and_needs_a_plain_note(migrated):
    me, other = two_players(migrated)
    profile_id = make_profile(migrated, other)
    report(migrated, profile_id, me)

    assert migrated.execute(
        "SELECT status, handled_at, handled_by FROM talents.profile_reports"
    ).fetchone() == ("open", None, None)
    with pytest.raises(psycopg.errors.NotNullViolation):
        report(migrated, profile_id, add_user(migrated, email="none@example.com"), note=None)
    for index, bad in enumerate(["", "a" * 301, "<b>x</b>", "bell\x07"]):
        reporter = add_user(migrated, email=f"r{index}@example.com")
        with pytest.raises(psycopg.errors.CheckViolation):
            report(migrated, profile_id, reporter, note=bad)


@pytest.mark.parametrize("status", ["reviewed", "dismissed", "action_taken"])
def test_a_handled_report_says_who_and_when(migrated, status):
    me, other = two_players(migrated)
    report(migrated, make_profile(migrated, other), me)

    handle(migrated, status)


@pytest.mark.parametrize("change", [
    "status = 'closed', handled_at = now(), handled_by = 'owner'",
    "status = 'dismissed'",
    "status = 'dismissed', handled_at = now()",
    "handled_at = now(), handled_by = 'owner'",
])
def test_a_status_that_does_not_fit_is_refused(migrated, change):
    me, other = two_players(migrated)
    report(migrated, make_profile(migrated, other), me)

    with pytest.raises(psycopg.errors.CheckViolation):
        migrated.execute(f"UPDATE talents.profile_reports SET {change}")


def test_one_open_report_per_person_and_profile(migrated):
    me, other = two_players(migrated)
    profile_id = make_profile(migrated, other)
    report(migrated, profile_id, me)

    with pytest.raises(psycopg.errors.UniqueViolation):
        report(migrated, profile_id, me, "Again.")

    handle(migrated)
    report(migrated, profile_id, me, "It happened again.")
    assert count(migrated, "profile_reports") == 2


def test_a_report_outlives_the_person_who_made_it(migrated):
    me, other = two_players(migrated)
    report(migrated, make_profile(migrated, other), me)

    migrated.execute("DELETE FROM accounts.users WHERE user_id = %s", (me,))

    assert migrated.execute(
        "SELECT reporter_user_id FROM talents.profile_reports"
    ).fetchall() == [(None,)]


def test_deleting_a_profile_deletes_its_reports(migrated):
    me, other = two_players(migrated)
    profile_id = make_profile(migrated, other)
    report(migrated, profile_id, me)

    migrated.execute("DELETE FROM talents.profiles WHERE profile_id = %s", (profile_id,))

    assert count(migrated, "profile_reports") == 0
