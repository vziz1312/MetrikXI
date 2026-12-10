"""POST /talents/{public_id}/reports, and what is kept of a report.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import pytest
from auth_helpers import new_browser
from talent_helpers import FULL, browser_for, make_talent, user_id

from app.services import rate_limit

UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
CLIP = "https://youtu.be/invented1"
NOT_FOUND = {"detail": "Profile not found."}
RECEIVED = {"message": "Report received."}


def url(public_id):
    return f"/talents/{public_id}/reports"


def report(browser, public_id, note="The photo is not this player.", **options):
    return browser.post(url(public_id), json={"note": note}, **options)


def rows(db):
    return db.execute(
        "SELECT reporter_user_id, note, status, handled_at, handled_by, profile_copy "
        "FROM talents.profile_reports ORDER BY report_id").fetchall()


def address(number):
    return (f"203.0.113.{number}", 50000)


@pytest.fixture
def target(client, db):
    return make_talent(db, "Target T.", email="target@example.com", city="Sfax",
                       current_club="Invented FC", bio="Midfielder.", clips=[CLIP])


@pytest.fixture
def reporter(client, db):
    return browser_for(db, "player", "reporter@example.com")


# --- A report that is accepted ---------------------------------------------


@pytest.mark.parametrize("role", ["player", "scout", "admin"])
def test_a_signed_in_person_with_a_confirmed_email_can_report(db, target, role):
    browser = browser_for(db, role, f"{role}.reporter@example.com")

    response = report(browser, target, "  Asked for   money.\r\nTwice.  ")

    assert (response.status_code, response.json()) == (202, RECEIVED)
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex"
    [(who, note, status, handled_at, handled_by, copy)] = rows(db)
    assert who == user_id(db, f"{role}.reporter@example.com")
    assert (note, status, handled_at, handled_by) == (
        "Asked for money.\nTwice.", "open", None, None)
    assert copy == {"display_name": "Target T.", "city": "Sfax", "current_club": "Invented FC",
                    "bio": "Midfielder.", "clips": [CLIP]}


def test_a_note_may_quote_a_contact_detail(db, target, reporter):
    assert report(reporter, target, "Sent me 20 123 456 to pay to.").status_code == 202


def test_the_copy_does_not_change_when_the_profile_does(db, target, reporter):
    report(reporter, target)

    db.execute("UPDATE talents.profiles SET bio = 'Edited.' WHERE public_id = %s", (target,))
    db.execute("DELETE FROM talents.clip_links")

    copy = rows(db)[0][5]
    assert (copy["bio"], copy["clips"]) == ("Midfielder.", [CLIP])


def test_a_report_hides_nothing(db, target, reporter):
    report(reporter, target)

    assert reporter.get(f"/talents/{target}").status_code == 200


# --- One open report -------------------------------------------------------


def test_a_second_open_report_gets_the_same_answer_and_changes_nothing(db, target, reporter):
    first = report(reporter, target, "First.")
    second = report(reporter, target, "Second.")

    assert (second.status_code, second.json()) == (first.status_code, first.json())
    assert [row[1] for row in rows(db)] == ["First."]


def test_after_it_is_handled_the_person_can_report_again(db, target, reporter):
    report(reporter, target, "First.")
    db.execute("UPDATE talents.profile_reports SET status = 'dismissed', handled_at = now(), "
               "handled_by = 'owner'")

    report(reporter, target, "Again.")

    assert [(row[1], row[2]) for row in rows(db)] == [("First.", "dismissed"), ("Again.", "open")]


def test_two_people_can_report_the_same_profile(db, target, reporter):
    report(reporter, target)
    report(browser_for(db, "player"), target)

    assert len(rows(db)) == 2


# --- Who is refused --------------------------------------------------------


def test_signed_out_is_401_for_any_address(db, target):
    for public_id in (target, UNKNOWN_ID, "nonsense"):
        assert report(new_browser(), public_id).status_code == 401, public_id
    assert rows(db) == []


def test_an_unconfirmed_email_is_403_and_the_same_for_any_address(db, target):
    browser = browser_for(db, "player", verified=False)

    answers = [report(browser, public_id) for public_id in (target, UNKNOWN_ID, "nonsense")]

    assert {a.status_code for a in answers} == {403}
    assert {a.text for a in answers} == {'{"detail":"Confirm your email address first."}'}
    assert rows(db) == []


def test_a_foreign_origin_is_refused(db, target, reporter):
    response = report(reporter, target, headers={"Origin": "https://evil.example"})

    assert response.status_code == 403
    assert rows(db) == []


def test_everything_that_cannot_be_reported_gives_the_very_same_404(db, target):
    me = browser_for(db, "player", "me@example.com")
    hidden = {
        "unknown": UNKNOWN_ID,
        "malformed": "nonsense",
        "draft": make_talent(db, status="draft"),
        "minor": make_talent(db, born="2020-01-01"),
        "disabled account": make_talent(db, disabled=True),
        "public link off": make_talent(db, public_link=False),
    }
    db.execute("INSERT INTO talents.profiles (user_id, display_name, position, strong_foot, "
               "city, country, status, published_at) VALUES (%s, 'Me M.', 'CM', 'left', "
               "'Tunis', 'TN', 'published', now())", (user_id(db, "me@example.com"),))
    hidden["my own"] = str(db.execute(
        "SELECT public_id FROM talents.profiles WHERE display_name = 'Me M.'").fetchone()[0])

    for case, public_id in hidden.items():
        # A new person each time, so that the limit of five an hour is not what answers.
        browser = me if case == "my own" else browser_for(db, "player")
        response = report(browser, public_id)
        assert (response.status_code, response.json()) == (404, NOT_FOUND), case
    assert rows(db) == []


@pytest.mark.parametrize("role, checked, status", [
    ("scout", True, 202), ("admin", True, 202), ("scout", False, 404), ("player", True, 404),
])
def test_a_profile_with_its_public_link_off_is_for_those_who_can_open_it(db, client, role,
                                                                         checked, status):
    public_id = make_talent(db, public_link=False)
    browser = browser_for(db, role, checked=checked)

    assert report(browser, public_id).status_code == status


# --- The request -----------------------------------------------------------


@pytest.mark.parametrize("note, code", [
    ("", "required"), ("   \n  ", "required"), ("a" * 301, "too_long"),
    ("<b>x</b>", "html_characters"), ("bell\x07", "hidden_characters"),
])
def test_a_bad_note_is_422_and_is_not_repeated(db, target, reporter, note, code):
    response = report(reporter, target, note)

    assert response.status_code == 422
    [problem] = response.json()["detail"]
    assert (problem["loc"], problem["code"]) == (["body", "note"], code)
    assert "<b>" not in response.text and "aaaa" not in response.text
    assert rows(db) == []


def test_a_bad_note_is_422_whether_or_not_the_profile_exists(db, target, reporter):
    assert report(reporter, UNKNOWN_ID, "").text == report(reporter, target, "").text


@pytest.mark.parametrize("body", [
    {}, {"note": None}, {"note": 5}, {"note": "x", "reason": "other"},
    {"note": "x", "reporter_user_id": 1},
])
def test_only_a_note_is_taken(db, target, reporter, body):
    assert reporter.post(url(target), json=body).status_code == 422
    assert rows(db) == []


def test_only_json_of_a_modest_size_is_taken(db, target, reporter):
    assert reporter.post(url(target), data={"note": "x"}).status_code == 415
    assert report(reporter, target, "a" * 20000).status_code == 413


def test_there_is_no_way_to_read_reports(db, target, reporter):
    report(reporter, target)
    admin = browser_for(db, "admin")

    for path in (url(target), "/talents/reports", "/reports", "/admin/reports"):
        response = admin.get(path)
        assert response.status_code in (404, 405), path
        assert "photo" not in response.text


# --- Limits ----------------------------------------------------------------


def test_five_an_hour_for_one_person_from_any_address(db, target, clock):
    browser = browser_for(db, "player", "busy@example.com", client=address(1))
    for _ in range(5):
        assert report(browser, target).status_code == 202

    refused = report(browser, target)
    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) == 3600
    # Another network does not help; another person on the first one is not stopped.
    moved = new_browser(client=address(2))
    moved.cookies = browser.cookies
    assert report(moved, target).status_code == 429
    assert report(browser_for(db, "player", client=address(1)), target).status_code == 202

    clock.advance(hours=1)
    assert report(browser, target).status_code == 202


def test_ten_an_hour_for_one_network_address(db, target, clock):
    for _ in range(10):
        browser = browser_for(db, "player", client=address(7))
        assert report(browser, target).status_code == 202

    last = browser_for(db, "player", client=address(7))
    assert report(last, target).status_code == 429
    elsewhere = browser_for(db, "player", client=address(8))
    assert report(elsewhere, target).status_code == 202


def test_refused_and_bad_attempts_count_too(db, target, clock):
    browser = browser_for(db, "player")
    assert report(browser, UNKNOWN_ID).status_code == 404
    assert report(browser, target, "").status_code == 422
    for _ in range(3):
        assert report(browser, "nonsense").status_code == 404

    assert report(browser, target).status_code == 429
    assert rows(db) == []


def test_both_limits_are_longer_lived_than_their_window():
    from app.talents import limits

    for rule in (limits.REPORT_BY_USER, limits.REPORT_BY_IP):
        assert rule.window < rate_limit.KEEP_FOR


# --- Retention: the copy goes with the account -----------------------------


def test_deleting_the_reported_account_deletes_the_report_and_its_copy(db, target, reporter):
    report(reporter, target)
    other = make_talent(db, "Other O.", bio="Stays.")
    report(reporter, other)

    db.execute("DELETE FROM accounts.users WHERE email = 'target@example.com'")

    assert [row[5]["display_name"] for row in rows(db)] == ["Other O."]


def test_deleting_the_reporter_keeps_the_report_without_their_name(db, target, reporter):
    report(reporter, target)

    db.execute("DELETE FROM accounts.users WHERE email = 'reporter@example.com'")

    [(who, *_)] = rows(db)
    assert who is None


# --- Nothing about a report in any answer ----------------------------------


def test_the_reported_player_is_told_nothing(client, db, reporter):
    owner = browser_for(db, "player", "owner@example.com")
    owner.patch("/talents/me/profile", json=FULL)
    db.execute("UPDATE talents.profiles SET status = 'published', published_at = now()")
    public_id = owner.get("/talents/me").json()["profile"]["public_id"]
    before = (owner.get("/talents/me").json(), reporter.get(f"/talents/{public_id}").json())

    report(reporter, public_id, "Secret words.")

    after = (owner.get("/talents/me").json(), reporter.get(f"/talents/{public_id}").json())
    assert after == before
    assert "Secret words" not in str(after) + str(owner.get("/auth/me").json())
