"""The rules of a contact request. Pure unit tests: no database. Everyone here is invented."""

import re
from datetime import timedelta
from pathlib import Path

import pytest

from app.services import rate_limit
from app.talents import access, limits, request_rules, text

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "007_contact_requests.sql"
CLEAR = {"open_request": False, "declined_recently": False, "blocked": False, "pending": 0}


def test_the_numbers_are_the_ones_in_the_plan():
    assert request_rules.PENDING_EXPIRES_AFTER == timedelta(days=30)
    assert request_rules.WAIT_AFTER_DECLINE == timedelta(days=90)
    assert request_rules.MOST_PENDING == 20
    assert [(r.limit, r.window) for r in (
        limits.REQUEST_BY_USER_HOUR, limits.REQUEST_BY_USER_DAY, limits.REQUEST_BY_IP
    )] == [(3, timedelta(hours=1)), (5, timedelta(days=1)), (10, timedelta(hours=1))]


def test_every_limit_outlives_its_window():
    for rule in (r for r in vars(limits).values() if isinstance(r, rate_limit.Rule)):
        kept = (rate_limit.KEEP_DAY_FOR if rule.action in rate_limit.DAY_ACTIONS
                else rate_limit.KEEP_FOR)
        assert rule.window < kept, rule.action


def test_the_reasons_and_the_note_cap_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")

    reasons = re.search(r"CHECK \(reason IN \(([^)]*)\)\)", sql).group(1)
    assert tuple(re.findall(r"'(\w+)'", reasons)) == request_rules.REASONS
    cap = re.search(r"char_length\(note\) <= (\d+)", sql).group(1)
    assert text.FIELDS["request_note"].max_length == int(cap)


@pytest.mark.parametrize("facts, refused", [
    ({}, None),
    ({"pending": 19}, None),
    ({"pending": 20}, "not_possible"),
    ({"pending": 21}, "not_possible"),
    ({"declined_recently": True}, "not_possible"),
    ({"blocked": True}, "not_possible"),
    ({"open_request": True}, "open"),
    # Their own open request is said first: it is something they already know.
    ({"open_request": True, "pending": 20}, "open"),
])
def test_who_may_send_another(facts, refused):
    assert request_rules.refusal(**{**CLEAR, **facts}) == refused


def test_a_note_is_cleaned_like_other_free_text():
    assert request_rules.clean_note("  Come   on Friday.\r\nBring boots.  ") == (
        "Come on Friday.\nBring boots.", None)


@pytest.mark.parametrize("value, code", [
    (None, "required"), ("", "required"), (" \n ", "required"), ("a" * 301, "too_long"),
    ("<b>x</b>", "html_characters"), ("bell\x07", "hidden_characters"),
])
def test_a_bad_note_gives_a_problem_without_the_note(value, code):
    note, problem = request_rules.clean_note(value)

    assert (note, problem.field, problem.code) == (None, "note", code)
    assert "aaaa" not in problem.message and "<b>" not in problem.message


@pytest.mark.parametrize("role, email, scout, allowed", [
    ("scout", True, True, True),
    ("scout", False, True, False),
    ("scout", True, False, False),
    ("admin", True, True, False),
    ("player", True, False, False),
])
def test_only_a_verified_scout_may_request(role, email, scout, allowed):
    user = {"role": role, "email_verified": email, "scout_verified": scout}

    assert access.can_request(user) is allowed
