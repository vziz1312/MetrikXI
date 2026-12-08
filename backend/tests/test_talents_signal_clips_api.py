"""The signal and the clip links: /talents/me/signal and PUT /talents/me/clips.

Every person is invented. Local database only, metrikxi_test.
"""

import json
import threading

import pytest
from auth_helpers import ORIGIN, new_browser
from talent_helpers import (
    CLIP_KEYS, FULL, ME_URL, PROFILE_URL, SIGNAL_KEYS, another_browser, profile_rows, set_role,
    sign_in,
)

from app.talents import limits

SIGNAL = "/talents/me/signal"
CLIPS = "/talents/me/clips"
NO_STORE = "no-store"
SECRET = "SECRET-WORD"
DEFAULT = {"status": None, "play_areas": [], "available_from": None, "open_to_trials": False}
NOTHING = {"status": None, "play_areas": [], "available_from": None}
GOOD = {"status": "trials", "play_areas": ["city", "gulf"], "available_from": "2031-01"}
YT1, YT2 = "https://youtu.be/aaa", "https://www.youtube.com/watch?v=bbb"
VIM, IG = "https://vimeo.com/123", "https://www.instagram.com/p/abc/"
USER_ROUTES = [("get", SIGNAL), ("put", SIGNAL), ("put", CLIPS)]


def put_signal(client, **changes):
    return client.put(SIGNAL, json={**GOOD, **changes})


def put_clips(client, urls):
    return client.put(CLIPS, json={"urls": urls})


def me(client):
    return client.get(ME_URL).json()["profile"]


def call(client, method, url):
    body = {"urls": []} if url == CLIPS else GOOD
    return client.get(url) if method == "get" else getattr(client, method)(url, json=body)


def codes(response, status=422):
    assert response.status_code == status, response.text
    return [(tuple(i["loc"]), i["code"]) for i in response.json()["detail"]]


def stored_signal(db):
    return db.execute("SELECT play_areas, available_from, open_to_trials FROM talents.signals").fetchall()


def stored_clips(db):
    return db.execute("SELECT slot, url FROM talents.clip_links ORDER BY slot").fetchall()


@pytest.fixture
def ana(client, db, clock):
    """A signed-in player who has started a profile."""
    sign_in(client)
    assert client.patch(PROFILE_URL, json={"city": "Sfax"}).status_code == 200
    return client


# --- Who may use it ---------------------------------------------------------


@pytest.mark.parametrize("method, url", USER_ROUTES)
def test_signed_out_gets_401(client, db, method, url):
    assert call(client, method, url).status_code == 401


@pytest.mark.parametrize("method, url", USER_ROUTES)
@pytest.mark.parametrize("role", ["scout", "admin"])
def test_scouts_and_admins_get_403(client, db, method, url, role):
    sign_in(client)
    client.patch(PROFILE_URL, json={})
    set_role(db, "ana@example.com", role)

    response = call(client, method, url)

    assert (response.status_code, response.json()) == (403, {"detail": "You do not have access to this."})


@pytest.mark.parametrize("url", [SIGNAL, CLIPS])
def test_a_call_from_another_site_is_refused(ana, db, url):
    body = GOOD if url == SIGNAL else {"urls": [YT1]}

    response = ana.put(url, json=body, headers={"Origin": "http://evil.example"})

    assert response.status_code == 403
    assert stored_signal(db) == [] and stored_clips(db) == []


@pytest.mark.parametrize("url", [SIGNAL, CLIPS])
def test_only_json_413_and_411_apply(ana, url):
    assert ana.put(url, content="{}", headers={"Content-Type": "text/plain"}).status_code == 415
    assert ana.put(url, json={"urls": ["a" * 20_000], **GOOD}).status_code == 413

    def chunks():
        yield b"{}"

    assert ana.put(url, content=chunks(), headers={"Content-Type": "application/json",
                                                   "Origin": ORIGIN}).status_code == 411


@pytest.mark.parametrize("method, url", [("put", SIGNAL), ("put", CLIPS), ("get", SIGNAL)])
def test_a_disabled_account_gets_401(ana, db, method, url):
    db.execute("UPDATE accounts.users SET disabled_at = now()")

    assert call(ana, method, url).status_code == 401


# --- No profile yet ---------------------------------------------------------


@pytest.mark.parametrize("method, url", USER_ROUTES)
def test_without_a_profile_it_is_409_and_nothing_is_made(client, db, method, url):
    sign_in(client)

    response = call(client, method, url)

    assert response.status_code == 409
    assert response.json()["detail"] == [{
        "loc": ["profile"], "type": "conflict", "code": "profile_required",
        "msg": "Start your profile first."}]
    assert profile_rows(db) == 0
    assert stored_signal(db) == [] and stored_clips(db) == []
    assert response.headers["cache-control"] == NO_STORE


def test_a_bad_body_is_still_a_422_before_the_409(client, db):
    sign_in(client)

    assert put_signal(client, available_from="2000-01").status_code == 422
    assert put_clips(client, ["nope"]).status_code == 422
    assert profile_rows(db) == 0


# --- The signal: reading and defaults ----------------------------------------


def test_the_default_signal_before_any_is_saved(ana, db):
    response = ana.get(SIGNAL)

    assert (response.status_code, response.json()) == (200, DEFAULT)
    assert stored_signal(db) == []  # reading makes no row
    assert me(ana)["signal"] == DEFAULT


def test_the_answer_has_only_the_signal_keys(ana):
    assert set(put_signal(ana).json()) == SIGNAL_KEYS
    assert set(ana.get(SIGNAL).json()) == SIGNAL_KEYS


# --- The signal: replacing ---------------------------------------------------


def test_a_signal_is_saved_and_returned(ana, db):
    response = put_signal(ana)

    assert (response.status_code, response.json()) == (
        200, {"status": "trials", "play_areas": ["city", "gulf"], "available_from": "2031-01-01",
              "open_to_trials": True})
    assert stored_signal(db)[0][0] == ["city", "gulf"]
    assert str(stored_signal(db)[0][1]) == "2031-01-01"


def test_get_returns_what_put_saved_and_so_does_me(ana):
    saved = put_signal(ana).json()

    assert ana.get(SIGNAL).json() == saved
    assert me(ana)["signal"] == saved


def test_the_date_that_comes_back_can_be_sent_back(ana):
    saved = put_signal(ana).json()

    body = {name: saved[name] for name in GOOD}
    assert ana.put(SIGNAL, json=body).json() == saved


def test_put_replaces_the_whole_signal(ana):
    put_signal(ana)

    response = ana.put(SIGNAL, json=NOTHING)

    assert response.json() == DEFAULT
    assert me(ana)["signal"] == DEFAULT


def test_everything_must_be_sent(ana):
    for left_out in GOOD:
        body = {k: v for k, v in GOOD.items() if k != left_out}
        response = ana.put(SIGNAL, json=body)
        assert codes(response) == [(("body", left_out), "required")]


def test_a_second_put_updates_the_same_row(ana, db):
    put_signal(ana)
    put_signal(ana, play_areas=["europe"], status="not")

    assert len(stored_signal(db)) == 1
    assert me(ana)["signal"]["play_areas"] == ["europe"]


def test_areas_are_deduped_and_stored_in_the_fixed_order(ana):
    response = put_signal(ana, play_areas=["gulf", "city", "gulf", "europe", "city", "country"])

    assert response.json()["play_areas"] == ["city", "country", "europe", "gulf"]


def test_all_five_areas_are_fine(ana):
    assert put_signal(ana, play_areas=["gulf", "europe", "region", "country", "city"]).json()[
        "play_areas"] == ["city", "country", "region", "europe", "gulf"]


@pytest.mark.parametrize("areas, code", [
    (["africa"], "unknown_area"), (["City"], "unknown_area"), ([""], "unknown_area"),
    (["city", "mars"], "unknown_area"), ([" city"], "unknown_area"),
])
def test_an_unknown_area_is_a_422_that_does_not_repeat_it(ana, db, areas, code):
    response = put_signal(ana, play_areas=areas)

    assert codes(response) == [(("body", "play_areas"), code)]
    assert "africa" not in response.text and "mars" not in response.text
    assert stored_signal(db) == []


@pytest.mark.parametrize("areas", ["city", None, 5, [5], [None], [["city"]], {"a": 1}, ["x"] * 21])
def test_areas_of_the_wrong_shape_are_a_422_with_a_code(ana, db, areas):
    response = put_signal(ana, play_areas=areas)

    assert response.status_code == 422
    assert all(item["code"] for item in response.json()["detail"])
    assert stored_signal(db) == []


@pytest.mark.parametrize("status, trials", [
    ("trials", True), ("abroad", True), ("not", False), (None, False),
])
def test_open_to_trials_follows_the_choice(ana, db, status, trials):
    response = put_signal(ana, status=status)

    assert (response.json()["status"], response.json()["open_to_trials"]) == (status, trials)
    assert stored_signal(db)[0][2] is trials
    assert ana.get(SIGNAL).json() == response.json() == me(ana)["signal"]


@pytest.mark.parametrize("value", ["Trials", "yes", "", " not", "open"])
def test_an_unknown_choice_is_refused(ana, db, value):
    assert codes(put_signal(ana, status=value)) == [(("body", "status"), "unknown_status")]
    assert stored_signal(db) == []


@pytest.mark.parametrize("value", [1, True, [], {}, ["trials"], "x" * 11])
def test_a_choice_of_the_wrong_type_is_a_422(ana, db, value):
    assert put_signal(ana, status=value).status_code == 422
    assert stored_signal(db) == []


def test_open_to_trials_cannot_be_sent(ana, db):
    response = ana.put(SIGNAL, json={**GOOD, "open_to_trials": True})

    assert codes(response) == [(("body", "open_to_trials"), "unknown_field")]
    assert stored_signal(db) == []


# month: today is 15 June 2030 in these tests

@pytest.mark.parametrize("sent, stored", [
    ("2030-06", "2030-06-01"), ("2030-06-01", "2030-06-01"), ("2030-07", "2030-07-01"),
    ("2031-12", "2031-12-01"), ("2033-06", "2033-06-01"), (None, None),
])
def test_this_month_up_to_36_months_ahead_and_null_are_accepted(ana, sent, stored):
    response = put_signal(ana, available_from=sent)

    assert response.status_code == 200
    assert response.json()["available_from"] == stored
    assert me(ana)["signal"]["available_from"] == stored


def test_null_clears_the_date(ana):
    put_signal(ana)

    assert put_signal(ana, available_from=None).json()["available_from"] is None


@pytest.mark.parametrize("sent", ["2030-05", "2030-05-01", "2029-01", "1999-12"])
def test_a_month_in_the_past_is_refused(ana, db, sent):
    response = put_signal(ana, available_from=sent)

    assert codes(response) == [(("body", "available_from"), "month_in_past")]
    assert stored_signal(db) == []


@pytest.mark.parametrize("sent", ["2033-07", "2033-07-01", "2040-01", "9999-12"])
def test_more_than_36_months_ahead_is_refused(ana, db, sent):
    assert codes(put_signal(ana, available_from=sent)) == [
        (("body", "available_from"), "month_too_far")]
    assert stored_signal(db) == []


@pytest.mark.parametrize("sent", ["2031", "2031-13", "2031-01-15", "January 2031", "", " 2031-01",
                                  "2031-1", "٢٠٣١-٠١"])
def test_a_text_that_is_not_a_month_is_refused(ana, sent):
    assert codes(put_signal(ana, available_from=sent)) == [
        (("body", "available_from"), "not_a_month")]


@pytest.mark.parametrize("sent", [2031, 2031.01, True, ["2031-01"], {"m": 1}])
def test_a_month_of_the_wrong_type_is_a_422(ana, sent):
    response = put_signal(ana, available_from=sent)

    assert response.status_code == 422
    assert all(item["code"] for item in response.json()["detail"])


def test_both_problems_are_reported_at_once_and_nothing_is_saved(ana, db):
    put_signal(ana)
    response = put_signal(ana, play_areas=["mars"], available_from="2000-01")

    assert codes(response) == [(("body", "play_areas"), "unknown_area"),
                               (("body", "available_from"), "month_in_past")]
    assert me(ana)["signal"]["play_areas"] == ["city", "gulf"]


@pytest.mark.parametrize("field, value", [("published_at", None), ("profile_id", 1), ("user_id", 1),
                                          ("email", "a@example.com"), ("updated_at", "x"), ("zzz", 1)])
def test_an_extra_field_is_an_error(ana, db, field, value):
    response = ana.put(SIGNAL, json={**GOOD, field: value})

    assert codes(response) == [(("body", field), "unknown_field")]
    assert stored_signal(db) == []


def test_a_wrong_value_is_never_sent_back(ana):
    for body in ({**GOOD, "status": SECRET}, {**GOOD, "available_from": [SECRET]},
                 {**GOOD, "play_areas": [SECRET]}):
        assert SECRET not in ana.put(SIGNAL, json=body).text


@pytest.mark.parametrize("body", ["[]", "5", "null", "{nope"])
def test_a_body_that_is_not_an_object_is_a_422(ana, body):
    response = ana.put(SIGNAL, content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 422


# --- The clip links ----------------------------------------------------------


def test_no_clips_before_any_are_saved(ana):
    assert me(ana)["clips"] == []


def test_an_empty_list_is_a_valid_clear(ana, db):
    response = put_clips(ana, [])

    assert (response.status_code, response.json()) == (200, {"clips": []})
    assert stored_clips(db) == []


@pytest.mark.parametrize("urls", [[YT1], [YT1, VIM], [YT1, VIM, IG], [YT2, IG, YT1]])
def test_zero_to_three_links_are_saved_in_the_order_sent(ana, db, urls):
    response = put_clips(ana, urls)

    assert response.status_code == 200
    assert [c["url"] for c in response.json()["clips"]] == urls
    assert [row[1] for row in stored_clips(db)] == urls
    assert [row[0] for row in stored_clips(db)] == list(range(1, len(urls) + 1))
    assert me(ana)["clips"] == response.json()["clips"]


def test_each_clip_has_a_url_and_a_platform_only(ana):
    clips = put_clips(ana, [YT1, VIM, IG, ]).json()["clips"]

    assert all(set(c) == CLIP_KEYS for c in clips)
    assert [c["platform"] for c in clips] == ["youtube", "vimeo", "instagram"]


def test_a_fourth_link_is_refused_for_the_whole_request(ana, db):
    put_clips(ana, [YT1])

    response = put_clips(ana, [YT1, YT2, VIM, IG])

    assert codes(response) == [(("body", "urls"), "too_many")]
    assert [row[1] for row in stored_clips(db)] == [YT1]  # untouched


def test_a_fourth_link_that_repeats_one_is_not_a_fourth(ana):
    assert put_clips(ana, [YT1, YT2, VIM, YT1]).status_code == 200
    assert [c["url"] for c in me(ana)["clips"]] == [YT1, YT2, VIM]


def test_repeats_are_dropped_and_the_first_place_is_kept(ana):
    response = put_clips(ana, [VIM, YT1, "https://www.vimeo.com/123", YT1])

    assert [c["url"] for c in response.json()["clips"]] == [VIM, YT1]


def test_replace_shrinks_and_reorders(ana, db):
    put_clips(ana, [YT1, YT2, VIM])

    assert [c["url"] for c in put_clips(ana, [VIM]).json()["clips"]] == [VIM]
    assert [c["url"] for c in put_clips(ana, [IG, VIM]).json()["clips"]] == [IG, VIM]
    assert put_clips(ana, []).json() == {"clips": []}
    assert stored_clips(db) == []


def test_sending_the_same_list_again_changes_nothing(ana):
    first = put_clips(ana, [YT1, VIM]).json()

    assert put_clips(ana, [YT1, VIM]).json() == first


def test_a_link_is_normalised(ana):
    clips = put_clips(ana, ["HTTPS://WWW.YouTube.com/watch?v=Abc#t=5"]).json()["clips"]

    assert clips == [{"url": "https://www.youtube.com/watch?v=Abc", "platform": "youtube"}]


@pytest.mark.parametrize("url, code", [
    ("http://youtu.be/a", "not_https"), ("ftp://youtu.be/a", "not_https"), ("youtu.be/a", "not_https"),
    ("https://evil.test/x", "site_not_allowed"), ("https://youtube.com.evil.test/x", "site_not_allowed"),
    ("https://notyoutube.com/x", "site_not_allowed"), ("https://youtu.be.evil.test/x", "site_not_allowed"),
    ("https://youtube.com@evil.test/x", "invalid_link"), ("https://evil.test/youtube.com", "site_not_allowed"),
    ("https://facebook.com/x", "site_not_allowed"),
    ("https://youtu.be/a b", "invalid_link"), ("https://youtu.be/<x>", "invalid_link"),
    ("https://youtu.be/" + "a" * 300, "too_long"),
])
def test_a_bad_link_is_refused_by_place_and_code_without_the_link(ana, db, url, code):
    response = put_clips(ana, [YT1, url])

    assert codes(response) == [(("body", "urls", 1), code)]
    assert url not in response.text and "evil" not in response.text
    assert stored_clips(db) == []  # not even the good one


def test_every_bad_link_is_named(ana):
    response = put_clips(ana, ["http://youtu.be/a", YT1, "https://evil.test/x", "https://youtu.be/a b"])

    assert codes(response) == [(("body", "urls", 0), "not_https"), (("body", "urls", 2), "site_not_allowed"),
                               (("body", "urls", 3), "invalid_link")]


@pytest.mark.parametrize("urls", ["https://youtu.be/a", None, 5, {"a": 1}, [5], [None], [[YT1]], [YT1] * 31])
def test_the_wrong_shape_is_a_422_with_a_code(ana, db, urls):
    response = ana.put(CLIPS, json={"urls": urls})

    assert response.status_code == 422
    assert all(item["code"] for item in response.json()["detail"])
    assert stored_clips(db) == []


def test_urls_must_be_sent_and_nothing_else(ana):
    assert codes(ana.put(CLIPS, json={})) == [(("body", "urls"), "required")]
    assert codes(ana.put(CLIPS, json={"urls": [], "slot": 1})) == [(("body", "slot"), "unknown_field")]


def test_a_failed_replace_leaves_the_old_links(ana, db):
    put_clips(ana, [YT1, VIM])
    put_clips(ana, [IG, "nope"])

    assert [row[1] for row in stored_clips(db)] == [YT1, VIM]


def test_clips_do_not_change_the_signal_and_the_signal_does_not_change_clips(ana):
    put_signal(ana)
    put_clips(ana, [YT1])
    put_clips(ana, [])

    assert me(ana)["signal"] == {"status": "trials", "play_areas": ["city", "gulf"],
                                 "available_from": "2031-01-01", "open_to_trials": True}
    put_signal(ana, play_areas=[])
    put_clips(ana, [VIM])
    put_signal(ana, available_from=None)
    assert [c["url"] for c in me(ana)["clips"]] == [VIM]


def test_the_profile_itself_is_not_touched(ana):
    before = me(ana)

    put_signal(ana)
    put_clips(ana, [YT1])
    after = me(ana)

    assert {k: v for k, v in after.items() if k not in ("signal", "clips")} == \
        {k: v for k, v in before.items() if k not in ("signal", "clips")}


# --- Draft and published behave the same ------------------------------------


def test_a_published_profile_can_change_both(client, db):
    sign_in(client)
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    client.patch(PROFILE_URL, json=FULL)
    assert client.post("/talents/me/publish", json={}).status_code == 200

    assert put_signal(client).status_code == 200
    assert put_clips(client, [YT1, VIM]).status_code == 200
    profile = me(client)
    assert profile["status"] == "published"
    assert profile["signal"]["open_to_trials"] is True
    assert [c["url"] for c in profile["clips"]] == [YT1, VIM]
    assert put_clips(client, []).status_code == 200
    assert client.get(SIGNAL).status_code == 200


# --- Each player has their own ----------------------------------------------


def test_players_cannot_see_or_change_each_others(ana, db):
    put_signal(ana)
    put_clips(ana, [YT1])
    bea = another_browser("bea@example.com")
    bea.patch(PROFILE_URL, json={"city": "Tunis"})

    assert bea.get(SIGNAL).json() == DEFAULT
    put_signal(bea, play_areas=["europe"], status="not")
    put_clips(bea, [VIM])

    assert me(ana)["signal"]["play_areas"] == ["city", "gulf"]
    assert [c["url"] for c in me(ana)["clips"]] == [YT1]
    assert [c["url"] for c in me(bea)["clips"]] == [VIM]


# --- Requests at the same moment --------------------------------------------


def run_together(ana, calls):
    token = ana.cookies.get("mx_session")
    start = threading.Barrier(len(calls))
    answers = []

    def run(make):
        browser = new_browser()
        browser.cookies.set("mx_session", token)
        start.wait()
        answers.append(make(browser).status_code)

    threads = [threading.Thread(target=run, args=(c,)) for c in calls]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return answers


def test_parallel_clip_puts_leave_exactly_one_of_the_lists(ana, db):
    lists = [[YT1], [YT2, VIM], [IG, YT1, VIM], [VIM], [YT1, YT2, IG], [], [IG], [VIM, IG]]

    answers = run_together(ana, [lambda b, u=u: put_clips(b, u) for u in lists])

    assert answers == [200] * len(lists)
    final = [row[1] for row in stored_clips(db)]
    assert final in lists
    assert [row[0] for row in stored_clips(db)] == list(range(1, len(final) + 1))


def test_parallel_signal_puts_leave_exactly_one_signal(ana, db):
    bodies = [{"status": "trials" if i % 2 else "not", "play_areas": [a],
               "available_from": f"2031-0{i}"}
              for i, a in enumerate(["city", "country", "region", "europe", "gulf", "city"], start=1)]

    answers = run_together(ana, [lambda b, x=x: b.put(SIGNAL, json=x) for x in bodies])

    assert answers == [200] * len(bodies)
    rows = stored_signal(db)
    assert len(rows) == 1
    areas, month, trials = rows[0]
    assert any(x["play_areas"] == areas and x["available_from"] == str(month)[:7]
               and (x["status"] == "trials") == trials for x in bodies)


def test_parallel_changes_of_every_kind_at_once(ana, db):
    calls = [lambda b: put_clips(b, [YT1, VIM]), lambda b: put_signal(b),
             lambda b: b.patch(PROFILE_URL, json={"city": "Tunis"}), lambda b: put_clips(b, [IG]),
             lambda b: put_signal(b, play_areas=[]), lambda b: b.post("/talents/me/unpublish", json={})]

    assert run_together(ana, calls) == [200] * 6
    assert profile_rows(db) == 1
    assert len(stored_signal(db)) == 1
    assert len(stored_clips(db)) <= 3


# --- Rate limits -------------------------------------------------------------


def attempts(db, rule):
    return db.execute("SELECT coalesce(sum(attempts), 0)::int FROM accounts.auth_attempts WHERE action = %s",
                      (rule.action,)).fetchone()[0]


def test_the_21st_clip_change_in_an_hour_is_refused(ana, db, clock):
    for number in range(20):
        assert put_clips(ana, [YT1] if number % 2 else [VIM]).status_code == 200, number

    response = put_clips(ana, [IG])

    assert response.status_code == 429
    assert response.json() == {"detail": "Too many attempts. Try again later."}
    assert response.headers["retry-after"] == "3600"
    assert response.headers["cache-control"] == NO_STORE
    assert [row[1] for row in stored_clips(db)] == [YT1]  # the 20th, not the refused one


def test_clip_limit_ends_with_the_hour_and_refused_lists_count(ana, clock):
    for _ in range(20):
        put_clips(ana, ["nope"])
    assert put_clips(ana, []).status_code == 429

    clock.advance(hours=1)

    assert put_clips(ana, []).status_code == 200


def test_clip_changes_do_not_use_up_profile_edits(ana, db, clock):
    for _ in range(20):
        put_clips(ana, [])

    assert ana.patch(PROFILE_URL, json={"city": "Tunis"}).status_code == 200
    assert put_signal(ana).status_code == 200
    assert attempts(db, limits.PROFILE_WRITE_BY_USER) == 3  # first edit, this edit, the signal


def test_signal_changes_share_the_60_an_hour_profile_counter(ana, db, clock):
    for _ in range(30):
        assert ana.patch(PROFILE_URL, json={}).status_code == 200
    for _ in range(29):
        assert put_signal(ana).status_code == 200  # the fixture's first edit made it 31 + 29 = 60

    assert put_signal(ana).status_code == 429
    assert ana.patch(PROFILE_URL, json={}).status_code == 429
    assert put_clips(ana, [YT1]).status_code == 200  # a different counter


def test_a_refused_signal_counts_but_a_wrong_shape_does_not(ana, db, clock):
    put_signal(ana, available_from="2000-01")
    put_signal(ana, status=5)

    assert attempts(db, limits.PROFILE_WRITE_BY_USER) == 2  # the fixture's edit + the refused month


def test_reading_is_not_limited_and_the_limit_is_per_person(ana, db, clock):
    for _ in range(21):
        put_clips(ana, [])
    bea = another_browser("bea@example.com")
    bea.patch(PROFILE_URL, json={})

    assert ana.get(SIGNAL).status_code == 200
    assert put_clips(bea, [YT1]).status_code == 200


# --- Header and privacy -----------------------------------------------------


def test_every_answer_says_no_store(ana, db, clock):
    for response in [
        ana.get(SIGNAL), put_signal(ana), put_signal(ana, available_from="2000-01"),
        put_signal(ana, status=5), put_clips(ana, [YT1]), put_clips(ana, ["nope"]),
        put_clips(ana, "x"), ana.put(CLIPS, content="{}", headers={"Content-Type": "text/plain"}),
        ana.put(CLIPS, json={"urls": []}, headers={"Origin": "http://evil.example"}),
        new_browser().get(SIGNAL), new_browser().put(CLIPS, json={"urls": []}),
    ]:
        assert response.headers.get("cache-control") == NO_STORE, response.status_code


def test_no_private_value_is_in_any_answer(ana, db):
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    text = " ".join([ana.get(SIGNAL).text, put_signal(ana).text, put_clips(ana, [YT1]).text,
                     put_clips(ana, ["nope"]).text, put_signal(ana, available_from="x").text]).lower()

    for private in ("ana@example.com", "1990-01-01", "date_of_birth", "user_id", "profile_id",
                    "password", "ana invented", "quiz", "token", "role"):
        assert private not in text, private


def test_the_clips_answer_has_only_clips(ana):
    assert set(put_clips(ana, [YT1]).json()) == {"clips"}
