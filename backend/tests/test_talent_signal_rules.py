"""Signal rules and the clip-list checker. Pure unit tests: no database."""

from datetime import date

import pytest

from app.talents import clips, signal_rules
from app.talents.signal_rules import clean_available_from, clean_play_areas

TODAY = date(2030, 6, 15)


def test_the_areas_are_these_in_this_order():
    assert signal_rules.AREAS == ("city", "country", "region", "europe", "gulf")


def test_no_areas_is_an_empty_list():
    assert clean_play_areas([]) == ([], None)


def test_areas_are_stored_in_the_fixed_order_and_deduped():
    assert clean_play_areas(["gulf", "city", "gulf", "region", "city"]) == (
        ["city", "region", "gulf"], None)


def test_all_five_are_fine():
    assert clean_play_areas(list(reversed(signal_rules.AREAS))).value == list(signal_rules.AREAS)


@pytest.mark.parametrize("value", ["africa", "City", " city", "city ", "", "world", "asia"])
def test_an_unknown_area_is_refused(value):
    assert clean_play_areas([value]) == (None, signal_rules.UNKNOWN_AREA)


@pytest.mark.parametrize("value", [None, 5, True, ["city"], {"a": 1}, b"city"])
def test_an_area_must_be_text(value):
    assert clean_play_areas([value]) == (None, signal_rules.NOT_TEXT)


@pytest.mark.parametrize("value", ["city", None, 5, {"city": 1}])
def test_the_areas_must_be_a_list(value):
    assert clean_play_areas(value) == (None, signal_rules.NOT_A_LIST)


def test_one_bad_area_refuses_the_lot():
    assert clean_play_areas(["city", "mars"]).error == signal_rules.UNKNOWN_AREA


def test_no_month_means_not_set():
    assert clean_available_from(None, TODAY) == (None, None)


@pytest.mark.parametrize("text, first", [
    ("2030-06", date(2030, 6, 1)), ("2030-06-01", date(2030, 6, 1)),
    ("2030-07", date(2030, 7, 1)), ("2031-01", date(2031, 1, 1)), ("2030-12", date(2030, 12, 1)),
    ("2033-06", date(2033, 6, 1)), ("2033-06-01", date(2033, 6, 1)),
])
def test_this_month_and_up_to_36_months_ahead_are_fine(text, first):
    assert clean_available_from(text, TODAY) == (first, None)


@pytest.mark.parametrize("text", ["2030-05", "2030-05-01", "2029-12", "2000-01", "0001-01"])
def test_an_earlier_month_is_refused(text):
    assert clean_available_from(text, TODAY) == (None, signal_rules.MONTH_IN_PAST)


@pytest.mark.parametrize("text", ["2033-07", "2033-07-01", "2034-01", "2100-01", "9999-12"])
def test_more_than_36_months_ahead_is_refused(text):
    assert clean_available_from(text, TODAY) == (None, signal_rules.MONTH_TOO_FAR)


def test_the_window_moves_with_today():
    assert clean_available_from("2033-01", date(2030, 1, 31)).ok
    assert clean_available_from("2033-02", date(2030, 1, 31)).error == signal_rules.MONTH_TOO_FAR
    assert clean_available_from("2030-01", date(2030, 1, 31)).ok  # the 31st is still January
    assert clean_available_from("2029-12", date(2030, 1, 1)).error == signal_rules.MONTH_IN_PAST


@pytest.mark.parametrize("text", [
    "", "2030", "2030-6", "2030-13", "2030-00", "2030-06-02", "2030-06-15", "2030-06-00",
    "06-2030", "2030/06", "2030-06-01T00:00", " 2030-06", "2030-06 ", "2030-06\n", "June 2030",
    "٢٠٣٠-٠٦", "2030-٠٦", "２０３０-０６", "20300-06", "0000-01", "-2030-06",
])
def test_a_month_must_be_year_dash_month(text):
    assert clean_available_from(text, TODAY) == (None, signal_rules.NOT_A_MONTH)


@pytest.mark.parametrize("value", [5, 2030.06, True, False, ["2030-06"], date(2030, 6, 1), b"2030-06"])
def test_a_month_must_be_text(value):
    assert clean_available_from(value, TODAY) == (None, signal_rules.NOT_A_MONTH)


def test_every_code_has_a_plain_sentence_and_never_the_input():
    for code in (signal_rules.NOT_A_LIST, signal_rules.NOT_TEXT, signal_rules.UNKNOWN_AREA,
                 signal_rules.NOT_A_MONTH, signal_rules.MONTH_IN_PAST, signal_rules.MONTH_TOO_FAR):
        assert signal_rules.message(code).endswith(".")


# --- check_clip_links: the same rules, with the place of every bad link ----------------

YT1, YT2, VIM, IG = ("https://youtu.be/aaa", "https://www.youtube.com/watch?v=bbb",
                     "https://vimeo.com/123", "https://www.instagram.com/p/abc/")


def test_no_links_is_fine():
    assert clips.check_clip_links([]) == ([], [])


def test_the_order_given_is_kept():
    links, problems = clips.check_clip_links([VIM, YT1, IG])

    assert problems == []
    assert [c.url for c in links] == [VIM, YT1, IG]
    assert [c.platform for c in links] == ["vimeo", "youtube", "instagram"]


def test_a_repeat_is_dropped_before_the_count():
    links, problems = clips.check_clip_links([YT1, YT1, "https://www.youtu.be/aaa", VIM, IG])

    assert problems == [] and [c.url for c in links] == [YT1, VIM, IG]


def test_a_fourth_different_link_is_too_many_for_the_whole_list():
    assert clips.check_clip_links([YT1, YT2, VIM, IG]) == (
        None, [clips.ClipProblem(None, clips.TOO_MANY)])


def test_every_bad_link_is_named_by_its_place():
    links, problems = clips.check_clip_links([
        YT1, "http://youtu.be/a", "https://evil.test/x", "https://youtube.com.evil.test/x", "https://youtu.be/a b", 5,
    ])

    assert links is None
    assert problems == [
        clips.ClipProblem(1, clips.NOT_HTTPS), clips.ClipProblem(2, clips.SITE_NOT_ALLOWED),
        clips.ClipProblem(3, clips.SITE_NOT_ALLOWED), clips.ClipProblem(4, clips.INVALID_LINK),
        clips.ClipProblem(5, clips.NOT_TEXT),
    ]


def test_a_bad_link_wins_over_the_count():
    _, problems = clips.check_clip_links([YT1, YT2, VIM, IG, "https://youtu.be/a b"])

    assert problems == [clips.ClipProblem(4, clips.INVALID_LINK)]


def test_the_places_are_those_given_not_those_after_dropping_repeats():
    _, problems = clips.check_clip_links([YT1, YT1, "https://youtu.be/a b"])

    assert problems == [clips.ClipProblem(2, clips.INVALID_LINK)]


@pytest.mark.parametrize("value", ["https://youtu.be/a", None, 5, {"a": YT1}])
def test_the_list_must_be_a_list(value):
    assert clips.check_clip_links(value) == (None, [clips.ClipProblem(None, clips.NOT_A_LIST)])


def test_a_huge_list_is_stopped_before_any_work():
    assert clips.check_clip_links([YT1] * 31) == (None, [clips.ClipProblem(None, clips.TOO_MANY)])


def test_it_agrees_with_clean_clip_links_on_good_lists():
    for urls in ([], [YT1], [YT1, VIM, IG], [YT1, YT1, VIM]):
        assert clips.check_clip_links(urls)[0] == clips.clean_clip_links(urls).value
