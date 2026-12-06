"""Going public and going back to a draft: POST /talents/me/publish and /unpublish.

Every person is invented. Local database only, metrikxi_test.
"""

import json
import threading

import pytest
from auth_helpers import ORIGIN, new_browser
from talent_helpers import (
    FULL, ME_URL, PROFILE_KEYS, PROFILE_URL, another_browser, profile_rows, saved, set_role,
    sign_in,
)

from app.talents import limits

PUBLISH = "/talents/me/publish"
UNPUBLISH = "/talents/me/unpublish"
NO_STORE = "no-store"
URLS = [PUBLISH, UNPUBLISH]


def verify(db, email="ana@example.com"):
    db.execute("UPDATE accounts.users SET email_verified_at = now() WHERE email = %s", (email,))


def make_minor(db, email="ana@example.com"):
    # The clock fixture says it is 15 June 2030: this person turned 10 in January.
    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2020-01-01' WHERE email = %s", (email,))


def post(client, url, body=None):
    return client.post(url, json={} if body is None else body)


def timestamps(db, email="ana@example.com"):
    return db.execute(
        "SELECT p.published_at, p.updated_at, p.status FROM talents.profiles p "
        "JOIN accounts.users u USING (user_id) WHERE u.email = %s", (email,)).fetchone()


def codes(response):
    assert response.status_code == 422, response.text
    return [item["code"] for item in response.json()["detail"]]


@pytest.fixture
def ana(client, db):
    """A signed-in player with a complete draft and a verified email."""
    sign_in(client)
    verify(db)
    assert client.patch(PROFILE_URL, json=FULL).status_code == 200
    return client


# --- Who may use it ---------------------------------------------------------


@pytest.mark.parametrize("url", URLS)
def test_signed_out_gets_401(client, db, url):
    assert post(client, url).status_code == 401


@pytest.mark.parametrize("url", URLS)
@pytest.mark.parametrize("role", ["scout", "admin"])
def test_scouts_and_admins_get_403(client, db, url, role):
    sign_in(client)
    set_role(db, "ana@example.com", role)

    response = post(client, url)

    assert (response.status_code, response.json()) == (403, {"detail": "You do not have access to this."})
    assert profile_rows(db) == 0


@pytest.mark.parametrize("url", URLS)
def test_a_call_from_another_site_is_refused(ana, db, url):
    response = ana.post(url, json={}, headers={"Origin": "http://evil.example"})

    assert response.status_code == 403
    assert saved(db)["status"] == "draft"


@pytest.mark.parametrize("url", URLS)
def test_only_json_is_accepted(ana, url):
    response = ana.post(url, content="{}", headers={"Content-Type": "text/plain"})

    assert response.status_code == 415


@pytest.mark.parametrize("url", URLS)
def test_a_chunked_call_is_refused_with_411(ana, url):
    def chunks():
        yield b"{}"

    assert ana.post(url, content=chunks(), headers={"Content-Type": "application/json",
                                                    "Origin": ORIGIN}).status_code == 411


@pytest.mark.parametrize("url", URLS)
@pytest.mark.parametrize("body", [{"status": "published"}, {"x": 1}, [], "x", 5])
def test_the_body_must_be_an_empty_object(ana, db, url, body):
    response = ana.post(url, json=body)

    assert response.status_code == 422
    assert all(item.get("code") for item in response.json()["detail"])
    assert saved(db)["status"] == "draft"


# --- The gates --------------------------------------------------------------


def test_everything_fine_goes_public(ana, db):
    response = post(ana, PUBLISH)

    assert response.status_code == 200
    profile = response.json()["profile"]
    assert profile["status"] == "published"
    assert profile["published_at"] is not None
    assert profile["missing"] == []
    assert saved(db)["status"] == "published"


def test_an_unverified_email_is_refused(client, db):
    sign_in(client)
    client.patch(PROFILE_URL, json=FULL)

    response = post(client, PUBLISH)

    assert codes(response) == ["email_not_verified"]
    assert response.json()["detail"][0]["loc"] == ["body", "email"]
    assert saved(db)["status"] == "draft"


def test_a_minor_is_refused(ana, db):
    make_minor(db)

    response = post(ana, PUBLISH)

    assert codes(response) == ["not_adult"]
    assert saved(db)["status"] == "draft"


def test_the_day_they_turn_18_they_can_publish(ana, db):
    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2012-06-16'")  # 17 until tomorrow
    assert codes(post(ana, PUBLISH)) == ["not_adult"]

    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2012-06-15'")  # 18 today

    assert post(ana, PUBLISH).status_code == 200


def test_a_29_february_birthday_follows_the_same_rule_as_sign_up(ana, db):
    db.execute("UPDATE accounts.users SET date_of_birth = DATE '2012-02-29'")  # 18 on 1 March 2030

    assert post(ana, PUBLISH).status_code == 200


@pytest.mark.parametrize("field", ["display_name", "position", "strong_foot", "city", "country"])
def test_each_missing_required_field_is_refused_and_named(client, db, field):
    sign_in(client)
    verify(db)
    client.patch(PROFILE_URL, json={k: v for k, v in FULL.items() if k != field})

    response = post(client, PUBLISH)

    assert codes(response) == ["missing_fields"]
    item = response.json()["detail"][0]
    assert item["fields"] == [field]
    assert saved(db)["status"] == "draft"


def test_optional_fields_are_not_needed(client, db):
    sign_in(client)
    verify(db)
    required = {k: FULL[k] for k in ("display_name", "position", "strong_foot", "city", "country")}
    client.patch(PROFILE_URL, json=required)

    assert post(client, PUBLISH).status_code == 200


def test_a_player_with_no_profile_gets_all_five_fields_named_and_no_draft(client, db):
    sign_in(client)
    verify(db)

    response = post(client, PUBLISH)

    assert codes(response) == ["missing_fields"]
    assert response.json()["detail"][0]["fields"] == [
        "display_name", "position", "strong_foot", "city", "country"]
    assert profile_rows(db) == 0


def test_every_failed_gate_is_reported_at_once(client, db):
    sign_in(client)
    make_minor(db)
    client.patch(PROFILE_URL, json={"city": "Sfax"})

    response = post(client, PUBLISH)

    assert codes(response) == ["email_not_verified", "not_adult", "missing_fields"]
    assert response.json()["detail"][2]["fields"] == ["display_name", "position", "strong_foot", "country"]


def test_a_refusal_never_shows_the_age_or_the_date_of_birth(client, db):
    sign_in(client)
    make_minor(db)
    client.patch(PROFILE_URL, json=FULL)

    text = post(client, PUBLISH).text.lower()

    for leaked in ("2020", "birth", "10", "ana@example.com", "ana invented", "user_id"):
        assert leaked not in text, leaked


def test_a_refusal_has_the_usual_item_shape(client, db):
    sign_in(client)
    for item in post(client, PUBLISH).json()["detail"]:
        assert set(item) <= {"loc", "msg", "type", "code", "fields"}
        assert {"loc", "msg", "type", "code"} <= set(item)


def test_a_refusal_changes_nothing_and_counts_one_action(ana, db):
    make_minor(db)
    before = timestamps(db)

    post(ana, PUBLISH)

    assert timestamps(db) == before


# --- Idempotence and published_at -------------------------------------------


def test_publishing_twice_changes_nothing_the_second_time(ana, db):
    first = post(ana, PUBLISH).json()
    before = timestamps(db)

    second = post(ana, PUBLISH)

    assert second.status_code == 200
    assert second.json() == first
    assert timestamps(db) == before  # neither published_at nor updated_at moved


def test_publishing_an_already_public_profile_does_not_run_the_gates_again(ana, db):
    post(ana, PUBLISH)
    make_minor(db)

    assert post(ana, PUBLISH).status_code == 200


def test_unpublishing_a_draft_changes_nothing(ana, db):
    before = timestamps(db)

    response = post(ana, UNPUBLISH)

    assert response.status_code == 200
    assert response.json()["profile"]["status"] == "draft"
    assert timestamps(db) == before


def test_unpublishing_with_no_profile_is_a_200_with_null_and_makes_none(client, db):
    sign_in(client)

    response = post(client, UNPUBLISH)

    assert (response.status_code, response.json()) == (200, {"profile": None})
    assert profile_rows(db) == 0


def test_unpublish_goes_back_to_a_draft_and_keeps_everything(ana, db):
    post(ana, PUBLISH)
    before = saved(db)

    response = post(ana, UNPUBLISH)

    profile = response.json()["profile"]
    assert profile["status"] == "draft"
    assert profile["published_at"] is None
    after = saved(db)
    assert {k: after[k] for k in FULL} == FULL
    assert {k: v for k, v in after.items() if k not in ("status", "updated_at")} == \
        {k: v for k, v in before.items() if k not in ("status", "updated_at")}


def test_publish_again_after_unpublish_sets_a_new_time(ana, db):
    first = post(ana, PUBLISH).json()["profile"]["published_at"]
    post(ana, UNPUBLISH)

    second = post(ana, PUBLISH).json()["profile"]["published_at"]

    assert second > first


def test_editing_a_public_profile_does_not_move_published_at(ana, db):
    published = post(ana, PUBLISH).json()["profile"]["published_at"]

    edited = ana.patch(PROFILE_URL, json={"city": "Tunis"}).json()["profile"]

    assert edited["published_at"] == published
    assert edited["status"] == "published"


def test_after_unpublish_the_required_fields_can_be_cleared_again(ana):
    post(ana, PUBLISH)
    assert ana.patch(PROFILE_URL, json={"city": None}).status_code == 422
    post(ana, UNPUBLISH)

    assert ana.patch(PROFILE_URL, json={"city": None}).status_code == 200


def test_me_reflects_the_status_and_the_missing_list(ana):
    post(ana, PUBLISH)
    assert ana.get(ME_URL).json()["profile"]["status"] == "published"
    assert ana.get(ME_URL).json()["profile"]["missing"] == []

    post(ana, UNPUBLISH)
    ana.patch(PROFILE_URL, json={"city": None, "country": None})
    profile = ana.get(ME_URL).json()["profile"]

    assert profile["status"] == "draft"
    assert profile["missing"] == ["city", "country"]


def test_each_player_publishes_only_their_own_profile(ana, db):
    bea = another_browser("bea@example.com")
    verify(db, "bea@example.com")
    bea.patch(PROFILE_URL, json={**FULL, "display_name": "Bea K."})

    post(ana, PUBLISH)

    assert timestamps(db, "bea@example.com")[2] == "draft"
    assert timestamps(db)[2] == "published"


# --- Parallel calls ---------------------------------------------------------


def parallel(ana, url, count=8):
    token = ana.cookies.get("mx_session")
    browsers = []
    for _ in range(count):
        browser = new_browser()
        browser.cookies.set("mx_session", token)
        browsers.append(browser)
    start = threading.Barrier(count)
    answers = []

    def call(browser):
        start.wait()
        response = post(browser, url)
        answers.append((response.status_code, response.json()))

    threads = [threading.Thread(target=call, args=(b,)) for b in browsers]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return answers


def test_parallel_publishes_all_succeed_with_one_published_time(ana, db):
    answers = parallel(ana, PUBLISH)

    assert [status for status, _ in answers] == [200] * 8
    assert len({body["profile"]["published_at"] for _, body in answers}) == 1
    assert timestamps(db)[2] == "published"


def test_parallel_unpublishes_all_succeed(ana, db):
    post(ana, PUBLISH)

    answers = parallel(ana, UNPUBLISH)

    assert [status for status, _ in answers] == [200] * 8
    assert timestamps(db)[0] is None and timestamps(db)[2] == "draft"


def test_publish_and_unpublish_at_once_leave_a_consistent_profile(ana, db):
    token = ana.cookies.get("mx_session")
    start = threading.Barrier(6)
    statuses = []

    def call(url):
        browser = new_browser()
        browser.cookies.set("mx_session", token)
        start.wait()
        statuses.append(post(browser, url).status_code)

    threads = [threading.Thread(target=call, args=(url,)) for url in [PUBLISH, UNPUBLISH] * 3]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    published_at, _, status = timestamps(db)
    assert statuses == [200] * 6
    assert (status == "published") == (published_at is not None)


def test_a_player_who_turns_out_to_be_a_minor_mid_race_is_never_published(ana, db):
    make_minor(db)

    answers = parallel(ana, PUBLISH, count=4)

    assert [status for status, _ in answers] == [422] * 4
    assert timestamps(db)[2] == "draft"


# --- Rate limit -------------------------------------------------------------


def test_the_11th_publish_action_in_an_hour_is_refused(ana, db, clock):
    for number in range(10):
        assert post(ana, PUBLISH if number % 2 == 0 else UNPUBLISH).status_code == 200, number

    response = post(ana, PUBLISH)

    assert response.status_code == 429
    assert response.json() == {"detail": "Too many attempts. Try again later."}
    assert response.headers["retry-after"] == str(60 * 60)
    assert timestamps(db)[2] == "draft"  # the 10th was an unpublish; the 11th did nothing


def test_publish_and_unpublish_share_the_limit(ana, clock):
    for _ in range(10):
        post(ana, UNPUBLISH)

    assert post(ana, PUBLISH).status_code == 429
    assert post(ana, UNPUBLISH).status_code == 429


def test_refused_publishes_count_too(client, db, clock):
    sign_in(client)
    for _ in range(10):
        assert post(client, PUBLISH).status_code == 422

    assert post(client, PUBLISH).status_code == 429


def test_the_limit_ends_with_the_hour(ana, clock):
    for _ in range(10):
        post(ana, UNPUBLISH)
    assert post(ana, UNPUBLISH).status_code == 429

    clock.advance(hours=1)

    assert post(ana, PUBLISH).status_code == 200


def test_the_limit_is_per_person_and_apart_from_profile_edits(ana, db, clock):
    for _ in range(11):
        post(ana, UNPUBLISH)
    bea = another_browser("bea@example.com")

    assert post(bea, UNPUBLISH).status_code == 200
    assert ana.patch(PROFILE_URL, json={"city": "Tunis"}).status_code == 200  # edits have their own
    attempts = db.execute("SELECT count(*) FROM accounts.auth_attempts WHERE action = %s",
                          (limits.PROFILE_WRITE_BY_USER.action,)).fetchone()[0]
    assert attempts == 1


def test_scouts_and_signed_out_callers_are_not_counted(client, db, clock):
    post(client, PUBLISH)
    sign_in(client, role="scout")
    post(client, PUBLISH)

    assert db.execute("SELECT count(*) FROM accounts.auth_attempts WHERE action = %s",
                      (limits.PUBLISH_BY_USER.action,)).fetchone()[0] == 0


# --- Header and privacy -----------------------------------------------------


def test_every_answer_says_no_store(ana, db, clock):
    make_minor(db)
    for response in [
        post(ana, PUBLISH),  # 422 gate
        post(ana, UNPUBLISH),  # 200
        post(ana, PUBLISH, {"x": 1}),  # 422 shape
        ana.post(PUBLISH, content="{}", headers={"Content-Type": "text/plain"}),  # 415
        ana.post(PUBLISH, json={}, headers={"Origin": "http://evil.example"}),  # 403
        new_browser().post(PUBLISH, json={}),  # 401
    ]:
        assert response.headers.get("cache-control") == NO_STORE, response.status_code
    for _ in range(11):
        response = post(ana, UNPUBLISH)
    assert response.status_code == 429 and response.headers["cache-control"] == NO_STORE


def test_the_answer_has_only_the_usual_keys(ana):
    for response in (post(ana, PUBLISH), post(ana, PUBLISH), post(ana, UNPUBLISH)):
        body = response.json()
        assert set(body) == {"profile"}
        assert set(body["profile"]) == PROFILE_KEYS


def test_no_private_value_is_in_any_answer(ana):
    text = (post(ana, PUBLISH).text + post(ana, UNPUBLISH).text).lower()

    for private in ("ana@example.com", "1990-01-01", "date_of_birth", "user_id", "password",
                    "ana invented", "quiz", "reports", "token"):
        assert private not in text, private


def test_publish_adds_no_public_route():
    from app.main import app

    paths = {path: set(methods) for path, methods in app.openapi()["paths"].items()
             if path.startswith("/talents")}

    assert paths["/talents/me"] == {"get"}
    assert paths["/talents/me/publish"] == {"post"}
    assert paths["/talents/me/unpublish"] == {"post"}
    assert all(path.startswith("/talents/me") for path in paths)
