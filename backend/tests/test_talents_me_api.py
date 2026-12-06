"""A player's own profile: GET /talents/me and PATCH /talents/me/profile.

Every person is invented. These tests need the local database and run only
against metrikxi_test.
"""

import json
import threading
import uuid

import pytest
from auth_helpers import ORIGIN, new_browser
from fastapi.testclient import TestClient
from talent_helpers import (
    CLIP_KEYS, FULL, ME_URL, PROFILE_KEYS, PROFILE_URL, SIGNAL_KEYS, another_browser,
    profile_rows, publish_directly, saved, set_role, sign_in, user_id,
)

from app.main import app
from app.talents import limits

SECRET = "SECRET-WORD"
NO_STORE = "no-store"
TOO_MANY = {"detail": "Too many attempts. Try again later."}
ORIGIN_REFUSED = {"detail": "Origin not allowed."}
FORBIDDEN = {"detail": "You do not have access to this."}
NOT_SIGNED_IN = {"detail": "Not signed in."}


def patch(client, body):
    return client.patch(PROFILE_URL, json=body)


def me(client):
    response = client.get(ME_URL)
    assert response.status_code == 200
    return response.json()["profile"]


@pytest.fixture
def ana(client, db):
    """A signed-in player."""
    return sign_in(client)


def problems(response):
    """The 422 answer as {field: code}."""
    assert response.status_code == 422, response.text
    return {item["loc"][1]: item.get("code") for item in response.json()["detail"]}


# --- Who may use it --------------------------------------------------------


def test_signed_out_gets_401_on_both(client, db):
    assert client.get(ME_URL).status_code == 401
    assert patch(client, {}).status_code == 401
    assert client.get(ME_URL).json() == NOT_SIGNED_IN


@pytest.mark.parametrize("role", ["scout", "admin"])
def test_scouts_and_admins_get_403_on_both(client, db, role):
    sign_in(client)
    set_role(db, "ana@example.com", role)

    for response in (client.get(ME_URL), patch(client, {"city": "Sfax"})):
        assert (response.status_code, response.json()) == (403, FORBIDDEN)
    assert profile_rows(db) == 0


def test_a_scout_who_signed_up_as_one_gets_403(client, db):
    sign_in(client, role="scout")

    assert client.get(ME_URL).status_code == 403
    assert patch(client, {"city": "Sfax"}).status_code == 403


def test_a_player_gets_in(ana):
    assert ana.get(ME_URL).status_code == 200
    assert patch(ana, {}).status_code == 200


def test_a_disabled_account_gets_401(ana, db):
    db.execute("UPDATE accounts.users SET disabled_at = now()")

    assert ana.get(ME_URL).status_code == 401
    assert patch(ana, {}).status_code == 401


def test_a_change_from_another_site_is_refused(ana, db):
    for origin in ("http://evil.example", "", "http://localhost:4200.evil.example"):
        response = ana.patch(PROFILE_URL, json={"city": "Sfax"}, headers={"Origin": origin})
        assert (response.status_code, response.json()) == (403, ORIGIN_REFUSED), origin
    assert profile_rows(db) == 0


def test_a_change_with_no_origin_at_all_is_refused(ana, db):
    bare = TestClient(app)
    bare.cookies.set("mx_session", ana.cookies.get("mx_session"))

    response = bare.patch(PROFILE_URL, json={"city": "Sfax"})

    assert (response.status_code, response.json()) == (403, ORIGIN_REFUSED)


def test_reading_needs_no_origin(ana):
    bare = TestClient(app)
    bare.cookies.set("mx_session", ana.cookies.get("mx_session"))

    assert bare.get(ME_URL).status_code == 200


@pytest.mark.parametrize("content_type", ["text/plain", "application/x-www-form-urlencoded",
                                          "multipart/form-data; boundary=x", ""])
def test_only_json_is_accepted(ana, db, content_type):
    response = ana.patch(PROFILE_URL, content='{"city": "Sfax"}', headers={"Content-Type": content_type})

    assert (response.status_code, response.json()) == (415, {"detail": "Send JSON."})
    assert profile_rows(db) == 0


def test_a_huge_body_is_refused(ana, db):
    response = patch(ana, {"bio": "a" * 20_000})

    assert (response.status_code, response.json()) == (413, {"detail": "Request too large."})
    assert profile_rows(db) == 0


# --- Reading ---------------------------------------------------------------


def test_a_person_with_no_profile_gets_null(ana):
    response = ana.get(ME_URL)

    assert response.status_code == 200
    assert response.json() == {"profile": None}


def test_reading_never_creates_a_profile(ana, db):
    ana.get(ME_URL)

    assert profile_rows(db) == 0


def test_the_first_patch_creates_an_empty_draft(ana, db):
    response = patch(ana, {})

    assert response.status_code == 200
    profile = response.json()["profile"]
    assert set(profile) == PROFILE_KEYS
    assert profile["status"] == "draft"
    assert profile["source"] == "Self-reported"
    assert profile["published_at"] is None
    assert profile["secondary_positions"] == []
    assert profile["position_group"] is None
    assert [profile[k] for k in ("display_name", "position", "city", "bio", "pace")] == [None] * 5
    assert profile["missing"] == ["display_name", "position", "strong_foot", "city", "country"]
    assert profile["email_verified"] is False
    assert profile["signal"] == {"play_areas": [], "available_from": None, "open_to_trials": False}
    assert profile["clips"] == []
    assert profile_rows(db) == 1


def test_the_public_id_is_a_uuid_and_does_not_change(ana):
    first = patch(ana, {}).json()["profile"]["public_id"]
    patch(ana, {"city": "Sfax"})

    assert str(uuid.UUID(first)) == first
    assert me(ana)["public_id"] == first


def test_age_is_worked_out_from_the_private_date_of_birth(ana, db):
    # The client fixture sets the date to 15 June 2030; sign-up used 1 January 1990.
    assert patch(ana, {}).json()["profile"]["age"] == 40

    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2000-02-29'")
    assert me(ana)["age"] == 30  # not yet 30 on 15 June? born 29 Feb 2000: 30 since 1 March 2030

    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2000-06-16'")
    assert me(ana)["age"] == 29  # the birthday is tomorrow

    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2000-06-15'")
    assert me(ana)["age"] == 30  # the birthday is today


def test_email_verified_follows_the_account(ana, db):
    patch(ana, {})
    assert me(ana)["email_verified"] is False

    db.execute("UPDATE accounts.users SET email_verified_at = now()")

    assert me(ana)["email_verified"] is True


def test_the_signal_and_clips_are_read_from_their_tables(ana, db):
    profile_id = patch(ana, {}).json()  # creates the draft
    pid = db.execute("SELECT profile_id FROM talents.profiles").fetchone()[0]
    db.execute(
        "INSERT INTO talents.signals (profile_id, play_areas, available_from, open_to_trials) "
        "VALUES (%s, %s, DATE '2031-01-01', true)", (pid, ["city", "europe"]),
    )
    db.execute("INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, 2, %s)",
               (pid, "https://vimeo.com/2"))
    db.execute("INSERT INTO talents.clip_links (profile_id, slot, url) VALUES (%s, 1, %s)",
               (pid, "https://youtu.be/1"))

    profile = me(ana)

    assert profile_id["profile"]["signal"]["open_to_trials"] is False  # before the rows
    assert set(profile["signal"]) == SIGNAL_KEYS
    assert profile["signal"] == {
        "play_areas": ["city", "europe"], "available_from": "2031-01-01", "open_to_trials": True,
    }
    assert profile["clips"] == [
        {"url": "https://youtu.be/1", "platform": "youtube"},
        {"url": "https://vimeo.com/2", "platform": "vimeo"},
    ]
    assert all(set(clip) == CLIP_KEYS for clip in profile["clips"])


def test_each_player_sees_only_their_own_profile(ana, db):
    patch(ana, {"display_name": "Ana's name", "city": "Sfax"})
    bea = another_browser("bea@example.com")

    assert bea.get(ME_URL).json() == {"profile": None}
    patch(bea, {"display_name": "Bea's name", "city": "Tunis"})

    assert me(ana)["display_name"] == "Ana's name"
    assert me(bea)["display_name"] == "Bea's name"
    assert profile_rows(db) == 2


# --- Creating and editing --------------------------------------------------


def test_a_full_profile_is_saved_and_returned(ana, db):
    response = patch(ana, FULL)

    assert response.status_code == 200
    profile = response.json()["profile"]
    assert {k: profile[k] for k in FULL} == FULL
    assert profile["position_group"] == "Attack"
    assert profile["missing"] == []
    assert profile["status"] == "draft"  # saving never publishes
    stored = saved(db)
    assert {k: stored[k] for k in FULL} == FULL


def test_the_answer_to_a_change_is_the_same_as_reading_it_again(ana):
    changed = patch(ana, FULL).json()["profile"]

    assert me(ana) == changed


def test_only_the_fields_sent_change(ana, db):
    patch(ana, FULL)

    patch(ana, {"city": "Tunis"})

    assert saved(db) == {**saved(db), **FULL, "city": "Tunis"}
    assert me(ana)["city"] == "Tunis"
    assert me(ana)["pace"] == 86


def test_an_empty_change_changes_nothing_and_does_not_touch_the_time(ana, db):
    patch(ana, FULL)
    before = saved(db)

    response = patch(ana, {})

    assert response.status_code == 200
    assert saved(db) == before


def test_a_change_moves_the_updated_time_forward(ana, db):
    patch(ana, {"city": "Sfax"})
    before = saved(db)["updated_at"]

    patch(ana, {"city": "Tunis"})

    assert saved(db)["updated_at"] > before


def test_a_second_first_call_edits_the_same_profile(ana, db):
    patch(ana, {"city": "Sfax"})
    patch(ana, {"display_name": "Ziad H."})

    assert profile_rows(db) == 1


def test_null_clears_what_may_be_empty(ana, db):
    patch(ana, FULL)

    response = patch(ana, {
        "current_club": None, "height_cm": None, "pace": None, "dribbling": None,
        "passing": None, "finishing": None, "physical": None, "bio": None,
        "secondary_positions": None,
    })

    profile = response.json()["profile"]
    for field in ("current_club", "height_cm", "pace", "dribbling", "passing", "finishing",
                  "physical", "bio"):
        assert profile[field] is None, field
    assert profile["secondary_positions"] == []
    assert profile["city"] == "Sfax"  # untouched


def test_a_skill_that_is_cleared_is_unknown_not_zero(ana, db):
    patch(ana, {"pace": 80})

    patch(ana, {"pace": None})

    assert saved(db)["pace"] is None
    assert me(ana)["pace"] is None


def test_a_draft_can_have_required_fields_cleared_and_shows_them_as_missing(ana):
    patch(ana, FULL)

    profile = patch(ana, {"display_name": None, "position": None}).json()["profile"]

    assert profile["missing"] == ["display_name", "position"]
    assert profile["position_group"] is None


def test_empty_text_becomes_null(ana, db):
    patch(ana, FULL)

    patch(ana, {"bio": "", "current_club": "   ", "display_name": "  "})

    stored = saved(db)
    assert (stored["bio"], stored["current_club"], stored["display_name"]) == (None, None, None)


def test_text_is_tidied_before_it_is_saved(ana):
    profile = patch(ana, {
        "display_name": "  Ziad     H.  ", "bio": "One.\r\n\r\n\r\n\r\nTwo.  ", "city": "Gabès",
    }).json()["profile"]

    assert profile["display_name"] == "Ziad H."
    assert profile["bio"] == "One.\n\nTwo."
    assert profile["city"] == "Gabès"


def test_repeated_other_positions_are_dropped(ana):
    profile = patch(ana, {"position": "LW", "secondary_positions": ["RW", "RW", "CF"]}).json()["profile"]

    assert profile["secondary_positions"] == ["RW", "CF"]


def test_swapping_the_main_and_an_other_position_in_one_change_works(ana):
    patch(ana, {"position": "LW", "secondary_positions": ["RW"]})

    profile = patch(ana, {"position": "RW", "secondary_positions": ["LW"]}).json()["profile"]

    assert (profile["position"], profile["secondary_positions"]) == ("RW", ["LW"])
    assert profile["position_group"] == "Attack"


@pytest.mark.parametrize("position, group", [
    ("GK", "Goalkeeper"), ("CB", "Defender"), ("CM", "Midfield"), ("ST", "Attack"),
])
def test_the_position_group_follows_the_position(ana, position, group):
    assert patch(ana, {"position": position}).json()["profile"]["position_group"] == group


def test_goalkeepers_may_have_a_profile(ana):
    profile = patch(ana, {"position": "GK", "strong_foot": "right"}).json()["profile"]

    assert profile["position"] == "GK"


@pytest.mark.parametrize("name", ["می‌خواهم", "زياد الهمامي", "Zïad Hámdi", "Étoile du Sahel"])
def test_names_in_other_scripts_are_saved(ana, name):
    # The database has its own check on top of the rules: they must agree.
    assert patch(ana, {"display_name": name, "current_club": name}).status_code == 200
    assert me(ana)["display_name"] == name


def test_the_account_name_is_not_the_profile_name(ana):
    profile = patch(ana, {"city": "Sfax"}).json()["profile"]

    assert profile["display_name"] is None  # "Ana Invented" stays private
    assert "Ana Invented" not in json.dumps(profile)


# --- Refused changes -------------------------------------------------------

BAD = [
    ("display_name", "<b>Ziad</b>", "html_characters"),
    ("display_name", "a" * 81, "too_long"),
    ("display_name", "Zi\x07ad", "hidden_characters"),
    ("display_name", "Zi\nad", "hidden_characters"),
    ("display_name", "Call me 20 123 456", "contact_details"),
    ("display_name", "ziad@example.com", "contact_details"),
    ("city", "Sfax<", "html_characters"),
    ("city", "a" * 81, "too_long"),
    ("city", "Sfax‮", "hidden_characters"),
    ("current_club", "https://example.com", "contact_details"),
    ("current_club", "www.example.com", "contact_details"),
    ("current_club", "a" * 81, "too_long"),
    ("bio", "a" * 501, "too_long"),
    ("bio", "mail me ziad@example.com", "contact_details"),
    ("bio", "+216 20 - 123 - 456", "contact_details"),
    ("bio", "born 06/12/2005", "contact_details"),
    ("bio", "<script>x</script>", "html_characters"),
    ("bio", "a\tb", "hidden_characters"),
    ("country", "XX", "unknown_country"),
    ("country", "tn", "unknown_country"),
    ("country", "Tunisia", "unknown_country"),
    ("position", "XX", "unknown_position"),
    ("position", "lw", "unknown_position"),
    ("strong_foot", "Left", "unknown_foot"),
    ("strong_foot", "either", "unknown_foot"),
    ("secondary_positions", ["XX"], "unknown_position"),
    ("secondary_positions", ["RW", "CF", "ST", "CAM"], "too_many"),
    ("height_cm", 119, "out_of_range"),
    ("height_cm", 231, "out_of_range"),
    ("height_cm", 0, "out_of_range"),
    ("height_cm", -178, "out_of_range"),
    ("pace", 0, "out_of_range"),
    ("pace", 100, "out_of_range"),
    ("dribbling", -1, "out_of_range"),
    ("passing", 1000, "out_of_range"),
    ("finishing", 0, "out_of_range"),
    ("physical", 100, "out_of_range"),
]


@pytest.mark.parametrize("field, value, code", BAD)
def test_a_wrong_value_is_a_422_with_the_field_and_a_code(ana, db, field, value, code):
    response = patch(ana, {field: value})

    assert problems(response) == {field: code}
    item = response.json()["detail"][0]
    assert item["loc"] == ["body", field]
    assert item["type"] == "value_error"
    assert item["msg"].endswith(".")
    assert profile_rows(db) == 0  # a refused first call leaves no draft behind


@pytest.mark.parametrize("field, value, code", BAD)
def test_a_wrong_value_is_never_sent_back(ana, field, value, code):
    marked = f"{SECRET}{value}" if isinstance(value, str) else value
    response = patch(ana, {field: marked})

    assert SECRET not in response.text


def test_the_contact_message_is_the_agreed_one(ana):
    response = patch(ana, {"bio": "ziad@example.com"})

    assert response.json()["detail"][0]["msg"] == "Do not put contact details in your profile."


def test_every_problem_is_listed_at_once(ana, db):
    response = patch(ana, {"city": "<b>", "pace": 0, "country": "XX", "bio": "a" * 501})

    assert problems(response) == {
        "city": "html_characters", "pace": "out_of_range", "country": "unknown_country",
        "bio": "too_long",
    }


def test_nothing_is_saved_if_any_field_is_wrong(ana, db):
    patch(ana, FULL)
    before = saved(db)

    response = patch(ana, {"city": "Tunis", "display_name": "Karim D.", "pace": 0})

    assert problems(response) == {"pace": "out_of_range"}
    assert saved(db) == before
    assert me(ana)["city"] == "Sfax"


def test_a_wrong_main_position_and_list_are_both_reported(ana):
    response = patch(ana, {"position": "XX", "secondary_positions": ["YY"]})

    assert problems(response) == {
        "position": "unknown_position", "secondary_positions": "unknown_position",
    }


def test_an_other_position_cannot_be_the_main_one(ana):
    patch(ana, {"position": "LW"})

    response = patch(ana, {"secondary_positions": ["LW"]})

    assert problems(response) == {"secondary_positions": "same_as_main"}
    assert me(ana)["secondary_positions"] == []


def test_a_new_main_position_cannot_be_a_saved_other_one(ana):
    patch(ana, {"position": "LW", "secondary_positions": ["RW", "CF"]})

    response = patch(ana, {"position": "RW"})

    assert problems(response) == {"position": "same_as_main"}
    assert me(ana)["position"] == "LW"


@pytest.mark.parametrize("field, empty", [
    ("display_name", None), ("display_name", ""), ("display_name", "   "),
    ("city", None), ("city", ""), ("city", "   "),
    ("position", None), ("strong_foot", None), ("country", None),
])
def test_a_public_profile_cannot_lose_a_field_it_needs(ana, db, field, empty):
    patch(ana, FULL)
    publish_directly(db)

    response = patch(ana, {field: empty})

    assert problems(response) == {field: "required_while_published"}
    assert response.json()["detail"][0]["msg"] == (
        "This is needed while your profile is public. Unpublish it first."
    )
    assert saved(db)[field] == FULL[field]


def test_a_public_profile_can_still_be_edited(ana, db):
    patch(ana, FULL)
    publish_directly(db)

    response = patch(ana, {"city": "Tunis", "bio": None, "pace": None, "current_club": None})

    assert response.status_code == 200
    profile = response.json()["profile"]
    assert (profile["city"], profile["bio"], profile["pace"]) == ("Tunis", None, None)
    assert profile["status"] == "published"  # an edit never changes the status


# --- A body that is not what we accept at all ------------------------------


@pytest.mark.parametrize("field, value", [
    ("status", "published"), ("public_id", str(uuid.uuid4())), ("user_id", 1),
    ("profile_id", 1), ("email", "ana@example.com"), ("date_of_birth", "1990-01-01"),
    ("birth_year", 1990), ("age", 30), ("missing", []), ("source", "Pro database"),
    ("published_at", "2030-01-01T00:00:00Z"), ("signal", {}), ("clips", []),
    ("position_group", "Attack"), ("email_verified", True), ("role", "admin"),
    ("unknown", 1),
])
def test_a_field_that_cannot_be_set_is_an_error(ana, db, field, value):
    response = patch(ana, {"city": "Sfax", field: value})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", field]
    assert profile_rows(db) == 0  # nothing was saved, not even the valid city


@pytest.mark.parametrize("field, value", [
    ("height_cm", "180"), ("height_cm", 180.5), ("height_cm", 180.0), ("height_cm", True),
    ("pace", "50"), ("pace", 50.5), ("pace", False), ("pace", [50]),
    ("position", 5), ("strong_foot", ["left"]), ("country", 216),
    ("display_name", 5), ("display_name", ["Ziad"]), ("city", {"a": 1}), ("bio", True),
    ("current_club", 1.5),
    ("secondary_positions", "RW"), ("secondary_positions", [5]), ("secondary_positions", [["RW"]]),
    ("secondary_positions", ["RW"] * 21),
    ("pace", 10**9 + 1), ("bio", "a" * 2001),
])
def test_a_value_of_the_wrong_type_is_a_422_before_anything_is_saved(ana, db, field, value):
    response = patch(ana, {field: value})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][:2] == ["body", field]
    assert profile_rows(db) == 0


@pytest.mark.parametrize("field, value", [
    ("height_cm", SECRET), ("pace", SECRET), ("pace", [SECRET]), ("height_cm", {"a": SECRET}),
    ("position", [SECRET]), ("position", {"a": SECRET}), ("position", 31337),
    ("display_name", [SECRET]), ("display_name", {"a": SECRET}), ("display_name", 31337),
    ("secondary_positions", SECRET), ("secondary_positions", [SECRET, 31337]),
    ("country", 31337), ("strong_foot", 31337.5), ("pace", 31337.5), ("height_cm", 31337.5),
])
def test_a_value_of_the_wrong_type_is_never_sent_back(ana, field, value):
    response = patch(ana, {field: value})

    assert response.status_code == 422
    assert "SECRET" not in response.text
    assert "31337" not in response.text


@pytest.mark.parametrize("body", ["[]", '["city"]', '"city"', "5", "null", "true"])
def test_a_body_that_is_not_an_object_is_a_422(ana, db, body):
    response = ana.patch(PROFILE_URL, content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 422
    assert profile_rows(db) == 0


def test_no_body_at_all_is_not_json(ana, db):
    response = ana.patch(PROFILE_URL)

    assert (response.status_code, response.json()) == (415, {"detail": "Send JSON."})


def test_a_body_that_is_not_json_is_a_422(ana, db):
    response = ana.patch(PROFILE_URL, content="{not json", headers={"Content-Type": "application/json"})

    assert response.status_code == 422
    assert profile_rows(db) == 0


# --- The one-profile rule, with requests at the same moment ----------------


def test_parallel_first_calls_make_one_profile_and_no_error(ana, db):
    token = ana.cookies.get("mx_session")
    browsers = []
    for _ in range(8):
        browser = new_browser()
        browser.cookies.set("mx_session", token)
        browsers.append(browser)
    start = threading.Barrier(len(browsers))
    answers = []

    def first_call(browser, city):
        start.wait()  # all of them at once
        answers.append(patch(browser, {"city": city}).status_code)

    threads = [threading.Thread(target=first_call, args=(b, f"City {i}"))
               for i, b in enumerate(browsers)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert answers == [200] * 8
    assert profile_rows(db) == 1
    assert saved(db)["city"].startswith("City ")


# --- Rate limit ------------------------------------------------------------


def attempts(db):
    return db.execute(
        "SELECT coalesce(sum(attempts), 0)::int FROM accounts.auth_attempts WHERE action = %s",
        (limits.PROFILE_WRITE_BY_USER.action,),
    ).fetchone()[0]


def test_the_61st_change_in_an_hour_is_refused_with_a_retry_time(ana, db, clock):
    for number in range(60):
        assert patch(ana, {"city": f"City {number}"}).status_code == 200, number

    response = patch(ana, {"city": "One too many"})

    assert response.status_code == 429
    assert response.json() == TOO_MANY
    assert response.headers["retry-after"] == str(60 * 60)
    assert saved(db)["city"] == "City 59"  # the refused change was not applied


def test_the_limit_ends_with_the_hour(ana, clock):
    for _ in range(60):
        patch(ana, {})
    assert patch(ana, {}).status_code == 429

    clock.advance(hours=1)

    assert patch(ana, {"city": "Sfax"}).status_code == 200


def test_changes_that_fail_the_rules_count_too(ana, db, clock):
    for _ in range(30):
        assert patch(ana, {"pace": 0}).status_code == 422
    for _ in range(30):
        assert patch(ana, {"pace": 80}).status_code == 200

    assert patch(ana, {"pace": 81}).status_code == 429
    assert attempts(db) == 61


def test_a_body_of_the_wrong_shape_is_not_counted(ana, db, clock):
    for body in ([], {"status": "published"}, {"pace": "50"}):
        assert patch(ana, body).status_code == 422

    assert attempts(db) == 0


def test_the_limit_is_per_person(ana, db, clock):
    for _ in range(61):
        patch(ana, {})
    bea = another_browser("bea@example.com")

    assert patch(ana, {}).status_code == 429
    assert patch(bea, {"city": "Tunis"}).status_code == 200


def test_reading_is_not_limited(ana, clock):
    for _ in range(61):
        patch(ana, {})

    assert ana.get(ME_URL).status_code == 200


def test_scouts_and_signed_out_callers_use_none_of_it(client, db, clock):
    patch(client, {})  # signed out
    sign_in(client, role="scout")
    patch(client, {})

    assert attempts(db) == 0


def test_the_counter_holds_no_user_id(ana, db, clock):
    patch(ana, {})

    row = db.execute(
        "SELECT key_hash FROM accounts.auth_attempts WHERE action = %s",
        (limits.PROFILE_WRITE_BY_USER.action,),
    ).fetchone()
    assert len(bytes(row[0])) == 32  # a hash, not a number


# --- The header ------------------------------------------------------------


def test_every_answer_says_no_store(ana, db, clock):
    big = {"bio": "a" * 20_000}
    for response in [
        ana.get(ME_URL),
        patch(ana, {"city": "Sfax"}),
        patch(ana, {"pace": 0}),  # a rule: 422
        patch(ana, {"pace": "50"}),  # the shape: 422
        patch(ana, {"status": "published"}),  # a field that cannot be set: 422
        patch(ana, big),  # 413
        ana.patch(PROFILE_URL, content="{}", headers={"Content-Type": "text/plain"}),  # 415
        ana.patch(PROFILE_URL, json={}, headers={"Origin": "http://evil.example"}),  # 403
        new_browser().get(ME_URL),  # 401
        new_browser().patch(PROFILE_URL, json={}),  # 401
    ]:
        assert response.headers.get("cache-control") == NO_STORE, (
            response.status_code, response.text[:80]
        )


def test_the_403_for_a_scout_and_the_429_say_no_store(client, db, clock):
    sign_in(client, role="scout")
    assert client.get(ME_URL).headers["cache-control"] == NO_STORE

    player = another_browser("bea@example.com")
    for _ in range(61):
        response = patch(player, {})
    assert response.status_code == 429
    assert response.headers["cache-control"] == NO_STORE


def test_the_error_answers_keep_their_usual_shape(ana):
    signed_out = new_browser()

    assert signed_out.get(ME_URL).json() == NOT_SIGNED_IN
    assert patch(ana, {"pace": "x"}).json()["detail"][0].keys() == {"loc", "msg", "type"}


# --- Privacy ---------------------------------------------------------------


def test_the_answer_has_only_the_listed_keys(ana, db):
    patch(ana, FULL)
    other = user_id(db)
    db.execute("INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
               "VALUES (%s, 'foot', 'left')", (other,))
    bea = another_browser("bea@example.com")
    patch(bea, {"city": "Tunis"})
    bea_profile = db.execute(
        "SELECT profile_id FROM talents.profiles p JOIN accounts.users u USING (user_id) "
        "WHERE u.email = 'bea@example.com'").fetchone()[0]
    db.execute("INSERT INTO talents.profile_reports (profile_id, reporter_user_id, reason) "
               "VALUES (%s, %s, 'other')", (bea_profile, other))

    for response in (ana.get(ME_URL), patch(ana, {"city": "Sfax"}), bea.get(ME_URL)):
        body = response.json()
        assert set(body) == {"profile"}
        assert set(body["profile"]) == PROFILE_KEYS
        assert set(body["profile"]["signal"]) == SIGNAL_KEYS


def test_no_private_value_is_in_the_answer(ana, db):
    patch(ana, FULL)
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    text = json.dumps([ana.get(ME_URL).json(), patch(ana, {"city": "Sfax"}).json()]).lower()

    # ("Self-reported" is the label the answer must carry, so "reported" is allowed.)
    for private in ("ana@example.com", "1990-01-01", "date_of_birth", "user_id", "password",
                    "ana invented", "quiz", "reports", "token", "role"):
        assert private not in text, private


def test_the_date_of_birth_cannot_be_read_or_changed_here(ana):
    response = patch(ana, {"date_of_birth": "2010-01-01"})

    assert response.status_code == 422
    assert "2010" not in response.text
    assert "date_of_birth" not in ana.get(ME_URL).text


def test_the_answer_says_where_every_number_comes_from(ana):
    assert patch(ana, FULL).json()["profile"]["source"] == "Self-reported"


# --- A draft is visible nowhere else ---------------------------------------


def test_a_draft_is_not_reachable_without_signing_in(ana):
    profile = patch(ana, FULL).json()["profile"]
    stranger = new_browser()

    for url in (ME_URL, f"/talents/{profile['public_id']}", "/talents", "/talents/"):
        response = stranger.get(url)
        assert response.status_code in (401, 404), url
        assert "Ziad" not in response.text
        assert profile["public_id"] not in response.text


def test_another_signed_in_person_cannot_reach_it_either(ana):
    profile = patch(ana, FULL).json()["profile"]
    bea = another_browser("bea@example.com")

    assert bea.get(ME_URL).json() == {"profile": None}
    for url in (f"/talents/{profile['public_id']}", f"/talents/{profile['public_id']}/twins"):
        response = bea.get(url)
        assert response.status_code == 404
        assert "Ziad" not in response.text


def test_there_is_no_public_talent_route_yet():
    # Step 6 adds the public routes and replaces this test.
    paths = {path for path in app.openapi()["paths"] if path.startswith("/talents")}

    assert paths == {"/talents/me", "/talents/me/profile"}
    assert not any(
        "get" in methods for path, methods in app.openapi()["paths"].items()
        if path.startswith("/talents") and path != "/talents/me"
    )


def test_the_pro_routes_know_nothing_about_talents(ana, db):
    patch(ana, FULL)

    for url in ("/players", "/players?q=Ziad"):
        response = ana.get(url)
        assert "Ziad" not in response.text
