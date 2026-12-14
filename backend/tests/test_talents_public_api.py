"""Other people's profiles: who sees the list and a profile, and above all what nobody sees.

Every person here is invented. "Today" is auth_helpers.TODAY, 15 June 2030.
"""

import json
from datetime import date, timedelta

import psycopg
import pytest
from auth_helpers import TODAY, new_browser
from talent_helpers import FULL, PROFILE_URL, browser_for, make_talent, sign_in

from app import database
from app.main import app
from app.services import auth as auth_service
from app.talents import access, age, public_repository

LIST = "/talents"
NOT_FOUND = b'{"detail":"Profile not found."}'
UNKNOWN_ID = "00000000-0000-4000-8000-000000000000"
CLIP = "https://youtu.be/abc123"

ITEM_KEYS = {
    "source", "public_id", "display_name", "position", "secondary_positions", "strong_foot",
    "age", "city", "country", "current_club", "open_to_trials", "has_clip",
}
DETAIL_KEYS = (ITEM_KEYS - {"open_to_trials", "has_clip"}) | {
    "height_cm", "pace", "dribbling", "passing", "finishing", "physical", "bio", "signal", "clips",
}

# The 18th birthday is today for the first, tomorrow for the second.
JUST_ADULT, STILL_MINOR = "2012-06-15", "2012-06-16"


def address(number):
    """Its own network address, so one browser's reads do not use up another's limit."""
    return (f"203.0.113.{number}", 50000)


@pytest.fixture
def scout(client, db):
    return browser_for(db, "scout")


def names(browser, **params):
    response = browser.get(LIST, params=params)
    assert response.status_code == 200, response.text
    return [item["display_name"] for item in response.json()["items"]]


def detail(client, public_id):
    return client.get(f"{LIST}/{public_id}")


def whole(response):
    """Everything a caller can see of an answer."""
    return response.status_code, response.content, sorted(response.headers.multi_items())


def assert_private_headers(response):
    assert response.headers.get_list("cache-control") == ["no-store"], response.status_code
    assert response.headers.get_list("x-robots-tag") == ["noindex"], response.status_code


# --- The two answers, and nothing more -------------------------------------


def test_a_list_item_is_exactly_this(scout, db):
    public_id = make_talent(
        db, "Ziad H.", born="2000-03-10", position="LW", secondary_positions=["RW"],
        strong_foot="left", city="Sfax", current_club="AS Sfax U21", open_to_trials=True,
        clips=[CLIP], pace=86, bio="Left winger.",
    )

    response = scout.get(LIST)

    assert response.status_code == 200
    assert response.json() == {"has_next": False, "items": [{
        "source": "Self-reported", "public_id": public_id, "display_name": "Ziad H.",
        "position": "LW", "secondary_positions": ["RW"], "strong_foot": "left", "age": 30,
        "city": "Sfax", "country": "TN", "current_club": "AS Sfax U21",
        "open_to_trials": True, "has_clip": True,
    }]}
    assert set(response.json()["items"][0]) == ITEM_KEYS


def test_a_detail_is_exactly_this(client, db):
    second = "https://vimeo.com/9"
    public_id = make_talent(
        db, "Ziad H.", born="2000-03-10", height_cm=178, pace=86, dribbling=88, passing=74,
        finishing=71, physical=63, bio="Line one.\nLine two.", play_areas=["city", "europe"],
        available_from="2030-09-01", open_to_trials=True, clips=[second, CLIP],
    )

    response = detail(client, public_id)

    assert response.status_code == 200
    assert set(response.json()) == DETAIL_KEYS
    assert response.json() == {
        "source": "Self-reported", "public_id": public_id, "display_name": "Ziad H.",
        "position": "CM", "secondary_positions": [], "strong_foot": "right", "age": 30,
        "city": "Tunis", "country": "TN", "current_club": None, "height_cm": 178, "pace": 86,
        "dribbling": 88, "passing": 74, "finishing": 71, "physical": 63,
        "bio": "Line one.\nLine two.",
        "signal": {"status": "trials", "play_areas": ["city", "europe"],
                   "available_from": "2030-09-01",
                   "open_to_trials": True},
        "clips": [{"url": second, "platform": "vimeo"}, {"url": CLIP, "platform": "youtube"}],
    }


def test_what_was_never_filled_in_is_empty_not_zero(client, db):
    body = detail(client, make_talent(db)).json()

    for field in ("current_club", "height_cm", "pace", "dribbling", "passing", "finishing",
                  "physical", "bio"):
        assert body[field] is None, field
    assert body["signal"] == {
        "status": None, "play_areas": [], "available_from": None, "open_to_trials": False,
    }
    assert body["clips"] == []

@pytest.mark.parametrize("signal, month, sent", [
    # "Not right now" sends neither places nor month.
    ("not", "2099-09-01", {"status": "not", "play_areas": [], "available_from": None,
                           "open_to_trials": False}),
    # A month that has passed is not sent; the places still are.
    ("abroad", "2020-01-01", {"status": "abroad", "play_areas": ["city"], "available_from": None,
                              "open_to_trials": True}),
    (None, "2099-09-01", {"status": None, "play_areas": ["city"], "available_from": "2099-09-01",
                          "open_to_trials": False}),
])
def test_others_get_only_what_the_profile_page_shows(client, db, signal, month, sent):
    public_id = make_talent(db, signal=signal, play_areas=["city"], available_from=month)

    for browser in (new_browser(), browser_for(db, "scout")):
        assert browser.get(f"/talents/{public_id}").json()["signal"] == sent



def test_an_upper_case_id_finds_the_same_profile(client, db):
    public_id = make_talent(db)

    assert detail(client, public_id.upper()).content == detail(client, public_id).content


def test_everyone_allowed_sees_the_same_profile(client, db):
    public_id = make_talent(db)
    expected = whole(detail(client, public_id))
    assert expected[0] == 200

    for role in ("player", "scout", "admin"):
        assert whole(detail(browser_for(db, role), public_id)) == expected, role


# --- Who may see what -------------------------------------------------------


@pytest.mark.parametrize("role, status, body", [
    (None, 401, {"detail": "Not signed in."}),
    ("player", 403, {"detail": "You do not have access to this."}),
])
def test_the_list_is_for_scouts_and_admins_only(client, db, role, status, body):
    make_talent(db, "Real R.")
    browser = client if role is None else browser_for(db, role)

    # The same refusal whatever is asked, so the filters cannot be used to probe.
    for query in ("", "?q=real", "?page=0", "?nonsense=1"):
        response = browser.get(LIST + query)
        assert (response.status_code, response.json()) == (status, body), query
        assert_private_headers(response)


@pytest.mark.parametrize("role", ["scout", "admin"])
def test_a_scout_or_admin_gets_the_list_with_both_kinds_of_profile(client, db, role):
    make_talent(db, "Link On", published="2030-01-02T00:00:00+00:00")
    make_talent(db, "Link Off", public_link=False)

    assert names(browser_for(db, role)) == ["Link On", "Link Off"]


def test_a_profile_has_its_public_link_on_unless_turned_off(client, db):
    public_id = make_talent(db)

    assert db.execute("SELECT public_link FROM talents.profiles").fetchone() == (True,)
    assert detail(client, public_id).status_code == 200
    with pytest.raises(psycopg.errors.NotNullViolation):
        db.execute("UPDATE talents.profiles SET public_link = NULL")


def test_turning_the_link_off_takes_effect_at_once(client, db, scout):
    public_id = make_talent(db)
    assert detail(client, public_id).status_code == 200

    db.execute("UPDATE talents.profiles SET public_link = false")

    assert whole(detail(client, public_id)) == whole(detail(client, UNKNOWN_ID))
    assert detail(scout, public_id).status_code == 200
    assert names(scout) == ["Ziad H."]


@pytest.mark.parametrize("change", [
    "UPDATE accounts.users SET disabled_at = now() WHERE role <> 'player'",
    "UPDATE accounts.users SET role = 'player'",
    "UPDATE accounts.sessions SET expires_at = now()",
])
@pytest.mark.parametrize("role", ["scout", "admin"])
def test_a_scout_who_loses_access_loses_it_at_once(client, db, role, change):
    public_id = make_talent(db, public_link=False)
    browser = browser_for(db, role)
    assert detail(browser, public_id).status_code == 200

    db.execute(change)

    assert whole(detail(browser, public_id)) == whole(detail(client, UNKNOWN_ID))
    assert browser.get(LIST).status_code in (401, 403)


def test_a_made_up_session_is_a_stranger(client, db):
    public_id = make_talent(db, public_link=False)
    client.cookies.set("mx_session", "made-up")

    assert detail(client, public_id).status_code == 404
    assert client.get(LIST).status_code == 401


def test_a_scout_who_has_not_confirmed_their_email_cannot_search(client, db):
    make_talent(db, "Real R.")
    unconfirmed = browser_for(db, "scout", verified=False)

    for query in ("", "?q=real", "?page=0", "?nonsense=1"):
        response = unconfirmed.get(LIST + query)
        assert (response.status_code, response.json()) == (
            403, {"detail": "You do not have access to this."}), query
        assert_private_headers(response)


def test_an_unconfirmed_scout_opens_only_what_a_stranger_can(client, db):
    linked = make_talent(db, "Link On")
    unlinked = make_talent(db, "Link Off", public_link=False)
    draft = make_talent(db, status="draft")
    unconfirmed = browser_for(db, "scout", verified=False, client=address(2))
    stranger = new_browser(client=address(1))

    for public_id in (linked, unlinked, draft, UNKNOWN_ID):
        assert whole(detail(unconfirmed, public_id)) == whole(detail(stranger, public_id))
    assert detail(unconfirmed, linked).status_code == 200
    assert detail(unconfirmed, unlinked).status_code == 404


def test_confirming_the_email_opens_both_at_once(client, db):
    public_id = make_talent(db, public_link=False)
    sign_in(client, "sami@example.com", role="scout")
    assert client.get(LIST).status_code == 403
    assert detail(client, public_id).status_code == 404

    db.execute("UPDATE accounts.users SET email_verified_at = now() "
               "WHERE email = 'sami@example.com'")
    # A confirmed email is not enough any more: MetrikXI must verify the scout too.
    assert client.get(LIST).status_code == 403
    assert detail(client, public_id).status_code == 404

    db.execute("UPDATE accounts.users SET scout_verified_at = now() "
               "WHERE email = 'sami@example.com'")

    assert names(client) == ["Ziad H."]
    assert detail(client, public_id).status_code == 200


def test_a_scout_who_is_not_verified_cannot_search(client, db):
    make_talent(db, "Real R.")
    waiting = browser_for(db, "scout", checked=False)  # email confirmed, not verified

    for query in ("", "?q=real", "?page=0", "?nonsense=1"):
        response = waiting.get(LIST + query)
        assert (response.status_code, response.json()) == (
            403, {"detail": "You do not have access to this."}), query
        assert_private_headers(response)


def test_an_unverified_scout_learns_nothing_about_which_profiles_exist(client, db):
    """Hidden, missing, unpublished, a draft, a disabled account: one and the same 404,
    exactly what a stranger gets. The page can therefore show its card for all of them."""
    linked = make_talent(db, "Link On")
    unlinked = make_talent(db, "Link Off", public_link=False)
    draft = make_talent(db, status="draft")
    gone = make_talent(db, "Gone G.", disabled=True)
    waiting = browser_for(db, "scout", checked=False, client=address(2))
    stranger = new_browser(client=address(1))

    for public_id in (unlinked, draft, gone, UNKNOWN_ID):
        got = detail(waiting, public_id)
        assert got.status_code == 404
        assert whole(got) == whole(detail(stranger, public_id)) == whole(detail(stranger, UNKNOWN_ID))
    # A profile whose link is on is open to everyone, as before.
    assert detail(waiting, linked).status_code == 200


def test_an_admin_needs_no_confirmed_email(client, db):
    public_id = make_talent(db, public_link=False)
    admin = browser_for(db, "admin", verified=False)

    assert names(admin) == ["Ziad H."]
    assert detail(admin, public_id).status_code == 200


@pytest.mark.parametrize("user, allowed", [
    (None, False),
    ({"role": "player", "email_verified": True, "scout_verified": True}, False),
    ({"role": "scout", "email_verified": False, "scout_verified": False}, False),
    ({"role": "scout", "email_verified": True, "scout_verified": False}, False),
    ({"role": "scout", "email_verified": False, "scout_verified": True}, False),
    ({"role": "scout", "email_verified": True, "scout_verified": True}, True),
    ({"role": "admin", "email_verified": False, "scout_verified": False}, True),
    ({"role": "admin", "email_verified": True, "scout_verified": False}, True),
])
def test_who_can_discover(user, allowed):
    assert access.can_discover(user) is allowed


def test_one_function_decides_who_may_discover(db, scout, monkeypatch):
    public_id = make_talent(db, public_link=False)
    assert detail(scout, public_id).status_code == 200

    # Whatever the rule is, it is decided here and nowhere else.
    monkeypatch.setattr(access, "can_discover", lambda user: False)

    assert detail(scout, public_id).status_code == 404
    assert scout.get(LIST).status_code == 403


# --- No private value, anywhere --------------------------------------------


def test_no_private_value_is_in_any_public_answer(client, db):
    # Large starting numbers, so that an ID in an answer could not go unnoticed.
    db.execute("ALTER TABLE accounts.users ALTER COLUMN user_id RESTART WITH 7391000001")
    db.execute("ALTER TABLE talents.profiles ALTER COLUMN profile_id RESTART WITH 8452000001")
    db.execute("ALTER TABLE talents.profile_reports "
               "ALTER COLUMN report_id RESTART WITH 9513000001")
    shown = make_talent(db, "Shown P.", born="1993-11-27", email="shown.secret@example.com",
                        open_to_trials=True, clips=[CLIP], bio="Midfielder.")
    unlinked = make_talent(db, "Unlinked U.", born="1991-08-19", public_link=False,
                           email="unlinked.secret@example.com")
    hidden = make_talent(db, "Hidden D.", born="1987-02-03", status="draft",
                         email="hidden.secret@example.com")
    scout = browser_for(db, "scout", "scout.secret@example.com", client=address(2))
    admin = browser_for(db, "admin", "admin.secret@example.com", client=address(3))
    player = browser_for(db, "player", "player.secret@example.com", client=address(4))
    user, profile = db.execute(
        "SELECT user_id, profile_id FROM talents.profiles WHERE public_id = %s", (shown,)
    ).fetchone()
    reporter = db.execute(
        "SELECT user_id FROM accounts.users WHERE email = 'player.secret@example.com'"
    ).fetchone()[0]
    db.execute("INSERT INTO talents.quiz_answers VALUES (%s, 'side_quiz', 'secret_answer')",
               (user,))
    # Every column of a report holds something the scan below would notice.
    db.execute(
        "INSERT INTO talents.profile_reports "
        "(profile_id, reporter_user_id, note, profile_copy, status, created_at, handled_at, "
        "handled_by) VALUES (%s, %s, 'Secret report note', '{\"bio\": \"Secret copy\"}', "
        "'action_taken', '2011-01-09', '2011-01-10', 'secret-owner')",
        (profile, reporter))
    db.execute("INSERT INTO talents.shadow_saves (user_id, profile_id, slot) VALUES (%s, %s, 'LB')",
               (user, profile))

    urls = (
        LIST, f"{LIST}?q=shown", f"{LIST}?age_min=36&age_max=36", f"{LIST}?has_clip=true",
        f"{LIST}/{shown}", f"{LIST}/{unlinked}", f"{LIST}/{hidden}", f"{LIST}/nonsense",
        f"{LIST}?age_min=1993-11-27", f"{LIST}?page=1993-11-27", f"{LIST}?page=0",
    )
    seen = {who: [browser.get(url) for url in urls] for who, browser in (
        ("stranger", client), ("player", player), ("scout", scout), ("admin", admin))}

    expected = {
        "stranger": [401] * 4 + [200, 404, 404, 404] + [401] * 3,
        "player": [403] * 4 + [200, 404, 404, 404] + [403] * 3,
        "scout": [200] * 6 + [404, 404] + [422] * 3,
        "admin": [200] * 6 + [404, 404] + [422] * 3,
    }
    assert {who: [a.status_code for a in answers] for who, answers in seen.items()} == expected
    assert "Shown P." in seen["scout"][0].text and "Unlinked U." in seen["scout"][5].text
    for who in ("stranger", "player"):
        assert not any("Unlinked" in a.text for a in seen[who]), who

    answers = [a for group in seen.values() for a in group]
    text = " ".join(a.text + json.dumps(dict(a.headers)) for a in answers).lower()
    ids = [str(value) for query in (
        "SELECT user_id FROM accounts.users", "SELECT profile_id FROM talents.profiles",
        "SELECT report_id FROM talents.profile_reports",
    ) for (value,) in db.execute(query)]
    assert len(ids) == 10 and all(len(value) == 10 for value in ids)
    for private in ids + [
        "secret", "@example.com", "1993-11-27", "19931127", "27/11/1993", "1991-08-19",
        "1987-02-03", "private account name", "ana invented", "hidden d.", "date_of_birth",
        "user_id", "profile_id", "password", "quiz", "reports", "report_id", "reporter",
        "profile_copy", "handled", "action_taken", "2011-01-09", "saved", "created_at",
        "updated_at", "published_at", "public_link", "email",
    ]:
        assert private not in text, private


# --- The privacy matrix: one 404 for everything that is not public ----------


def test_everything_not_public_gives_the_very_same_404(client, db):
    owner = sign_in(client)
    own_draft = owner.patch(PROFILE_URL, json=FULL).json()["profile"]["public_id"]
    hidden = {"unknown": UNKNOWN_ID, "own draft": own_draft}
    # The public link, on or off, never opens any of these, for anyone.
    for link in (True, False):
        state = "link on" if link else "link off"
        for case, options in (
            ("draft", {"status": "draft"}), ("minor", {"born": STILL_MINOR}),
            ("child", {"born": "2020-01-01"}), ("born after today", {"born": "2031-01-01"}),
            ("disabled account", {"disabled": True}),
        ):
            hidden[f"{case}, {state}"] = make_talent(db, public_link=link, **options)
        unpublished = make_talent(db, public_link=link)
        db.execute("UPDATE talents.profiles SET status = 'draft', published_at = NULL "
                   "WHERE public_id = %s", (unpublished,))
        hidden[f"unpublished, {state}"] = unpublished
    real = make_talent(db, "Real R.")
    hidden.update({
        "not an id": "nonsense", "a number": "1", "too short": real[:-1],
        "too long": real + "0", "no dashes": real.replace("-", ""), "braces": "{" + real + "}",
        "urn": "urn:uuid:" + real, "space": real + "%20", "newline": real + "%0A",
        "zero byte": "%00", "very long": "a" * 3000, "sql": "' OR 1=1 --",
        "not hex": "g" * 8 + real[8:],
    })
    callers = {
        "stranger": new_browser(client=address(1)),
        "owner": owner,
        "another player": browser_for(db, "player", client=address(2)),
        "scout": browser_for(db, "scout", client=address(3)),
        "admin": browser_for(db, "admin", client=address(4)),
    }
    first = detail(callers["stranger"], UNKNOWN_ID)
    expected = whole(first)

    assert expected[:2] == (404, NOT_FOUND)
    assert_private_headers(first)
    for case, public_id in hidden.items():
        for who, browser in callers.items():
            assert whole(detail(browser, public_id)) == expected, (case, who)
    for who, browser in callers.items():
        assert detail(browser, real).status_code == 200, who
    assert names(callers["scout"]) == ["Real R."]
    assert names(callers["admin"]) == ["Real R."]
    # The owner still reads the draft where it belongs.
    assert owner.get("/talents/me").json()["profile"]["public_id"] == own_draft


def test_with_the_link_off_only_scouts_and_admins_open_a_profile(client, db):
    owner = sign_in(client)
    public_id = owner.patch(PROFILE_URL, json=FULL).json()["profile"]["public_id"]
    db.execute("UPDATE talents.profiles SET status = 'published', published_at = now(), "
               "public_link = false")
    expected = whole(detail(new_browser(), UNKNOWN_ID))

    # Not even the owner: they have /talents/me.
    for who, browser in (("stranger", new_browser()), ("owner", owner),
                         ("another player", browser_for(db, "player"))):
        assert whole(detail(browser, public_id)) == expected, who
    for role in ("scout", "admin"):
        response = detail(browser_for(db, role), public_id)
        assert response.status_code == 200, role
        assert set(response.json()) == DETAIL_KEYS, role
    assert owner.get("/talents/me").json()["profile"]["public_id"] == public_id


def test_publish_then_unpublish_takes_effect_at_once(client, db, scout):
    owner = sign_in(client)
    public_id = owner.patch(PROFILE_URL, json=FULL).json()["profile"]["public_id"]
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    stranger = new_browser()
    assert detail(stranger, public_id).status_code == 404

    assert owner.post("/talents/me/publish", json={}).status_code == 200
    assert detail(stranger, public_id).status_code == 200
    assert names(scout) == ["Ziad H."]

    assert owner.post("/talents/me/unpublish", json={}).status_code == 200
    assert whole(detail(stranger, public_id)) == whole(detail(stranger, UNKNOWN_ID))
    assert whole(detail(scout, public_id)) == whole(detail(stranger, UNKNOWN_ID))
    assert names(scout) == []


@pytest.mark.parametrize("change", [
    f"UPDATE accounts.users SET date_of_birth = DATE '{STILL_MINOR}' WHERE role = 'player'",
    "UPDATE accounts.users SET disabled_at = now() WHERE role = 'player'",
])
def test_a_change_to_the_account_hides_the_profile_at_once(client, db, scout, change):
    public_id = make_talent(db, clips=[CLIP], open_to_trials=True)
    assert detail(client, public_id).status_code == 200
    assert names(scout) == ["Ziad H."]

    db.execute(change)

    for browser in (client, scout):
        assert whole(detail(browser, public_id)) == whole(detail(client, UNKNOWN_ID))
    for params in ({}, {"q": "ziad"}, {"has_clip": True}, {"open_to_trials": True},
                   {"position": "CM"}, {"country": "TN", "area": "region"}, {"age_max": 60}):
        assert names(scout, **params) == [], params


def test_a_deleted_account_takes_its_profile_with_it(client, db, scout):
    public_id = make_talent(db)

    db.execute("DELETE FROM accounts.users WHERE role = 'player'")

    assert detail(client, public_id).status_code == 404
    assert names(scout) == []


def test_the_eighteenth_birthday_is_the_first_public_day(client, db, scout, monkeypatch):
    public_id = make_talent(db, born=JUST_ADULT)
    assert detail(client, public_id).json()["age"] == 18

    monkeypatch.setattr(auth_service, "today", lambda: TODAY - timedelta(days=1))

    assert detail(client, public_id).status_code == 404
    assert names(scout) == []


def test_the_birth_date_cut_off_agrees_with_the_age_rule_on_every_day():
    # Across leap days, in the years looked at and in the years of birth.
    day = date(2027, 12, 25)
    while day <= date(2029, 3, 5):
        for years in (18, 19, 20, 21, 60, 61):
            cut = age.latest_birth_date(years, day)
            assert age.age_on(cut, day) == years, (day, years)
            assert age.age_on(cut + timedelta(days=1), day) == years - 1, (day, years)
        day += timedelta(days=1)


def test_someone_born_on_29_february_turns_18_on_1_march(client, db, scout, monkeypatch):
    public_id = make_talent(db, born="2012-02-29")

    monkeypatch.setattr(auth_service, "today", lambda: date(2030, 2, 28))
    assert detail(client, public_id).status_code == 404
    assert names(scout) == []

    monkeypatch.setattr(auth_service, "today", lambda: date(2030, 3, 1))
    assert detail(client, public_id).json()["age"] == 18
    assert names(scout, age_min=18, age_max=18) == ["Ziad H."]


# --- Filters ----------------------------------------------------------------


AMINE, ELODIE, KARIM, SAMI, OLD = (
    "Amine Gharbi", "Élodie Martin", "Karim Gharbi", "Sami Ben Ali", "Old Keeper")
EVERYONE = [AMINE, ELODIE, KARIM, SAMI, OLD]


@pytest.fixture
def squad(db, scout):
    """Five public people, newest first in the order they are written here."""
    make_talent(db, AMINE, born="2012-06-15", position="GK", strong_foot="right",
                city="Gabès", country="TN", published="2030-05-05T00:00:00+00:00",
                open_to_trials=True)  # 18
    make_talent(db, ELODIE, born="2005-06-16", position="CB", strong_foot="left",
                city="Saint-Étienne", country="FR", published="2030-05-04T00:00:00+00:00",
                clips=[CLIP])  # 24, 25 tomorrow
    make_talent(db, KARIM, born="2005-06-15", position="CM", strong_foot="both",
                city="Cairo", country="EG", published="2030-05-03T00:00:00+00:00",
                open_to_trials=False, clips=[CLIP])  # 25
    make_talent(db, SAMI, born="1990-01-01", position="ST", strong_foot="right",
                city="Sfax", country="TN", published="2030-05-02T00:00:00+00:00",
                open_to_trials=True, clips=[CLIP], secondary_positions=["CM"])  # 40
    make_talent(db, OLD, born="1969-06-15", position="GK", strong_foot="left",
                city="Doha", country="QA", published="2030-05-01T00:00:00+00:00")  # 61
    return scout


@pytest.mark.parametrize("params, expected", [
    ({}, EVERYONE),
    # Position: a group, or one code. The main position only.
    ({"position": "Goalkeeper"}, [AMINE, OLD]),
    ({"position": "GK"}, [AMINE, OLD]),
    ({"position": "Defender"}, [ELODIE]),
    ({"position": "Midfield"}, [KARIM]),
    ({"position": "Attack"}, [SAMI]),
    ({"position": "CM"}, [KARIM]),
    ({"position": "LW"}, []),
    # Foot, exactly as chosen.
    ({"foot": "left"}, [ELODIE, OLD]),
    ({"foot": "right"}, [AMINE, SAMI]),
    ({"foot": "both"}, [KARIM]),
    # Age in whole years, both ends included.
    ({"age_min": 18}, EVERYONE),
    ({"age_max": 18}, [AMINE]),
    ({"age_max": 24}, [AMINE, ELODIE]),
    ({"age_min": 25}, [KARIM, SAMI, OLD]),
    ({"age_min": 24, "age_max": 25}, [ELODIE, KARIM]),
    ({"age_min": 40, "age_max": 40}, [SAMI]),
    ({"age_max": 60}, [AMINE, ELODIE, KARIM, SAMI]),
    ({"age_min": 60}, [OLD]),
    # Place.
    ({"country": "TN"}, [AMINE, SAMI]),
    ({"country": "TN", "area": "country"}, [AMINE, SAMI]),
    ({"country": "TN", "area": "region"}, [AMINE, KARIM, SAMI]),
    ({"country": "MA", "area": "region"}, [AMINE, KARIM, SAMI]),
    ({"country": "MA"}, []),
    ({"country": "FR", "area": "region"}, [ELODIE]),
    ({"country": "SA", "area": "region"}, [OLD]),
    ({"city": "Gabes"}, [AMINE]),
    ({"city": "Gabès"}, [AMINE]),
    ({"city": "GABÈS"}, [AMINE]),
    ({"city": "Gabès"}, [AMINE]),  # the accent typed as a separate character
    ({"city": "  saint-etienne "}, [ELODIE]),
    ({"city": "Gab"}, []),  # the whole city, not part of it
    ({"city": "Gab%"}, []),
    ({"city": "_abes"}, []),
    ({"city": ""}, EVERYONE),
    # Signal and clips.
    ({"open_to_trials": "true"}, [AMINE, SAMI]),
    ({"open_to_trials": "false"}, [ELODIE, KARIM, OLD]),
    ({"has_clip": "true"}, [ELODIE, KARIM, SAMI]),
    ({"has_clip": "false"}, [AMINE, OLD]),
    # Name.
    ({"q": "gharbi"}, [AMINE, KARIM]),
    ({"q": "GHARBI amine"}, [AMINE]),
    ({"q": "elodie"}, [ELODIE]),
    ({"q": "Élodie"}, [ELODIE]),
    ({"q": "Élodie"}, [ELODIE]),
    ({"q": "ben ali"}, [SAMI]),
    ({"q": "ar"}, [AMINE, ELODIE, KARIM]),
    ({"q": "nobody"}, []),
    ({"q": ""}, EVERYONE),
    ({"q": "   "}, EVERYONE),
    # All together.
    ({"position": "Attack", "foot": "right", "age_min": 30, "age_max": 50, "country": "TN",
      "area": "region", "city": "sfax", "open_to_trials": "true", "has_clip": "true",
      "q": "sami"}, [SAMI]),
    ({"position": "Goalkeeper", "country": "TN", "open_to_trials": "true"}, [AMINE]),
    ({"q": "gharbi", "has_clip": "true"}, [KARIM]),
    ({"country": "TN", "area": "region", "age_max": 25, "has_clip": "true"}, [KARIM]),
    ({"position": "Goalkeeper", "has_clip": "true"}, []),
])
def test_filters(squad, params, expected):
    assert names(squad, **params) == expected


@pytest.mark.parametrize("q", ["%", "_", "\\", "%%", "a%i", "Am_ne", "\\%", "％", "＿", "＼"])
def test_wildcards_in_a_search_are_ordinary_characters(squad, q):
    assert names(squad, q=q) == []


def test_a_name_with_these_signs_is_found_by_them(scout, db):
    make_talent(db, "100% Left_Foot \\ Ali", published="2030-02-02T00:00:00+00:00")
    make_talent(db, "100 Leftxfoot Ali")

    for q in ("%", "100%", "t_f", "\\", "％"):
        assert names(scout, q=q) == ["100% Left_Foot \\ Ali"], q


@pytest.mark.parametrize("name, q", [
    ("محمد علي", "محمد"), ("Дмитрий", "дмитр"), ("Łukasz Ørsted", "lukasz orsted"),
    ("Zoë 🦁", "🦁"), ("İlkay Gündoğan", "gundogan"),
])
def test_a_search_in_any_script(scout, db, name, q):
    make_talent(db, name)

    assert names(scout, q=q) == [name]


@pytest.mark.parametrize("query", [
    "age_min=17", "age_max=17", "age_min=61", "age_max=61", "age_min=0", "age_max=-1",
    "age_min=18.0", "age_min=18.5", "age_min=+18", "age_min=%2018", "age_min=1_8",
    "age_min=018", "age_min=", "age_max=abc", "age_min=30&age_max=29",
    "position=Striker", "position=gk", "position=", "foot=Left", "foot=",
    "country=tn", "country=ZZ", "country=", "area=region", "area=country",
    "country=TN&area=world", "city=" + "a" * 81, "city=%00", "q=" + "a" * 61, "q=%00",
    "q=ab%00", "open_to_trials=maybe", "has_clip=", "page=0", "page=101", "page=-1",
    "page=x", "page_size=0", "page_size=51", "page_size=1000", "name=ziad",
    "date_of_birth=2000-01-01", "born_after=2000-01-01", "sort=age", "total=true",
])
def test_a_wrong_filter_is_a_422(scout, query):
    response = scout.get(f"{LIST}?{query}")

    assert response.status_code == 422, query
    assert all(set(item) == {"loc", "msg", "type", "code"} for item in response.json()["detail"])
    assert_private_headers(response)


def test_a_search_of_sixty_characters_is_allowed(scout):
    assert scout.get(LIST, params={"q": "a" * 60}).status_code == 200


def test_a_name_search_can_use_the_trigram_index(client, db):
    make_talent(db)
    # With the other ways in taken away, the plan shows whether the search
    # condition can use the index at all.
    for index in ("profiles_published_idx", "profiles_group_idx", "profiles_place_idx"):
        db.execute(f"DROP INDEX talents.{index}")
    db.execute("SET enable_seqscan = off")
    query, params = public_repository.list_query(
        born_by=age.latest_birth_date(18, TODAY), words=["ziad"], limit=25, offset=0)

    explain = "EXPLAIN " + query.as_string(db)
    plan = "\n".join(row[0] for row in db.execute(explain, params))

    assert "profiles_search_name_idx" in plan


# --- Order and pages --------------------------------------------------------


def numbered(db, how_many, published=None):
    """P01 is made first. With no time given, a later number is published later."""
    for number in range(1, how_many + 1):
        make_talent(db, f"P{number:02}",
                    published=published or f"2030-01-01T00:{number:02}:00+00:00")


def page(scout, **params):
    body = scout.get(LIST, params=params).json()
    assert set(body) == {"items", "has_next"}  # no total, no page count
    return [item["display_name"] for item in body["items"]], body["has_next"]


def test_newest_published_first(scout, db):
    numbered(db, 3)

    assert names(scout) == ["P03", "P02", "P01"]

    db.execute("UPDATE talents.profiles SET published_at = '2030-03-01' "
               "WHERE display_name = 'P01'")
    assert names(scout) == ["P01", "P03", "P02"]


def test_a_tie_is_broken_by_profile_id_and_stays_so(scout, db):
    numbered(db, 7, published="2030-01-01T00:00:00+00:00")
    # Rewriting rows moves them inside the table; the order asked for must not follow.
    db.execute("UPDATE talents.profiles SET bio = 'x' WHERE display_name IN ('P02', 'P05')")
    expected = [f"P{number:02}" for number in range(1, 8)]

    assert names(scout) == expected
    assert names(scout) == expected
    walked = [name for number in (1, 2, 3, 4)
              for name in names(scout, page=number, page_size=2)]
    assert walked == expected


def test_pages_and_has_next(scout, db):
    numbered(db, 5)

    assert page(scout, page_size=2) == (["P05", "P04"], True)
    assert page(scout, page_size=2, page=2) == (["P03", "P02"], True)
    assert page(scout, page_size=2, page=3) == (["P01"], False)
    assert page(scout, page_size=2, page=4) == ([], False)
    assert page(scout, page_size=5) == (["P05", "P04", "P03", "P02", "P01"], False)
    assert page(scout, page_size=4) == (["P05", "P04", "P03", "P02"], True)


def test_the_page_is_24_by_default_and_50_at_most(scout, db):
    numbered(db, 51)

    shown, more = page(scout)
    assert (len(shown), more) == (24, True)
    shown, more = page(scout, page_size=50)
    assert (len(shown), more) == (50, True)
    assert page(scout, page_size=50, page=2) == (["P01"], False)


def test_the_last_allowed_page_promises_no_next_one(scout, db):
    numbered(db, 59)
    numbered(db, 59)  # 118 profiles

    shown, more = page(scout, page_size=1, page=99)
    assert (len(shown), more) == (1, True)
    shown, more = page(scout, page_size=1, page=100)
    assert (len(shown), more) == (1, False)
    assert scout.get(LIST, params={"page_size": 1, "page": 101}).status_code == 422


# --- Rate limits and headers ------------------------------------------------


def test_120_public_reads_a_minute_across_list_and_detail(db, scout, clock):
    public_id = make_talent(db)
    for number in range(120):
        url = LIST if number % 2 else f"{LIST}/{public_id}"
        assert scout.get(url).status_code == 200, number

    for url in (LIST, f"{LIST}/{public_id}", f"{LIST}/nonsense", f"{LIST}?q=a"):
        response = scout.get(url)
        assert response.status_code == 429, url
        assert response.json() == {"detail": "Too many attempts. Try again later."}
        assert response.headers["retry-after"] == "60"
        assert_private_headers(response)

    # Another address is not affected, and the next minute starts again.
    assert browser_for(db, client=address(9)).get(LIST).status_code == 200
    clock.advance(minutes=1)
    assert scout.get(LIST).status_code == 200


def test_60_searches_a_minute_and_other_reads_go_on(db, scout, clock):
    public_id = make_talent(db)
    for number in range(60):
        assert scout.get(LIST, params={"q": "zi"}).status_code == 200, number

    for query in ("q=zi", "q=", "q=zi&page=2"):
        response = scout.get(f"{LIST}?{query}")
        assert response.status_code == 429, query
        assert_private_headers(response)

    # 60 of the 120 are used. The refused searches used none of the rest.
    for number in range(60):
        assert scout.get(f"{LIST}/{public_id}").status_code == 200, number
    assert scout.get(LIST).status_code == 429

    clock.advance(minutes=1)
    assert scout.get(LIST, params={"q": "zi"}).status_code == 200


def test_refused_requests_are_counted_too(client, db, scout, clock):
    player = browser_for(db, "player")
    for number in range(30):
        assert scout.get(f"{LIST}?age_min=1").status_code == 422
        assert client.get(f"{LIST}/nonsense").status_code == 404
        assert client.get(LIST).status_code == 401
        assert player.get(LIST).status_code == 403

    # One address, 120 refusals: a scout there is now limited too.
    assert scout.get(LIST).status_code == 429


def test_a_forwarded_address_from_a_stranger_does_not_reset_the_count(client, clock):
    for number in range(120):
        client.get(LIST, headers={"X-Forwarded-For": f"198.51.100.{number % 250}"})

    assert client.get(LIST, headers={"X-Forwarded-For": "192.0.2.1"}).status_code == 429


def test_only_a_hash_of_the_address_is_stored(client, db):
    browser = browser_for(db, client=address(77))
    assert browser.get(LIST, params={"q": "a"}).status_code == 200

    rows = db.execute("SELECT * FROM accounts.auth_attempts").fetchall()

    assert sorted(row[0] for row in rows) == ["talent_public_read_ip", "talent_search_ip"]
    assert "203.0.113.77" not in str(rows)


def test_the_two_headers_on_every_kind_of_answer(client, db, scout):
    public_id = make_talent(db)
    answers = [
        scout.get(LIST), detail(client, public_id), detail(client, UNKNOWN_ID),
        scout.get(f"{LIST}?page=0"), client.get("/talents/me"),
        client.get(f"{LIST}/", follow_redirects=False), client.get(f"{LIST}/a/b"),
        client.post(LIST, json={}), client.delete(f"{LIST}/{public_id}"),
        client.post("/talents/me/publish", json={}, headers={"Origin": "http://evil.test"}),
        client.get(LIST), browser_for(db, "player").get(LIST),
    ]

    assert [a.status_code for a in answers] == [
        200, 200, 404, 422, 401, 307, 404, 405, 405, 403, 401, 403]
    for answer in answers:
        assert_private_headers(answer)


def test_the_two_headers_when_the_database_is_down(scout):
    def broken():
        raise psycopg.OperationalError("down")
        yield

    app.dependency_overrides[database.get_connection] = broken

    for url in (LIST, f"{LIST}/{UNKNOWN_ID}"):
        response = scout.get(url)
        assert response.status_code == 503
        assert_private_headers(response)


def test_other_routes_do_not_get_these_headers(client):
    response = client.get("/health")

    assert "x-robots-tag" not in response.headers
    assert "cache-control" not in response.headers


def test_the_profiles_are_read_on_the_read_only_connection(db, scout):
    used = []

    def read_connection():
        used.append(True)
        with database.connect("metrikxi_test",
                              options="-c default_transaction_read_only=on") as connection:
            yield connection

    app.dependency_overrides[database.get_connection] = read_connection
    public_id = make_talent(db)

    assert scout.get(LIST).status_code == 200
    assert detail(scout, public_id).status_code == 200
    assert len(used) == 2


# --- Routes -----------------------------------------------------------------


def test_the_talent_routes_are_exactly_these():
    # The order matters: the fixed "/talents/me..." paths come before the public ones.
    found = [(path, sorted(methods)) for path, methods in app.openapi()["paths"].items()
             if path.startswith("/talents")]

    assert found == [
        ("/talents/me", ["get"]),
        ("/talents/me/profile", ["patch"]),
        ("/talents/me/publish", ["post"]),
        ("/talents/me/unpublish", ["post"]),
        ("/talents/me/signal", ["get", "put"]),
        ("/talents/me/quiz", ["get", "put"]),  # private to the player
        ("/talents/me/clips", ["put"]),
        ("/talents", ["get"]),
        ("/talents/{public_id}", ["get"]),
        ("/talents/{public_id}/reports", ["post"]),  # writes only: nothing reads one
        ("/talents/{public_id}/requests", ["post"]),  # verified scouts only
        ("/talents/me/requests", ["get"]),  # the player's own inbox
        ("/talents/me/requests/{request_id}/accept", ["post"]),
        ("/talents/me/requests/{request_id}/decline", ["post"]),
        ("/talents/me/requests/{request_id}/contact", ["delete", "put"]),
        ("/talents/me/requests/{request_id}/report", ["post"]),  # writes only
        ("/talents/{public_id}/twins", ["get"]),
    ]


def test_me_is_never_read_as_a_profile_id(client):
    assert client.get("/talents/me").status_code == 401
