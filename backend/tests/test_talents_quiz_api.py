"""Pick your side: GET and PUT /talents/me/quiz.

Every person is invented. Local database only, metrikxi_test.
"""

import json

import pytest
from auth_helpers import ORIGIN, new_browser
from talent_helpers import (
    FULL, ME_URL, PROFILE_URL, another_browser, browser_for, profile_rows, publish_directly,
    set_role, sign_in, user_id,
)

QUIZ = "/talents/me/quiz"
WING = {"answers": {"alive": "wing"}}
NONE = {"answers": {}}
SECRET = "SECRET-WORD"
METHODS = ["get", "put"]


def put(client, answers):
    return client.put(QUIZ, json={"answers": answers})


def call(client, method):
    return client.get(QUIZ) if method == "get" else client.put(QUIZ, json=WING)


def stored(db):
    return db.execute(
        "SELECT user_id, question_key, answer_key FROM talents.quiz_answers ORDER BY 1, 2"
    ).fetchall()


def codes(response, status=422):
    assert response.status_code == status, response.text
    return [(tuple(i["loc"]), i["code"]) for i in response.json()["detail"]]


@pytest.fixture
def ana(client, db, clock):
    """A signed-in player with no profile."""
    return sign_in(client)


# --- Who may use it ---------------------------------------------------------


@pytest.mark.parametrize("method", METHODS)
def test_signed_out_gets_401(client, db, method):
    assert call(client, method).status_code == 401
    assert stored(db) == []


@pytest.mark.parametrize("method", METHODS)
@pytest.mark.parametrize("role", ["scout", "admin"])
def test_scouts_and_admins_get_403(client, db, method, role):
    sign_in(client)
    set_role(db, "ana@example.com", role)

    response = call(client, method)

    assert (response.status_code, response.json()) == (
        403, {"detail": "You do not have access to this."})
    assert stored(db) == []


def test_a_change_from_another_site_is_refused(ana, db):
    response = ana.put(QUIZ, json=WING, headers={"Origin": "https://elsewhere.example"})

    assert response.status_code == 403
    assert stored(db) == []


def test_a_change_must_be_json(ana, db):
    response = ana.put(
        QUIZ, content=json.dumps(WING), headers={"Origin": ORIGIN, "Content-Type": "text/plain"})

    assert response.status_code == 415
    assert stored(db) == []


# --- Reading and saving -----------------------------------------------------


def test_nothing_is_answered_at_first(ana):
    response = ana.get(QUIZ)

    assert (response.status_code, response.json()) == (200, NONE)
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("answer", ["box", "wing", "middle", "back"])
def test_an_answer_is_saved_and_read_back(ana, db, answer):
    assert put(ana, {"alive": answer}).json() == {"answers": {"alive": answer}}
    assert ana.get(QUIZ).json() == {"answers": {"alive": answer}}
    assert stored(db) == [(user_id(db), "alive", answer)]


def test_a_new_answer_replaces_the_old_one(ana, db):
    put(ana, {"alive": "wing"})
    put(ana, {"alive": "back"})

    assert stored(db) == [(user_id(db), "alive", "back")]


def test_an_empty_object_removes_the_answers(ana, db):
    put(ana, {"alive": "wing"})

    assert put(ana, {}).json() == NONE
    assert stored(db) == []


def test_the_quiz_makes_no_profile(ana, db):
    put(ana, {"alive": "wing"})

    assert profile_rows(db) == 0
    assert ana.get(ME_URL).json() == {"profile": None}


def test_the_quiz_changes_nothing_on_a_profile(ana, db):
    before = ana.patch(PROFILE_URL, json=FULL).json()

    put(ana, {"alive": "back"})

    assert ana.get(ME_URL).json() == before


def test_a_stored_answer_the_quiz_no_longer_has_is_not_served(ana, db):
    db.execute("INSERT INTO talents.quiz_answers (user_id, question_key, answer_key) "
               "VALUES (%s, 'foot', 'left')", (user_id(db),))

    assert ana.get(QUIZ).json() == NONE


# --- What is refused --------------------------------------------------------


@pytest.mark.parametrize("answers, expected", [
    ({"alive": SECRET}, [(("body", "alive"), "unknown_answer")]),
    ({"alive": 5}, [(("body", "alive"), "unknown_answer")]),
    ({"alive": None}, [(("body", "alive"), "unknown_answer")]),
    ({SECRET: "wing"}, [(("body", "answers"), "unknown_question")]),
])
def test_a_bad_answer_is_refused_and_not_repeated(ana, db, answers, expected):
    response = put(ana, answers)

    assert codes(response) == expected
    assert SECRET not in response.text
    assert stored(db) == []


def test_one_bad_answer_keeps_the_saved_one(ana, db):
    put(ana, {"alive": "wing"})

    assert put(ana, {"alive": "box", "extra": "box"}).status_code == 422
    assert stored(db) == [(user_id(db), "alive", "wing")]


@pytest.mark.parametrize("body", [
    {}, {"answers": None}, {"answers": ["wing"]}, {"answers": "wing"},
    {"answers": {}, "user_id": 1}, {"answers": {str(n): "wing" for n in range(21)}},
])
def test_a_wrong_shape_is_refused(ana, db, body):
    assert ana.put(QUIZ, json=body).status_code == 422
    assert stored(db) == []


def test_too_many_changes_are_refused(ana, db, clock):
    for _ in range(60):
        assert put(ana, {"alive": "wing"}).status_code == 200

    response = put(ana, {"alive": "back"})

    assert response.status_code == 429
    assert response.json() == {"detail": "Too many attempts. Try again later."}
    assert response.headers["retry-after"] == "3600"
    assert stored(db) == [(user_id(db), "alive", "wing")]


def test_a_refused_answer_counts_towards_the_limit(ana, clock):
    for _ in range(60):
        assert put(ana, {"alive": "nope"}).status_code == 422

    assert put(ana, {"alive": "wing"}).status_code == 429


# --- Private ----------------------------------------------------------------


def test_each_player_sees_only_their_own_answer(ana):
    put(ana, {"alive": "wing"})
    bea = another_browser("bea@example.com")

    assert bea.get(QUIZ).json() == NONE
    put(bea, {"alive": "back"})
    assert ana.get(QUIZ).json() == WING


def test_no_one_else_is_ever_shown_an_answer(ana, db):
    profile = ana.patch(PROFILE_URL, json=FULL).json()["profile"]
    publish_directly(db)
    put(ana, {"alive": "middle"})

    for browser in (new_browser(), browser_for(db, "scout"), browser_for(db, "admin")):
        for url in (f"/talents/{profile['public_id']}", "/talents"):
            response = browser.get(url)
            text = response.text.lower()
            assert "quiz" not in text and "alive" not in text and '"middle"' not in text


def test_deleting_the_account_deletes_the_answer(ana, db):
    put(ana, {"alive": "wing"})

    db.execute("DELETE FROM accounts.users WHERE user_id = %s", (user_id(db),))

    assert stored(db) == []
