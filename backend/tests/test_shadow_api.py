"""Shadow XI: who may use it, saving, removing and placing, and what it never says.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import json
import threading
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from auth_helpers import TODAY, new_browser
from conftest import TEST_DATABASE
from talent_helpers import browser_for, make_talent, user_id

from app import cli
from app.database import connect
from app.repositories import accounts
from app.security import COOKIE_NAME
from app.services import auth
from app.talents import shadow_repository, shadow_rules

XI = "/scout/shadow-xi"
NOT_FOUND = {"detail": "Profile not found."}


def player_url(public_id):
    return f"{XI}/players/{public_id}"


def slot_url(slot):
    return f"{XI}/slots/{slot}"


def save(browser, public_id):
    return browser.put(player_url(public_id), json={})


def place(browser, slot, public_id):
    return browser.put(slot_url(slot), json={"public_id": public_id})


def look(browser):
    response = browser.get(XI)
    assert response.status_code == 200, response.text
    return response.json()


def pitch(browser):
    """{slot: name} of the filled slots, and the names on the shortlist."""
    squad = look(browser)
    placed = {s["slot"]: s["player"]["display_name"] for s in squad["slots"] if s["player"]}
    return placed, [p["display_name"] for p in squad["shortlist"]]


def rows(db):
    """Every save as (profile public_id, slot)."""
    return sorted(
        (str(public_id), slot) for public_id, slot in db.execute(
            "SELECT p.public_id, s.slot FROM talents.shadow_saves s "
            "JOIN talents.profiles p USING (profile_id)"
        ).fetchall()
    )


def code(response):
    return response.json()["detail"][0]["code"]


def answer(response):
    """Everything a caller can tell two answers apart by."""
    headers = {name: value for name, value in response.headers.items() if name != "date"}
    return response.status_code, response.content, headers


def signed_in_player(db, email="ziad@example.com", name="Ziad H.", **fields):
    """A published player who can use the API themselves. Returns (browser, public_id)."""
    public_id = make_talent(db, name, email=email, **fields)
    number = user_id(db, email)
    db.execute("UPDATE accounts.users SET email_verified_at = now() WHERE user_id = %s",
               (number,))
    token = uuid4().hex
    accounts.create_session(db, token_hash=auth.hash_token(token), user_id=number,
                            lifetime=timedelta(days=1))
    browser = new_browser()
    browser.cookies.set(COOKIE_NAME, token)
    return browser, public_id


def publish(browser, action="publish"):
    response = browser.post(f"/talents/me/{action}", json={})
    assert response.status_code == 200, response.text


@pytest.fixture
def scout(client, db):
    return browser_for(db, "scout", "sami@example.com")


@pytest.fixture
def ziad(client, db):
    return make_talent(db, "Ziad H.")


@pytest.fixture
def nour(client, db):
    return make_talent(db, "Nour A.")


# --- Who may use it ---------------------------------------------------------

ROUTES = [
    ("GET", XI, None),
    ("PUT", player_url("{id}"), {}),
    ("DELETE", player_url("{id}"), None),
    ("PUT", slot_url("LB"), {"public_id": "{id}"}),
    ("DELETE", slot_url("LB"), None),
]


def call(browser, method, path, body, public_id):
    if body:
        body = {key: value.format(id=public_id) for key, value in body.items()}
    return browser.request(method, path.format(id=public_id), json=body)


REFUSED = {
    "stranger": (401, None),
    "player": (403, None),
    "unconfirmed scout": (403, "email_not_verified"),
    "unverified scout": (403, "scout_not_verified"),
}


def refused_browser(db, who):
    if who == "stranger":
        return new_browser()
    if who == "player":
        return browser_for(db, "player")
    if who == "unconfirmed scout":
        return browser_for(db, "scout", verified=False)
    return browser_for(db, "scout", checked=False)


@pytest.mark.parametrize("who", list(REFUSED))
@pytest.mark.parametrize("method, path, body", ROUTES)
def test_others_are_refused_before_any_profile_is_read(
    db, client, ziad, monkeypatch, who, method, path, body
):
    def looked(*args, **kwargs):
        raise AssertionError("a profile was looked up")

    for name in ("lock_visible", "is_saved", "saved_count", "saved_players"):
        monkeypatch.setattr(shadow_repository, name, looked)
    status, expected = REFUSED[who]
    browser = refused_browser(db, who)

    for public_id in (ziad, str(uuid4()), "nonsense"):
        response = call(browser, method, path, body, public_id)

        assert response.status_code == status
        if expected:
            assert code(response) == expected
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-robots-tag"] == "noindex"
    assert rows(db) == []


@pytest.mark.parametrize("role", ["scout", "admin"])
def test_a_verified_scout_and_an_admin_may(db, client, ziad, role):
    browser = browser_for(db, role)

    statuses = [call(browser, method, path, body, ziad).status_code
                for method, path, body in ROUTES]

    assert statuses == [200, 204, 204, 204, 204]


def test_a_scout_who_is_no_longer_verified_keeps_the_squad_but_cannot_open_it(db, scout, ziad):
    save(scout, ziad)
    accounts.set_scout_verified(db, user_id(db, "sami@example.com"), False)

    assert scout.get(XI).status_code == 403
    assert rows(db) == [(ziad, None)]


@pytest.mark.parametrize("method, path, body", [r for r in ROUTES if r[0] != "GET"])
def test_a_change_must_come_from_our_own_pages(db, scout, ziad, method, path, body):
    scout.headers["Origin"] = "https://elsewhere.example"

    assert call(scout, method, path, body, ziad).status_code == 403
    assert rows(db) == []


@pytest.mark.parametrize("path", [player_url("{id}"), slot_url("LB")])
def test_a_change_with_a_body_must_be_json(db, scout, ziad, path):
    response = scout.put(path.format(id=ziad), content=json.dumps({"public_id": ziad}),
                         headers={"Content-Type": "text/plain"})

    assert response.status_code == 415
    assert rows(db) == []


# --- Saving and removing ----------------------------------------------------


def test_an_empty_squad(db, scout):
    squad = look(scout)

    assert squad == {
        "source": "Self-reported",
        "formation": "4-3-3",
        "fit_caption": "% is the average of three self-rated skills for this position.",
        "slots": [{"slot": slot, "player": None, "fit": None}
                  for slot in shadow_rules.FORMATIONS["4-3-3"]],
        "shortlist": [],
        "stats": {"filled": 0, "average_age": None, "left_footed": 0},
    }


def test_a_saved_player_is_on_the_shortlist(db, scout, ziad):
    response = save(scout, ziad)

    assert (response.status_code, response.content) == (204, b"")
    [card] = look(scout)["shortlist"]
    assert card == {"public_id": ziad, "display_name": "Ziad H.", "position": "CM",
                    "strong_foot": "right", "age": card["age"], "city": "Tunis"}
    assert rows(db) == [(ziad, None)]


def test_saving_again_changes_nothing(db, scout, ziad):
    place(scout, "CM", ziad)

    assert save(scout, ziad).status_code == 204
    assert rows(db) == [(ziad, "CM")]


def test_the_latest_saved_comes_first(db, scout, ziad, nour):
    save(scout, ziad)
    save(scout, nour)

    assert pitch(scout) == ({}, ["Nour A.", "Ziad H."])


def test_a_player_with_the_public_link_off_can_be_saved(db, scout):
    public_id = make_talent(db, public_link=False)

    assert save(scout, public_id).status_code == 204


def test_no_answer_holds_a_contact_a_birth_date_or_an_account(db, scout):
    public_id = make_talent(db, "Shown P.", born="1993-11-27", email="secret.p@example.com")
    place(scout, "CM", public_id)

    text = scout.get(XI).text.lower()

    for secret in ("secret.p", "@", "1993", "private account name", "user_id", "profile_id",
                   "date_of_birth"):
        assert secret not in text, secret


def test_removing_takes_them_off_the_pitch_too(db, scout, ziad, nour):
    place(scout, "CM", ziad)
    save(scout, nour)

    assert scout.delete(player_url(ziad)).status_code == 204
    assert rows(db) == [(nour, None)]


def test_removing_always_answers_the_same(db, scout, ziad, nour):
    save(scout, ziad)
    draft = make_talent(db, status="draft")

    answers = [answer(scout.delete(player_url(public_id)))
               for public_id in (ziad, ziad, nour, draft, str(uuid4()), "nonsense")]

    assert all(a == answers[0] for a in answers)
    assert answers[0][:2] == (204, b"")


def test_one_scout_never_sees_or_touches_anothers(db, scout, ziad):
    other = browser_for(db, "scout")
    place(scout, "CM", ziad)

    assert pitch(other) == ({}, [])
    other.delete(player_url(ziad))
    other.delete(slot_url("CM"))

    assert pitch(scout) == ({"CM": "Ziad H."}, [])


# --- The same 404 -----------------------------------------------------------


def hidden_players(db):
    """One profile for every reason not to show one, and no profile at all."""
    return {
        "missing": str(uuid4()),
        "malformed": "nonsense",
        "braces": "{" + str(uuid4()) + "}",
        "draft": make_talent(db, status="draft"),
        "disabled": make_talent(db, disabled=True),
        "minor": make_talent(db, born=f"{TODAY.year - 17}-01-01"),
    }


@pytest.mark.parametrize("try_it", [save, lambda b, i: place(b, "LB", i)], ids=["save", "place"])
def test_every_player_who_cannot_be_saved_gives_one_404(db, scout, try_it):
    answers = {why: answer(try_it(scout, public_id))
               for why, public_id in hidden_players(db).items()}

    assert answers["missing"][:2] == (404, json.dumps(NOT_FOUND, separators=(",", ":")).encode())
    assert all(a == answers["missing"] for a in answers.values()), answers
    assert rows(db) == []


@pytest.mark.parametrize("hide", [
    "UPDATE talents.profiles SET status = 'draft', published_at = NULL WHERE public_id = %s",
    "UPDATE accounts.users SET disabled_at = now() WHERE user_id = "
    "(SELECT user_id FROM talents.profiles WHERE public_id = %s)",
])
def test_a_player_saved_earlier_and_now_hidden_is_the_same_404(db, scout, ziad, hide):
    save(scout, ziad)
    db.execute(hide, (ziad,))

    unknown = answer(save(scout, str(uuid4())))

    assert answer(save(scout, ziad)) == unknown
    assert answer(place(scout, "LB", ziad)) == unknown


# --- The slots --------------------------------------------------------------


def test_placing_saves_and_fills_the_slot(db, scout, ziad):
    response = place(scout, "LB", ziad)

    assert response.status_code == 204
    assert pitch(scout) == ({"LB": "Ziad H."}, [])


def test_moving_leaves_the_old_slot_empty(db, scout, ziad):
    place(scout, "LB", ziad)

    place(scout, "ST", ziad)

    assert pitch(scout) == ({"ST": "Ziad H."}, [])


def test_whoever_was_there_goes_to_the_shortlist(db, scout, ziad, nour):
    place(scout, "LB", ziad)
    place(scout, "ST", nour)

    place(scout, "LB", nour)

    assert pitch(scout) == ({"LB": "Nour A."}, ["Ziad H."])
    assert rows(db) == sorted([(ziad, None), (nour, "LB")])


def test_emptying_a_slot_keeps_the_player_saved(db, scout, ziad):
    place(scout, "LB", ziad)

    assert scout.delete(slot_url("LB")).status_code == 204
    assert scout.delete(slot_url("LB")).status_code == 204  # already empty: the same

    assert pitch(scout) == ({}, ["Ziad H."])


@pytest.mark.parametrize("slot", ["CB", "LST", "lb", "nonsense"])
def test_a_slot_the_formation_does_not_have(db, scout, ziad, slot):
    for response in (place(scout, slot, ziad), scout.delete(slot_url(slot))):
        assert response.status_code == 422
        assert code(response) == "unknown_slot"
    assert rows(db) == []


@pytest.mark.parametrize("body", [{}, {"public_id": None}, {"public_id": "a", "slot": "ST"}])
def test_a_badly_written_body_is_a_422(db, scout, body):
    assert scout.put(slot_url("LB"), json=body).status_code == 422
    assert rows(db) == []


def test_the_numbers_count_the_pitch_only(db, scout):
    year = TODAY.year
    for slot, born, foot in [("LB", year - 20, "left"), ("ST", year - 23, "both")]:
        place(scout, slot, make_talent(db, born=f"{born}-01-01", strong_foot=foot))
    save(scout, make_talent(db, born=f"{year - 40}-01-01", strong_foot="left"))

    assert look(scout)["stats"] == {"filled": 2, "average_age": 21.5, "left_footed": 1}


def test_each_slot_has_its_percentage(db, scout):
    rated = {"pace": 90, "dribbling": 80, "passing": 70, "finishing": 60, "physical": 50}
    place(scout, "LB", make_talent(db, **rated))
    place(scout, "ST", make_talent(db, pace=90))
    place(scout, "GK", make_talent(db, **rated))

    fits = {s["slot"]: s["fit"] for s in look(scout)["slots"] if s["player"]}

    assert fits == {"LB": 70, "ST": None, "GK": None}


# --- Hidden players are kept, and reappear ----------------------------------


def test_the_switch_is_set_to_keep():
    """The owner's decision. Changing this line is all it takes to delete instead."""
    assert shadow_repository.HIDDEN_SAVES == "keep"


def test_a_player_who_unpublishes_vanishes_and_reappears(db, scout):
    ziad, public_id = signed_in_player(db)
    place(scout, "LB", public_id)
    before = look(scout)

    publish(ziad, "unpublish")

    hidden = look(scout)
    assert (hidden["shortlist"], hidden["stats"]["filled"]) == ([], 0)
    assert all(s["player"] is None for s in hidden["slots"])
    assert rows(db) == [(public_id, "LB")]

    publish(ziad)

    assert look(scout) == before


def test_a_player_who_is_disabled_vanishes_and_reappears(db, scout):
    _, public_id = signed_in_player(db)
    place(scout, "LB", public_id)

    cli.set_disabled(db, "ziad@example.com", True)

    assert pitch(scout) == ({}, [])
    assert rows(db) == [(public_id, "LB")]

    cli.set_disabled(db, "ziad@example.com", False)

    assert pitch(scout) == ({"LB": "Ziad H."}, [])


@pytest.mark.parametrize("hide", ["unpublish", "disable"])
def test_switched_to_delete_hiding_removes_every_save_of_the_player(
    db, scout, nour, monkeypatch, hide
):
    """What HIDDEN_SAVES = "delete" would do."""
    monkeypatch.setattr(shadow_repository, "HIDDEN_SAVES", "delete")
    ziad, public_id = signed_in_player(db)
    other = browser_for(db, "scout")
    place(scout, "LB", public_id)
    save(scout, nour)
    save(other, public_id)

    if hide == "unpublish":
        publish(ziad, "unpublish")
    else:
        cli.set_disabled(db, "ziad@example.com", True)

    assert rows(db) == [(nour, None)]

    if hide == "unpublish":
        publish(ziad)
    else:
        cli.set_disabled(db, "ziad@example.com", False)
    assert pitch(scout) == ({}, ["Nour A."])  # nothing comes back


def test_a_hidden_player_gives_up_the_slot_without_a_word(db, scout, ziad, nour):
    place(scout, "LB", ziad)
    db.execute("UPDATE talents.profiles SET status = 'draft', published_at = NULL "
               "WHERE public_id = %s", (ziad,))

    assert place(scout, "LB", nour).status_code == 204

    assert rows(db) == sorted([(ziad, None), (nour, "LB")])
    db.execute("UPDATE talents.profiles SET status = 'published', published_at = now() "
               "WHERE public_id = %s", (ziad,))
    assert pitch(scout) == ({"LB": "Nour A."}, ["Ziad H."])


# --- The most that can be saved ---------------------------------------------


def fill_squad(db, how_many, email="sami@example.com"):
    """Saves written straight to the table, so that no rate limit is used."""
    public_ids = [make_talent(db) for _ in range(how_many)]
    for public_id in public_ids:
        db.execute(
            "INSERT INTO talents.shadow_saves (user_id, profile_id) "
            "SELECT %s, profile_id FROM talents.profiles WHERE public_id = %s",
            (user_id(db, email), public_id))
    return public_ids


def test_the_51st_player_is_refused(db, scout, ziad, nour):
    fill_squad(db, 49)

    assert save(scout, ziad).status_code == 204
    for response in (save(scout, nour), place(scout, "LB", nour)):
        assert response.status_code == 409
        assert code(response) == "shadow_xi_full"
    assert len(rows(db)) == 50


def test_a_full_squad_can_still_be_arranged(db, scout):
    first = fill_squad(db, 50)[0]

    assert save(scout, first).status_code == 204
    assert place(scout, "LB", first).status_code == 204


def test_hidden_players_do_not_count(db, scout, nour):
    first = fill_squad(db, 50)[0]
    db.execute("UPDATE talents.profiles SET status = 'draft', published_at = NULL "
               "WHERE public_id = %s", (first,))

    assert save(scout, nour).status_code == 204
    assert len(look(scout)["shortlist"]) == 50


def test_a_full_squad_still_answers_404_for_a_hidden_player(db, scout):
    fill_squad(db, 50)

    response = save(scout, str(uuid4()))

    assert (response.status_code, response.json()) == (404, NOT_FOUND)


def test_two_changes_to_one_squad_wait_for_each_other(db, scout, ziad):
    """So two saves at the same moment cannot both take the last place."""
    answers = []
    thread = threading.Thread(target=lambda: answers.append(save(scout, ziad).status_code))

    with connect(TEST_DATABASE) as other, other.transaction():
        shadow_repository.lock_scout(other, user_id(db, "sami@example.com"))
        thread.start()
        thread.join(timeout=1)
        assert thread.is_alive() and answers == []
    thread.join(timeout=10)

    assert answers == [204]


# --- Limits -----------------------------------------------------------------


def use_up_the_hour(scout, saved=None):
    """30 new saves: the ones given, then tries at players who do not exist."""
    saved = saved or []
    for public_id in saved:
        assert save(scout, public_id).status_code == 204
    for _ in range(30 - len(saved)):
        assert save(scout, str(uuid4())).status_code == 404


def assert_limited(response, seconds):
    assert response.status_code == 429
    assert response.headers["retry-after"] == str(seconds)


def test_30_new_saves_an_hour_failed_tries_included(db, scout, ziad, nour, clock):
    use_up_the_hour(scout, [ziad])

    for response in (save(scout, nour), place(scout, "LB", nour),
                     save(scout, str(uuid4())), save(scout, "nonsense")):
        assert_limited(response, 3600)
    assert rows(db) == [(ziad, None)]

    clock.advance(hours=1)
    assert save(scout, nour).status_code == 204


def test_saving_or_moving_a_saved_player_is_not_a_new_save(db, scout, ziad, clock):
    save(scout, ziad)
    for _ in range(40):
        assert save(scout, ziad).status_code == 204
    for _ in range(29):  # 30 with the first one
        assert save(scout, str(uuid4())).status_code == 404

    assert_limited(save(scout, str(uuid4())), 3600)
    assert save(scout, ziad).status_code == 204
    assert place(scout, "LB", ziad).status_code == 204


def test_100_new_saves_a_day(db, scout, ziad, clock):
    for _ in range(3):
        use_up_the_hour(scout)
        clock.advance(hours=1)
    for _ in range(10):
        assert save(scout, str(uuid4())).status_code == 404

    # 15:00 in UTC: nine hours until the day ends.
    assert_limited(save(scout, ziad), 9 * 3600)
    clock.advance(hours=3)  # the day's count outlives the sweep of hourly ones
    assert_limited(save(scout, ziad), 6 * 3600)
    clock.advance(hours=6)
    assert save(scout, ziad).status_code == 204


def test_120_changes_an_hour(db, scout, ziad, clock):
    save(scout, ziad)
    for _ in range(119):
        assert scout.delete(slot_url("LB")).status_code == 204

    for method, path, body in ROUTES[1:]:
        assert_limited(call(scout, method, path, body, ziad), 3600)
    assert rows(db) == [(ziad, None)]
    assert scout.get(XI).status_code == 200  # reading has its own count

    clock.advance(hours=1)
    assert scout.delete(slot_url("LB")).status_code == 204


def test_120_reads_a_minute(db, scout, clock):
    for _ in range(120):
        assert scout.get(XI).status_code == 200

    assert_limited(scout.get(XI), 60)
    assert browser_for(db, "scout").get(XI).status_code == 200  # counted for each person

    clock.advance(minutes=1)
    assert scout.get(XI).status_code == 200


# --- The saved player is told nothing ---------------------------------------


def everything_they_can_see(browser, public_id):
    paths = ["/auth/me", "/talents/me", "/talents/me/signal", "/talents/me/quiz",
             "/talents/me/requests", f"/talents/{public_id}"]
    answers = {path: answer(browser.get(path)) for path in paths}
    assert [a[0] for a in answers.values()] == [200] * len(paths)
    return answers


def everything_else(db):
    """Every row outside the squads and the counters. A session's last use moves."""
    tables = ["accounts.admin_log", "accounts.email_tokens", "accounts.users",
              "talents.clip_links", "talents.contact_requests", "talents.profile_reports",
              "talents.profiles", "talents.quiz_answers", "talents.request_contacts",
              "talents.request_reports", "talents.signals"]
    return {table: sorted(r[0] for r in db.execute(f"SELECT t::text FROM {table} t"))
            for table in tables}


def test_saving_moving_and_removing_change_nothing_the_player_sees(
    db, scout, nour, mailbox
):
    ziad, public_id = signed_in_player(db)
    seen = everything_they_can_see(ziad, public_id)
    stored = everything_else(db)

    steps = [
        lambda: save(scout, public_id), lambda: place(scout, "LB", public_id),
        lambda: place(scout, "ST", public_id), lambda: place(scout, "ST", nour),
        lambda: scout.delete(slot_url("ST")), lambda: save(scout, public_id),
    ]
    for step in steps:
        assert step().status_code == 204
        assert everything_they_can_see(ziad, public_id) == seen
    assert rows(db) != []
    assert scout.delete(player_url(public_id)).status_code == 204

    assert everything_they_can_see(ziad, public_id) == seen
    assert everything_else(db) == stored
    assert mailbox.outbox == []
