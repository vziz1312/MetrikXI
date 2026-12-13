"""The rules of a contact request. Pure unit tests: no database. Everyone here is invented."""

import re
from datetime import timedelta
from pathlib import Path

import pytest

from app.services import rate_limit
from app.talents import access, limits, request_rules, text

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "007_contact_requests.sql"
CLEAR = {"open_request": False, "declined_recently": False, "blocked": False, "pending": 0,
         "not_looking": False}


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
    ({"not_looking": True}, "not_possible"),
    ({"open_request": True}, "open"),
    # Their own open request is said first: it is something they already know.
    ({"open_request": True, "pending": 20}, "open"),
    ({"open_request": True, "not_looking": True}, "open"),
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


# --- No contact details in a message ------------------------------------------

REFUSED_MESSAGES = [
    # Email addresses, links and runs of 8 or more digits: the profile's rule.
    "Write to coach@example.com", "coach @example.com or coach@example . com, coach@example.com",
    "See https://example.com/trial", "www.example.org has the details", "Join at t.me/invented",
    "Find us on instagram.com/invented", "Call 20 123 456", "+216 20-123-456",
    "Ring 20.12.34.56 tonight", "٢٠١٢٣٤٥٦",
    # Social handles.
    "@invented_scout", "Message @coachben after the match", "＠coachben",
    "insta: coachben", "IG = coach.ben", "Snap: cb", "my insta is coachben",
    "Here is my WhatsApp", "mon insta c'est coachben", "Add me on Snapchat",
    "DM us on Instagram", "text me on whatsapp", "insta coach_ben", "snapchat coachben99",
    "ig coach.ben", "telegram username coach_ben",
]

ALLOWED_MESSAGES = [
    "U19 match on 14 March at 16:00", "Trial on Saturday 3 April, 10:30 to 12:00.",
    "Training @ 16:00 on pitch 2.", "Kick off @16h, gate 4.",
    "You scored 12 goals in 2025-2026. Come at 9h30, boots size 42.",
    "I saw your clips on Instagram.", "Your TikTok clips are great: 3 goals in 2 matches.",
    "The Instagram U19 highlights were good.", "What a snap shot in the 89th minute!",
    "Ig you agree, reply here. We play on 14/03 at 4 pm.",
]


@pytest.mark.parametrize("message", REFUSED_MESSAGES)
def test_a_message_with_contact_details_is_refused(message):
    note, problem = request_rules.clean_note(message)

    assert (note, problem.field, problem.code) == (None, "note", "contact_details")
    assert problem.message == "Do not put contact details in your message."


@pytest.mark.parametrize("message", ALLOWED_MESSAGES)
def test_a_normal_message_with_numbers_passes(message):
    assert request_rules.clean_note(message) == (message, None)


@pytest.mark.parametrize("message", ["Trial on 14/03/2027", "Come on 2027-03-14"])
def test_a_date_written_as_eight_digits_is_refused_like_in_profile_text(message):
    assert request_rules.clean_note(message)[1].code == "contact_details"


def test_handles_are_only_checked_in_messages():
    assert text.clean_text("bio", "insta: coachben").error is None


# --- What a talent shares ------------------------------------------------------


@pytest.mark.parametrize("kind, value, saved", [
    ("email", "  ziad.h+scout@example.co.tn ", "ziad.h+scout@example.co.tn"),
    ("phone", "+216 20 123 456", "+216 20 123 456"),
    ("phone", "2012345", "2012345"),
    ("phone", "1" * 20, "1" * 20),
    ("link", "https://example.com/ziad?tab=clips", "https://example.com/ziad?tab=clips"),
    ("link", "Https://example.com", "https://example.com"),
    ("link", "https://example.com/" + "a" * 180, "https://example.com/" + "a" * 180),
    ("text", "Telegram: ziad_h, after 6 pm", "Telegram: ziad_h, after 6 pm"),
    ("text", "a" * 120, "a" * 120),
])
def test_a_good_contact_is_taken(kind, value, saved):
    assert request_rules.clean_contact(kind, value) == (saved, None)


@pytest.mark.parametrize("kind, value, code", [
    ("email", "", "required"), ("phone", "   ", "required"),
    ("email", "ziad", "invalid_email"), ("email", "ziad@localhost", "invalid_email"),
    ("email", "ziad h@example.com", "invalid_email"),
    ("email", "a@example.com, b@example.com", "invalid_email"),
    ("phone", "123456", "invalid_phone"), ("phone", "1" * 21, "invalid_phone"),
    ("phone", "20-123-456", "invalid_phone"), ("phone", "+++++++", "invalid_phone"),
    ("phone", "call me now", "invalid_phone"), ("phone", "٢٠١٢٣٤٥", "invalid_phone"),
    ("link", "http://example.com", "invalid_link"), ("link", "example.com", "invalid_link"),
    ("link", "javascript:alert(1)", "invalid_link"), ("link", "https://", "invalid_link"),
    ("link", "https://localhost/x", "invalid_link"),
    ("link", "https://exa mple.com", "invalid_link"),
    ("link", "https://bank.com@evil.example", "invalid_link"),
    ("link", "https://[oops", "invalid_link"),
    ("link", "https://example.com/" + "a" * 181, "too_long"),
    ("text", "a" * 121, "too_long"), ("text", "<b>x</b>", "html_characters"),
    ("text", "one\ntwo", "hidden_characters"), ("email", "a\u202e@example.com", "hidden_characters"),
])
def test_a_bad_contact_gives_a_problem_without_the_value(kind, value, code):
    saved, (found, message) = request_rules.clean_contact(kind, value)

    assert (saved, found) == (None, code)
    if value != "https://":  # the sentence itself names the scheme
        assert not value.strip() or value not in message


def test_the_kinds_and_slots_match_the_migration():
    sql = (MIGRATION.parent / "008_request_contacts.sql").read_text(encoding="utf-8")

    kinds = re.search(r"CHECK \(kind IN \(([^)]*)\)\)", sql).group(1)
    assert tuple(re.findall(r"'(\w+)'", kinds)) == request_rules.KINDS
    assert f"slot BETWEEN 1 AND {request_rules.MOST_CONTACTS}" in sql
    assert f"char_length(value) <= {text.FIELDS['contact_value'].max_length}" in sql
    assert f"char_length(value) <= {text.FIELDS['contact_text'].max_length}" in sql
