"""Text rules for talent profiles. Pure unit tests: no database. Everyone here is invented."""

import re
from pathlib import Path

import pytest

from app.talents import text
from app.talents.text import clean_text, has_contact_details

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "002_talents.sql"
CONTACT_FIELDS = ["display_name", "current_club", "bio"]
SINGLE_LINE = ["display_name", "city", "current_club"]
ALL_FIELDS = list(text.FIELDS)


def ok(field, value):
    checked = clean_text(field, value)
    assert checked.error is None, checked.error
    return checked.value


def error(field, value):
    checked = clean_text(field, value)
    assert checked.value is None
    return checked.error


# --- Trimming, joining and empty values ------------------------------------


@pytest.mark.parametrize("field", ALL_FIELDS)
def test_text_is_trimmed(field):
    assert ok(field, "  Ziad H.  ") == "Ziad H."


@pytest.mark.parametrize("field", SINGLE_LINE)
def test_runs_of_spaces_become_one_space(field):
    assert ok(field, "Ziad     H.") == "Ziad H."


def test_other_kinds_of_space_become_a_plain_space():
    assert ok("display_name", "Ziad H. Tunis") == "Ziad H. Tunis"


def test_accents_are_kept_and_written_in_one_standard_way():
    combined = "Zíad"  # i followed by a combining accent
    assert ok("display_name", combined) == "Zíad"  # the single accented letter


@pytest.mark.parametrize("field", ALL_FIELDS)
@pytest.mark.parametrize("empty", ["", "   ", "   "])
def test_empty_text_clears_the_field(field, empty):
    checked = clean_text(field, empty)

    assert checked == (None, None)


@pytest.mark.parametrize("field", ALL_FIELDS)
def test_none_clears_the_field(field):
    assert clean_text(field, None) == (None, None)


@pytest.mark.parametrize("blank", ["\n", "\n\n\n", " \n \n "])
def test_a_bio_of_only_line_breaks_is_empty(blank):
    assert clean_text("bio", blank) == (None, None)


@pytest.mark.parametrize("field", ALL_FIELDS)
@pytest.mark.parametrize("value", [5, 1.5, True, ["Ziad"], {"a": 1}, b"Ziad"])
def test_anything_but_text_is_refused(field, value):
    assert error(field, value) == text.NOT_TEXT


# --- Length ----------------------------------------------------------------


@pytest.mark.parametrize("field, limit", [
    ("display_name", 80), ("city", 80), ("current_club", 80), ("bio", 500), ("report_note", 300),
])
def test_the_length_cap_is_exact(field, limit):
    assert len(ok(field, "a" * limit)) == limit
    assert error(field, "a" * (limit + 1)) == text.TOO_LONG


def test_length_is_counted_after_trimming_and_joining_spaces():
    padded = " " + "a" * 40 + " " * 50 + "b" * 39 + " "  # 40 + 1 space + 39 = 80 once joined

    assert len(ok("display_name", padded)) == 80


def test_length_counts_characters_not_bytes():
    assert ok("display_name", "é" * 80) == "é" * 80
    assert ok("display_name", "ز" * 80) == "ز" * 80
    assert error("display_name", "é" * 81) == text.TOO_LONG


@pytest.mark.parametrize("field", ALL_FIELDS)
def test_a_huge_value_is_refused_at_once(field):
    assert error(field, "a" * 1_000_000) == text.TOO_LONG


def test_the_caps_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")
    patterns = {
        "display_name": r"char_length\(btrim\(display_name\)\) BETWEEN 1 AND (\d+)",
        "city": r"char_length\(btrim\(city\)\) BETWEEN 1 AND (\d+)",
        "current_club": r"char_length\(btrim\(current_club\)\) BETWEEN 1 AND (\d+)",
        "bio": r"char_length\(bio\) BETWEEN 1 AND (\d+)",
        "report_note": r"char_length\(note\) BETWEEN 1 AND (\d+)",
    }

    for field, pattern in patterns.items():
        found = re.search(pattern, sql)
        assert found, field
        assert text.FIELDS[field].max_length == int(found.group(1)), field


# --- Control and hidden characters, line breaks ----------------------------

CONTROL = ["\t", "\n", "\r", "\x00", "\x07", "\x1b", "\x7f", "\x85", " ", " "]
HIDDEN = ["​", "⁠", "﻿", "­", "‎", "‏", "‮", "⁦", "؜"]


@pytest.mark.parametrize("field", SINGLE_LINE)
@pytest.mark.parametrize("character", CONTROL + HIDDEN)
def test_no_control_or_hidden_characters_in_a_single_line_field(field, character):
    assert error(field, f"Zi{character}ad") == text.HIDDEN_CHARACTERS


@pytest.mark.parametrize("field", ["bio", "report_note"])
@pytest.mark.parametrize("character", [c for c in CONTROL + HIDDEN if c != "\n"])
def test_no_control_or_hidden_characters_in_a_long_field(field, character):
    assert error(field, f"Left foot{character}winger") == text.HIDDEN_CHARACTERS


@pytest.mark.parametrize("field", SINGLE_LINE)
def test_a_single_line_field_refuses_a_line_break_even_at_the_edges(field):
    assert error(field, "Ziad\n") == text.HIDDEN_CHARACTERS
    assert error(field, "\nZiad") == text.HIDDEN_CHARACTERS


@pytest.mark.parametrize("field", ["bio", "report_note"])
def test_a_long_field_keeps_line_breaks(field):
    assert ok(field, "Left winger.\nLikes to cut inside.") == "Left winger.\nLikes to cut inside."


def test_windows_line_breaks_become_plain_ones():
    assert ok("bio", "One.\r\nTwo.") == "One.\nTwo."


def test_a_lone_carriage_return_is_refused():
    assert error("bio", "One.\rTwo.") == text.HIDDEN_CHARACTERS


def test_long_runs_of_line_breaks_are_shortened_and_edges_trimmed():
    assert ok("bio", "One.\n\n\n\n\nTwo.") == "One.\n\nTwo."
    assert ok("bio", "\n\nOne. \n  Two.\n\n") == "One.\nTwo."


@pytest.mark.parametrize("field", ALL_FIELDS)
def test_the_joiners_that_real_scripts_need_are_allowed(field):
    persian = "می‌خواهم"  # uses a zero-width non-joiner

    assert ok(field, persian) == persian


def test_arabic_and_other_scripts_are_fine():
    assert ok("display_name", "زياد الهمامي") == "زياد الهمامي"
    assert ok("current_club", "Étoile du Sahel") == "Étoile du Sahel"
    assert ok("city", "Gabès") == "Gabès"


# --- HTML ------------------------------------------------------------------


@pytest.mark.parametrize("field", ALL_FIELDS)
@pytest.mark.parametrize("bad", ["<b>Ziad</b>", "a < b", "a > b", "<", ">", "<script>x</script>",
                                 "Ziad<", "<img src=x onerror=1>"])
def test_angle_brackets_are_refused(field, bad):
    assert error(field, bad) == text.HTML_CHARACTERS


@pytest.mark.parametrize("field", ALL_FIELDS)
def test_other_signs_are_allowed(field):
    assert ok(field, "Ziad & Co. - 'ten' (10) \"captain\"; a=b") is not None


def test_html_is_reported_before_length():
    assert error("display_name", "<" + "a" * 1000) == text.HTML_CHARACTERS


# --- Contact details: refused ----------------------------------------------

EMAILS = [
    "ziad@example.com", "Ziad.H+scout@Mail.Example.co.uk", "write to ziad@example.com please",
    "ziad_h@sub.example.org", "ｚｉａｄ＠ｅｘａｍｐｌｅ．ｃｏｍ",  # full-width letters
]
LINKS = [
    "https://example.com", "http://example.com/x", "HTTPS://EXAMPLE.COM", "ftp://example.com",
    "www.example.com", "example.com", "Example.COM", "instagram.com/ziad", "my site: ziad.tn",
    "wa.me/21620123456", "t.me/ziad", "bit.ly/abc123", "see youtube.com/watch?v=abc",
]
NUMBERS = [
    "20123456", "20 123 456", "20-123-456", "20.123.456", "+216 20 123 456",
    "call (216) 20 123 456", "٢٠١٢٣٤٥٦",  # Arabic-Indic digits
    "２０１２３４５６",  # full-width digits
    "20  123  456",  # two spaces still count as one gap
    "1234567890123",
    "2026-12-06", "06.12.2026", "born 2005.06.15",  # a date of birth is private
    "Number: 20123456.", "ab20123456cd",
    # Gap 1: a dash with spaces round it, and the other separators, are still one gap.
    "+216 20 - 123 - 456", "+216 (20) 123-456", "20 / 123 / 456", "20 -- 123 -- 456",
    "(+216) 20.123.456", "20 – 123 – 456",
    # Gap 2: dates written with slashes.
    "06/12/2026", "2026/12/06", "born 06/12/2005 in Sfax",
    # A season is taken out, but nothing hides behind it.
    "2019-2024 20123456", "20123456 2019-2024", "12019-2024", "2019-20245",
    "1949-2024", "2024-2101", "2019/2024", "2019--2024", "2019 2024",
    "2012-2013-2014-2015", "2019-2024-12", "98-2019-2024",
]


@pytest.mark.parametrize("field", CONTACT_FIELDS)
@pytest.mark.parametrize("value", EMAILS + LINKS + NUMBERS)
def test_contact_details_are_refused(field, value):
    assert error(field, value) == text.CONTACT_DETAILS


@pytest.mark.parametrize("value", EMAILS + LINKS + NUMBERS)
def test_has_contact_details_says_yes(value):
    assert has_contact_details(value)


def test_the_contact_message_is_exact():
    assert text.message("bio", text.CONTACT_DETAILS) == "Do not put contact details in your profile."


def test_contact_details_are_found_in_a_longer_bio():
    bio = "Left winger from Sfax.\nLikes to cut inside.\nReach me on 20 123 456 any time."

    assert error("bio", bio) == text.CONTACT_DETAILS


# --- Contact details: allowed (the other side) -----------------------------

ALLOWED_TEXT = [
    "180 cm 75 kg 19",  # the case that must pass
    "Height 180cm, 75kg, age 19",
    "Scored 12 goals in 25 games",
    "Born in 2005",
    "Number 10",
    "Won 3-2 on Sunday",
    "2024",
    "1234567",  # seven digits
    "12 34 56 7",  # seven digits with gaps
    "12.3456.7",
    "20 123 abc 456",  # letters end a run
    "5 goals, 3 assists, 2 cards, 1 red, 8 wins",  # commas end a run
    "Age 19 | 180 cm | 75 kg | 10 goals",
    "Ziad H.",
    "Sfax U21",
    "AS Sfax U21",
    "Étoile du Sahel",
    "e-mail me in the app",  # the word, not an address
    "I play at 4.30 pm on Sundays",
    "Big fan of Mr. Smith.Fast feet.",  # no ending that makes a link
    "Fast. Strong. Left foot.",
    "Plays for FC.Sfax",  # "FC.Sfax": no common ending after the dot
    "version 2.0 of my game",
    "my goal.community helps",  # "community" is not an ending we know
    # Gap 3: a season is not a number.
    "AS Sfax 2019-2024",
    "AS Sfax 2019 - 2024",
    "AS Sfax 2019–2024",  # an en dash
    "Tunis 1950-1999",
    "Sfax 2000-2100",
    "Sfax 2024-2019",
    "Sfax 2019-2024, Tunis 2024-2026",
    "Sfax 2019-2024 12 goals",
    "Sfax 2019-2024 (12 goals)",
    "2019-24",
    "Sfax (2019-2024) and Tunis (2024-2026)",
    "ab2019-2024cd",
]


@pytest.mark.parametrize("field", CONTACT_FIELDS)
@pytest.mark.parametrize("value", ALLOWED_TEXT)
def test_short_numbers_and_plain_words_are_allowed(field, value):
    assert ok(field, value) == value


@pytest.mark.parametrize("value", ALLOWED_TEXT)
def test_has_contact_details_says_no(value):
    assert not has_contact_details(value)


def test_eight_digits_is_the_edge():
    assert ok("bio", "1234567") == "1234567"
    assert error("bio", "12345678") == text.CONTACT_DETAILS
    assert ok("bio", "1 2 3 4 5 6 7") == "1 2 3 4 5 6 7"
    assert error("bio", "1 2 3 4 5 6 7 8") == text.CONTACT_DETAILS


def test_a_run_of_separators_between_digits_is_one_gap():  # gap 1
    for number in ["20-123-456", "20 - 123 - 456", "+216 20 - 123 - 456", "20 / 123 / 456",
                   "20 (123) 456", "20.-.123.-.456"]:
        assert error("bio", number) == text.CONTACT_DETAILS, number


def test_a_comma_or_a_letter_ends_a_run():
    assert ok("bio", "20, 123, 456") == "20, 123, 456"
    assert ok("bio", "20 123 abc 456") == "20 123 abc 456"
    assert ok("bio", "180 cm 75 kg 19") == "180 cm 75 kg 19"


def test_a_date_with_slashes_is_refused_like_one_with_dashes():  # gap 2
    for date_text in ["06/12/2026", "2026/12/06", "06-12-2026", "06.12.2026", "2026-12-06"]:
        assert error("bio", date_text) == text.CONTACT_DETAILS, date_text


def test_a_date_without_leading_zeros_is_under_the_threshold():
    # Known limit of an 8-digit rule: "6/12/2005" has 7 digits, "6/1/2005" has 6.
    assert ok("bio", "born 6/12/2005") == "born 6/12/2005"
    assert ok("bio", "born 6/1/2005") == "born 6/1/2005"


def test_a_season_range_is_not_a_phone_number():  # gap 3
    assert ok("bio", "AS Sfax 2019-2024") == "AS Sfax 2019-2024"
    assert ok("bio", "AS Sfax 2019 - 2024") == "AS Sfax 2019 - 2024"


def test_the_year_range_runs_from_1950_to_2100():
    assert ok("bio", "1950-2100") == "1950-2100"
    assert error("bio", "1949-2100") == text.CONTACT_DETAILS
    assert error("bio", "1950-2101") == text.CONTACT_DETAILS


def test_a_season_is_taken_out_but_the_numbers_beside_it_still_count():
    assert error("bio", "20123456 AS Sfax 2019-2024") == text.CONTACT_DETAILS
    assert ok("bio", "AS Sfax 2019-2024 and 5 goals 3 assists") is not None
    assert error("bio", "2019-2024 1234 5678") == text.CONTACT_DETAILS


@pytest.mark.parametrize("field", ["city", "report_note"])
def test_fields_without_the_contact_check_accept_them(field):
    assert ok(field, "ziad@example.com 20123456 https://example.com") is not None


# --- Never echo the input --------------------------------------------------

SECRET = "SECRET-WORD"


@pytest.mark.parametrize("field", ALL_FIELDS)
@pytest.mark.parametrize("value", [
    f"{SECRET}<b>", f"{SECRET}\x07", f"{SECRET}@example.com", f"{SECRET} 20123456",
    f"{SECRET} https://example.com", SECRET * 200, [SECRET],
])
def test_an_error_never_contains_what_was_sent(field, value):
    checked = clean_text(field, value)

    if checked.error is None:  # this field accepts it: nothing to check
        return
    assert checked.value is None
    assert SECRET not in checked.error
    assert SECRET not in text.message(field, checked.error)


@pytest.mark.parametrize("field", ALL_FIELDS)
@pytest.mark.parametrize("code", [
    text.NOT_TEXT, text.TOO_LONG, text.HIDDEN_CHARACTERS, text.HTML_CHARACTERS,
    text.CONTACT_DETAILS,
])
def test_every_error_code_has_a_message(field, code):
    assert text.message(field, code).endswith(".")


def test_messages_say_what_to_do():
    assert text.message("display_name", text.TOO_LONG) == "Use 80 characters or fewer."
    assert text.message("bio", text.TOO_LONG) == "Use 500 characters or fewer."
    assert text.message("city", text.HIDDEN_CHARACTERS) == "Remove line breaks and hidden characters."
    assert text.message("bio", text.HIDDEN_CHARACTERS) == "Remove hidden characters."
    assert text.message("bio", text.HTML_CHARACTERS) == "Do not use < or >."
    assert text.message("bio", text.NOT_TEXT) == "Enter text."


def test_a_checked_result_says_whether_it_is_fine():
    assert clean_text("city", "Sfax").ok
    assert not clean_text("city", "<").ok
