"""POST /talents/me/requests/{id}/report: declines the request and blocks the scout.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import threading

import psycopg
import pytest
from auth_helpers import new_browser
from request_helpers import scout, send
from talent_helpers import browser_for, make_talent
from test_requests_contact_api import ITEMS, Pair

from app.database import connect
from app.talents import request_repository

INBOX = "/talents/me/requests"
NOTE = "Asked me to pay for the trial."
RECEIVED = {"message": "Report received."}
NOT_FOUND = {"detail": "Request not found."}
UNKNOWN_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"


def report(browser, request_id, note=NOTE, **options):
    return browser.post(f"{INBOX}/{request_id}/report", json={"note": note}, **options)


def requests(db):
    return db.execute("SELECT status, blocked FROM talents.contact_requests "
                      "ORDER BY request_id").fetchall()


def reports(db):
    return db.execute("SELECT reporter_user_id, note, status FROM talents.request_reports "
                      "ORDER BY report_id").fetchall()


def shared(db):
    return db.execute("SELECT count(*) FROM talents.request_contacts").fetchone()[0]


def not_possible(response):
    return response.status_code == 409 and (
        response.json()["detail"][0]["code"] == "request_not_possible")


@pytest.mark.parametrize("status", ["pending", "accepted", "declined"])
def test_a_report_declines_and_blocks(db, client, status):
    pair = Pair(db, status=status)

    response = report(pair.player, pair.id, "  Asked me   to pay.  ")

    assert (response.status_code, response.json()) == (202, RECEIVED)
    assert requests(db) == [("declined", True)]
    assert reports(db) == [(pair.player_id, "Asked me to pay.", "open")]
    [item] = pair.player.get(INBOX).json()["items"]
    assert (item["status"], item["has_contact"]) == ("declined", False)


def test_the_block_is_for_good(db, client):
    pair = Pair(db, status="pending")
    report(pair.player, pair.id)
    refused = send(pair.scout, pair.profile)
    assert not_possible(refused)

    # Long after the wait a plain Decline would ask for.
    db.execute("UPDATE talents.contact_requests SET created_at = now() - interval '5 years', "
               "decided_at = now() - interval '4 years'")

    assert not_possible(send(pair.scout, pair.profile))
    assert len(requests(db)) == 1


def test_the_block_is_for_that_scout_and_that_player_only(db, client):
    pair = Pair(db, status="pending")
    report(pair.player, pair.id)

    assert send(pair.scout, make_talent(db, "Other O.")).status_code == 201
    assert send(scout(db)[0], pair.profile).status_code == 201


def test_the_scout_sees_only_declined(db, client):
    reported = Pair(db)
    declined = Pair(db, status="declined")
    reported.share()
    report(reported.player, reported.id)

    seen = reported.listed()
    plain = declined.listed()

    assert set(seen) == set(plain)
    assert (seen["status"], seen["has_contact"]) == ("declined", False)
    assert reported.detail()["contact"] is None
    for response in (reported.scout.get("/scout/requests"),
                     reported.scout.get(f"/scout/requests/{reported.id}")):
        assert NOTE not in response.text
        assert "block" not in response.text and "report" not in response.text
    # A new request is refused with the same words as during a plain wait.
    assert send(reported.scout, reported.profile).content == (
        send(declined.scout, declined.profile).content)


def test_what_was_shared_is_removed_with_the_report(db, client):
    pair = Pair(db)
    pair.share()
    assert pair.detail()["contact"] == ITEMS

    report(pair.player, pair.id)

    assert shared(db) == 0


def test_reporting_an_old_request_closes_the_newer_one_too(db, client):
    pair = Pair(db, status="declined")
    db.execute("UPDATE talents.contact_requests SET created_at = now() - interval '200 days', "
               "decided_at = now() - interval '100 days'")
    newer = send(pair.scout, pair.profile).json()["request_id"]
    pair.player.post(f"{INBOX}/{newer}/accept", json={})
    pair.player.put(f"{INBOX}/{newer}/contact", json={"items": ITEMS})

    report(pair.player, pair.id)

    assert requests(db) == [("declined", True), ("declined", False)]
    assert shared(db) == 0
    assert pair.scout.get(f"/scout/requests/{newer}").json()["contact"] is None


def test_a_second_report_gets_the_same_answer_and_changes_nothing(db, client):
    pair = Pair(db, status="pending")
    first = report(pair.player, pair.id, "First.")

    second = report(pair.player, pair.id, "Second.")

    assert (second.status_code, second.content) == (first.status_code, first.content)
    assert [row[1] for row in reports(db)] == ["First."]


def test_all_of_it_or_none_of_it(db, client, monkeypatch):
    pair = Pair(db)
    pair.share()

    def fail(*arguments, **options):
        raise psycopg.OperationalError("the report cannot be written")

    monkeypatch.setattr(request_repository, "add_report", fail)

    assert report(pair.player, pair.id).status_code == 503
    assert requests(db) == [("accepted", False)]
    assert shared(db) == 3 and reports(db) == []


def test_a_send_waits_while_the_report_is_blocking(db, client):
    pair = Pair(db, status="pending")
    result = []
    worker = threading.Thread(target=lambda: result.append(report(pair.player, pair.id)))

    with connect("metrikxi_test") as other, other.transaction():
        # The hold a send takes on the player's profile.
        other.execute("SELECT 1 FROM talents.profiles FOR NO KEY UPDATE")
        worker.start()
        worker.join(1)
        assert worker.is_alive()
    worker.join(10)

    assert result[0].status_code == 202


@pytest.mark.parametrize("note, code", [
    ("", "required"), ("a" * 301, "too_long"), ("<b>x</b>", "html_characters"),
])
def test_a_bad_note_is_422_for_any_address(db, client, note, code):
    pair = Pair(db, status="pending")

    answers = [report(pair.player, request_id, note) for request_id in (pair.id, UNKNOWN_ID)]

    assert {a.status_code for a in answers} == {422}
    assert answers[0].content == answers[1].content
    assert answers[0].json()["detail"][0]["code"] == code
    assert requests(db) == [("pending", False)]


def test_every_request_not_in_the_inbox_is_the_identical_404(db, client):
    pair = Pair(db, status="pending")
    other = Pair(db, status="pending")
    hidden = Pair(db, status="pending")
    db.execute("UPDATE accounts.users SET scout_verified_at = NULL WHERE user_id = %s",
               (hidden.scout_id,))

    answers = [report(pair.player, request_id)
               for request_id in (UNKNOWN_ID, other.id, "nonsense", "1")]
    answers.append(report(hidden.player, hidden.id))

    assert {a.status_code for a in answers} == {404}
    assert len({a.content for a in answers}) == 1
    assert answers[0].json() == NOT_FOUND
    assert reports(db) == []
    assert {row[0] for row in requests(db)} == {"pending"}


def test_only_the_player_may_report(db, client):
    pair = Pair(db, status="pending")

    assert report(new_browser(), pair.id).status_code == 401
    assert report(pair.scout, pair.id).status_code == 403
    assert report(browser_for(db, "admin"), pair.id).status_code == 403
    assert report(pair.player, pair.id,
                  headers={"Origin": "https://evil.example"}).status_code == 403
    assert reports(db) == []


def test_reports_use_the_talent_action_limit(db, client, clock):
    pair = Pair(db, status="pending")
    for number in range(60):
        assert report(pair.player, UNKNOWN_ID).status_code == 404, number

    assert report(pair.player, pair.id).status_code == 429
    assert reports(db) == []


def test_there_is_no_way_to_read_a_report(db, client):
    pair = Pair(db, status="pending")
    report(pair.player, pair.id)

    for browser in (pair.player, pair.scout, browser_for(db, "admin")):
        response = browser.get(f"{INBOX}/{pair.id}/report")
        assert response.status_code in (404, 405)
        assert NOTE not in response.text


@pytest.mark.parametrize("change", [
    "status = 'reviewed'", "handled_at = now()", "note = ''", "note = repeat('a', 301)",
    "status = 'gone'",
])
def test_the_database_refuses_a_broken_report(db, client, change):
    pair = Pair(db, status="pending")
    report(pair.player, pair.id)

    with pytest.raises(psycopg.errors.CheckViolation):
        db.execute(f"UPDATE talents.request_reports SET {change}")


def test_one_open_report_for_each_request_in_the_database(db, client):
    pair = Pair(db, status="pending")
    report(pair.player, pair.id)

    with pytest.raises(psycopg.errors.UniqueViolation):
        db.execute("INSERT INTO talents.request_reports (request_id, reporter_user_id, note) "
                   "SELECT request_id, reporter_user_id, 'x' FROM talents.request_reports")
