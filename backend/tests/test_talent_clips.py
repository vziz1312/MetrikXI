"""Clip link rules. Pure unit tests: no database, and no link is ever opened."""

import re
from pathlib import Path

import pytest
from test_talents_schema import CLIPS_ACCEPTED, CLIPS_REFUSED

from app.talents import clips
from app.talents.clips import clean_clip_links, clean_clip_url

MIGRATION = Path(__file__).resolve().parents[1] / "db" / "migrations" / "002_talents.sql"


def ok(url):
    checked = clean_clip_url(url)
    assert checked.error is None, checked.error
    return checked.value


def error(url):
    checked = clean_clip_url(url)
    assert checked.value is None
    return checked.error


# --- The same lists the migration was tested with --------------------------


@pytest.mark.parametrize("url, platform", CLIPS_ACCEPTED)
def test_every_link_the_database_accepts_is_accepted_and_named(url, platform):
    assert ok(url).platform == platform


@pytest.mark.parametrize("url", CLIPS_REFUSED)
def test_every_link_the_database_refuses_is_refused(url):
    assert clean_clip_url(url).error is not None


def test_the_allowed_sites_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")
    alternation = re.search(r"\^https://\(www\\\.\|m\\\.\)\?\(([^)]*)\)", sql).group(1)
    hosts = {part.replace("\\.", ".") for part in alternation.split("|")}

    assert hosts == set(clips.PLATFORMS)


def test_the_limits_match_the_migration():
    sql = MIGRATION.read_text(encoding="utf-8")

    assert f"char_length(url) <= {clips.MAX_LENGTH}" in sql
    assert f"slot BETWEEN 1 AND {clips.MAX_LINKS}" in sql


# --- Accepted, and how a link is written down ------------------------------


def test_the_scheme_and_host_are_written_in_lower_case():
    assert ok("HTTPS://YouTube.COM/Watch?v=AbC").url == "https://youtube.com/Watch?v=AbC"


def test_the_path_and_query_keep_their_case():
    assert ok("https://vimeo.com/Channels/AbC?X=Y").url == "https://vimeo.com/Channels/AbC?X=Y"


def test_an_empty_path_becomes_a_slash():
    assert ok("https://youtube.com").url == "https://youtube.com/"
    assert ok("https://youtube.com?v=1").url == "https://youtube.com/?v=1"


def test_the_part_after_a_hash_is_dropped():
    assert ok("https://youtu.be/abc123#t=30").url == "https://youtu.be/abc123"
    assert ok("https://youtube.com#top").url == "https://youtube.com/"


def test_spaces_around_a_link_are_trimmed():
    assert ok("  https://youtu.be/abc123  \n").url == "https://youtu.be/abc123"


@pytest.mark.parametrize("url, platform", [
    ("https://www.youtube.com/watch?v=1", "youtube"),
    ("https://m.youtube.com/watch?v=1", "youtube"),
    ("https://youtu.be/1", "youtube"),
    ("https://www.instagram.com/reel/1/", "instagram"),
    ("https://m.instagram.com/p/1", "instagram"),
    ("https://www.tiktok.com/@ziad/video/1", "tiktok"),
    ("https://www.vimeo.com/1", "vimeo"),
])
def test_www_and_the_mobile_address_are_the_same_site(url, platform):
    assert ok(url).platform == platform


def test_percent_signs_are_allowed_after_the_host():
    assert ok("https://youtube.com/watch?v=1&t=1m%2030s").url.endswith("t=1m%2030s")


def test_a_link_of_exactly_300_characters_is_accepted():
    url = "https://youtube.com/" + "a" * 280

    assert len(url) == 300
    assert ok(url).url == url


# --- Refused: why ----------------------------------------------------------


@pytest.mark.parametrize("url, code", [
    ("http://www.youtube.com/watch?v=1", clips.NOT_HTTPS),
    ("HTTP://youtube.com/x", clips.NOT_HTTPS),
    ("ftp://youtube.com/x", clips.NOT_HTTPS),
    ("javascript:alert(1)", clips.NOT_HTTPS),
    ("javascript:alert(1)//https://youtube.com", clips.NOT_HTTPS),
    ("data:text/html,hello", clips.NOT_HTTPS),
    ("file:///etc/passwd", clips.NOT_HTTPS),
    ("mailto:ziad@example.com", clips.NOT_HTTPS),
    ("//youtube.com/x", clips.NOT_HTTPS),
    ("youtube.com/watch?v=1", clips.NOT_HTTPS),
    ("www.youtube.com/watch?v=1", clips.NOT_HTTPS),
    ("https:youtube.com/x", clips.INVALID_LINK),
    ("https:/youtube.com/x", clips.INVALID_LINK),
    ("https:///youtube.com/x", clips.INVALID_LINK),
])
def test_only_https_is_accepted(url, code):
    assert error(url) == code


LOOK_ALIKES = [
    "https://youtube.com.example.com/x",
    "https://www.youtube.com.example.com/x",
    "https://youtu.be.example.com/x",
    "https://example.com/youtube.com",
    "https://example.com/?u=https://youtube.com/x",
    "https://youtube.co/x",
    "https://youtube.com.au/x",
    "https://notyoutube.com/x",
    "https://xyoutube.com/x",
    "https://evil-youtube.com/x",
    "https://youtube-com.example.com/x",
    "https://wwwyoutube.com/x",
    "https://www.www.youtube.com/x",
    "https://m.m.youtube.com/x",
    "https://www.m.youtube.com/x",
    "https://sub.youtube.com/x",
    "https://music.youtube.com/x",
    "https://player.vimeo.com/x",
    "https://vm.tiktok.com/x",
    "https://youtube.com./x",  # a trailing dot is a different host name
    "https://instagram.com.evil.test/x",
    "https://tiktok.com.cn/x",
    "https://vimeo.co/x",
]


@pytest.mark.parametrize("url", LOOK_ALIKES)
def test_a_look_alike_host_is_refused(url):
    assert error(url) in {clips.SITE_NOT_ALLOWED, clips.INVALID_LINK}


@pytest.mark.parametrize("url", [
    "https://youtübe.com/x",  # a letter outside ASCII
    "https://yоutube.com/x",  # a Cyrillic "о"
    "https://xn--youtube-3ya.com/x",
    "https://%79outube.com/x",
    "https://youtube.com/ü",
    "https://youtube.com/‮txt",
])
def test_a_host_or_link_with_letters_outside_ascii_is_refused(url):
    assert clean_clip_url(url).error is not None


@pytest.mark.parametrize("url", [
    "https://user@youtube.com/x",
    "https://user:pass@youtube.com/x",
    "https://youtube.com@example.com/x",
    "https://example.com@youtube.com/x",
    "https://youtube.com:443/x",
    "https://youtube.com:8080/x",
    "https://youtube.com:@example.com/x",
    "https://youtube.com\\@example.com/x",
    "https://youtube.com\\x",
    "https://[::1]/x",
    "https://[::ffff:127.0.0.1]/x",
])
def test_user_info_ports_and_brackets_are_refused(url):
    assert error(url) == clips.INVALID_LINK


@pytest.mark.parametrize("url", [
    "https://127.0.0.1/x",
    "https://10.0.0.1/x",
    "https://192.168.0.1/x",
    "https://169.254.169.254/latest/meta-data",
    "https://0.0.0.0/x",
    "https://2130706433/x",  # 127.0.0.1 written as one number
    "https://0x7f.0.0.1/x",
    "https://0177.0.0.1/x",
    "https://localhost/x",
    "https://example.com/x",
    "https://facebook.com/x",
])
def test_ip_addresses_and_other_sites_are_refused(url):
    assert error(url) == clips.SITE_NOT_ALLOWED


@pytest.mark.parametrize("url", [
    "",
    "   ",
    "https://youtube.com/watch v=1",  # a space
    "https://you tube.com/x",
    "https://you\ttube.com/x",  # urlsplit would quietly delete these
    "https://you\ntube.com/x",
    "https://you\rtube.com/x",
    "https://youtube.com/x\x00",
    "https://youtube.com/x\x7f",
    "https://youtube.com/<script>",
    'https://youtube.com/"x"',
    "https://youtube.com/'x'",
    "https://youtube.com/x​",
])
def test_spaces_control_characters_and_quotes_are_refused(url):
    assert error(url) == clips.INVALID_LINK


def test_a_link_over_300_characters_is_refused():
    assert error("https://youtube.com/" + "a" * 281) == clips.TOO_LONG
    assert error("https://youtube.com/" + "a" * 5000) == clips.TOO_LONG


def test_a_link_that_grows_past_300_when_written_down_is_refused():
    url = "https://youtube.com?" + "a" * 280  # 300 now, 301 once the "/" is added

    assert len(url) == 300
    assert error(url) == clips.TOO_LONG


@pytest.mark.parametrize("value", [None, 5, 1.5, True, ["https://youtu.be/1"], b"https://youtu.be/1"])
def test_anything_but_text_is_refused(value):
    assert error(value) == clips.NOT_TEXT


def test_an_error_never_contains_the_link():
    secret = "https://secret-site.example/SECRET-PATH"

    for code in clips.MESSAGES:
        assert "SECRET" not in clips.message(code)
    assert error(secret) == clips.SITE_NOT_ALLOWED


def test_every_error_code_has_a_message():
    for code in (
        clips.NOT_A_LIST, clips.NOT_TEXT, clips.TOO_LONG, clips.INVALID_LINK, clips.NOT_HTTPS,
        clips.SITE_NOT_ALLOWED, clips.TOO_MANY,
    ):
        assert clips.message(code).endswith(".")
    assert clips.message(clips.SITE_NOT_ALLOWED) == (
        "Use a link from YouTube, Instagram, TikTok or Vimeo."
    )


def test_nothing_is_fetched(monkeypatch):
    import socket
    import urllib.request

    def refuse(*args, **kwargs):
        raise AssertionError("A clip link was opened.")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(urllib.request, "urlopen", refuse)

    clean_clip_links(["https://youtu.be/1", "https://vimeo.com/2", "https://example.com/3"])


# --- A list of links -------------------------------------------------------


def urls(checked):
    assert checked.error is None, checked.error
    return [clip.url for clip in checked.value]


def test_a_list_keeps_its_order_and_names_each_platform():
    checked = clean_clip_links(["https://vimeo.com/2", "https://youtu.be/1"])

    assert urls(checked) == ["https://vimeo.com/2", "https://youtu.be/1"]
    assert [clip.platform for clip in checked.value] == ["vimeo", "youtube"]


def test_an_empty_list_clears_the_clips():
    assert clean_clip_links([]) == ([], None)


def test_three_links_are_the_most():
    three = ["https://youtu.be/1", "https://youtu.be/2", "https://youtu.be/3"]

    assert urls(clean_clip_links(three)) == three
    assert clean_clip_links([*three, "https://youtu.be/4"]) == (None, clips.TOO_MANY)


def test_a_tuple_works_like_a_list():
    assert urls(clean_clip_links(("https://youtu.be/1",))) == ["https://youtu.be/1"]


def test_a_repeated_link_is_dropped_before_counting():
    checked = clean_clip_links([
        "https://youtu.be/1", "https://youtu.be/1", "https://youtu.be/2", "https://youtu.be/2",
        "https://youtu.be/3",
    ])

    assert urls(checked) == ["https://youtu.be/1", "https://youtu.be/2", "https://youtu.be/3"]


@pytest.mark.parametrize("second", [
    "https://youtube.com/watch?v=1",
    "https://www.youtube.com/watch?v=1",
    "https://m.youtube.com/watch?v=1",
    "HTTPS://YOUTUBE.COM/watch?v=1",
    "https://youtube.com/watch?v=1#t=30",
    "  https://youtube.com/watch?v=1  ",
])
def test_the_same_video_written_differently_is_one_clip(second):
    checked = clean_clip_links(["https://youtube.com/watch?v=1", second])

    assert urls(checked) == ["https://youtube.com/watch?v=1"]


def test_different_videos_on_one_site_are_different_clips():
    checked = clean_clip_links(["https://youtube.com/watch?v=1", "https://youtube.com/watch?v=2"])

    assert len(checked.value) == 2


def test_the_case_of_a_path_matters():
    checked = clean_clip_links(["https://youtu.be/AbC", "https://youtu.be/abc"])

    assert len(checked.value) == 2


def test_one_bad_link_refuses_the_whole_list():
    checked = clean_clip_links(["https://youtu.be/1", "https://example.com/2"])

    assert checked == (None, clips.SITE_NOT_ALLOWED)


@pytest.mark.parametrize("value", ["https://youtu.be/1", None, 5, {"a": "https://youtu.be/1"}])
def test_a_list_must_be_a_list(value):
    assert clean_clip_links(value) == (None, clips.NOT_A_LIST)


def test_a_huge_list_is_refused_before_any_link_is_read():
    assert clean_clip_links(["https://youtu.be/1"] * 1000) == (None, clips.TOO_MANY)
    assert clean_clip_links(["javascript:x"] * 1000) == (None, clips.TOO_MANY)


def test_a_list_with_something_other_than_text_is_refused():
    assert clean_clip_links(["https://youtu.be/1", 5]) == (None, clips.NOT_TEXT)
