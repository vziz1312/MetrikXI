"""Which address a request is counted under. No database is used."""

import pytest
from starlette.requests import Request

from app import database, settings
from app.security import client_ip


def request_from(peer, *forwarded):
    """A request that arrived from peer, with one X-Forwarded-For header per value."""
    headers = [(b"x-forwarded-for", value.encode()) for value in forwarded]
    return Request({"type": "http", "headers": headers, "client": (peer, 5000) if peer else None})


@pytest.fixture
def proxies(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "BACKEND", tmp_path)  # no .env here

    def trust(text):
        monkeypatch.setenv("TRUSTED_PROXIES", text)

    trust("")
    return trust


# --- Nobody is trusted: what the caller says about itself is ignored -------


def test_without_trusted_proxies_the_connection_is_the_address(proxies):
    assert client_ip(request_from("203.0.113.9")) == "203.0.113.9"


def test_a_forwarded_header_is_ignored_when_no_proxy_is_trusted(proxies):
    assert client_ip(request_from("203.0.113.9", "1.1.1.1")) == "203.0.113.9"


def test_a_forwarded_header_from_a_stranger_is_ignored_even_with_proxies_set(proxies):
    proxies("10.0.0.0/8")

    assert client_ip(request_from("203.0.113.9", "1.1.1.1")) == "203.0.113.9"


@pytest.mark.parametrize("peer", [None, "testclient", "", "not-an-address"])
def test_an_unreadable_connection_is_one_shared_address(proxies, peer):
    assert client_ip(request_from(peer, "1.1.1.1")) == "unknown"


# --- A trusted proxy: believed, but only as far as it goes -----------------


def test_the_address_a_trusted_proxy_saw_is_used(proxies):
    proxies("10.0.0.1")

    assert client_ip(request_from("10.0.0.1", "198.51.100.7")) == "198.51.100.7"


def test_a_trusted_proxy_without_a_header_stands_for_itself(proxies):
    proxies("10.0.0.1")

    assert client_ip(request_from("10.0.0.1")) == "10.0.0.1"


def test_what_the_caller_put_on_the_left_is_ignored(proxies):
    proxies("10.0.0.1")
    # The caller sent "1.1.1.1"; the proxy added the address it really saw.
    assert client_ip(request_from("10.0.0.1", "1.1.1.1, 198.51.100.7")) == "198.51.100.7"


def test_a_chain_of_trusted_proxies_is_walked_from_the_right(proxies):
    proxies("10.0.0.0/8, 192.168.0.0/16")

    forwarded = "1.1.1.1, 198.51.100.7, 192.168.5.5"
    assert client_ip(request_from("10.0.0.1", forwarded)) == "198.51.100.7"


def test_several_header_lines_count_as_one_list(proxies):
    proxies("10.0.0.1")

    assert client_ip(request_from("10.0.0.1", "1.1.1.1", "198.51.100.7")) == "198.51.100.7"


@pytest.mark.parametrize("forwarded", ["", "   ", "garbage", "198.51.100.7, garbage", "1.1.1.1,"])
def test_a_broken_header_falls_back_to_the_proxy_never_to_a_guess(proxies, forwarded):
    proxies("10.0.0.1")

    assert client_ip(request_from("10.0.0.1", forwarded)) == "10.0.0.1"


def test_a_header_made_only_of_our_own_proxies_gives_the_leftmost(proxies):
    proxies("10.0.0.0/8")

    assert client_ip(request_from("10.0.0.1", "10.0.0.3, 10.0.0.2")) == "10.0.0.3"


# --- IPv6 ------------------------------------------------------------------


def test_one_ipv6_network_is_one_caller(proxies):
    first = client_ip(request_from("2001:db8:1:2:aaaa:bbbb:cccc:dddd"))
    second = client_ip(request_from("2001:db8:1:2:1111:2222:3333:4444"))
    other = client_ip(request_from("2001:db8:1:3::1"))

    assert first == second == "2001:db8:1:2::/64"
    assert other == "2001:db8:1:3::/64"


def test_an_ipv4_address_inside_ipv6_is_the_ipv4_address(proxies):
    assert client_ip(request_from("::ffff:203.0.113.9")) == "203.0.113.9"


def test_forwarded_ipv6_addresses_are_grouped_too(proxies):
    proxies("10.0.0.1")

    assert client_ip(request_from("10.0.0.1", "2001:db8:9:9::5")) == "2001:db8:9:9::/64"


# --- The setting -----------------------------------------------------------


def test_the_setting_takes_addresses_and_networks_and_ignores_blanks(proxies):
    proxies(" 10.0.0.1 , 192.168.0.0/16,, ::1 ")

    assert [str(n) for n in settings.trusted_proxies()] == [
        "10.0.0.1/32", "192.168.0.0/16", "::1/128"]


def test_the_default_trusts_nobody(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "BACKEND", tmp_path)
    monkeypatch.delenv("TRUSTED_PROXIES", raising=False)

    assert settings.trusted_proxies() == []


@pytest.mark.parametrize("text", ["nonsense", "10.0.0.1, 10.0.0.999", "10.0.0.0/33", "*"])
def test_a_bad_entry_is_an_error_not_a_guess(proxies, text):
    proxies(text)

    with pytest.raises(ValueError, match="TRUSTED_PROXIES"):
        settings.trusted_proxies()
