"""Account rules that need no database. Every person and address here is invented."""

from datetime import date, timedelta

import pytest

from app import database, settings
from app.services import auth


@pytest.mark.parametrize("raw, expected", [
    ("ana@example.com", "ana@example.com"),
    ("  Ana@Example.COM \n", "ana@example.com"),
    ("ａｎａ@example.com", "ana@example.com"),  # full-width letters
])
def test_an_email_has_one_spelling(raw, expected):
    assert auth.normalize_email(raw) == expected


@pytest.mark.parametrize("email", [
    "ana@example.com",
    "ana.b+scouting@example.co.uk",
    "a_b-c@sub.example.org",
    "x@a-b.io",
])
def test_ordinary_addresses_are_valid(email):
    assert auth.is_valid_email(email)


@pytest.mark.parametrize("email", [
    "",
    "ana",
    "ana@",
    "@example.com",
    "ana@example",  # no dot
    "ana@@example.com",
    "ana @example.com",
    "ana@exa mple.com",
    "ana@example..com",
    "ana@-example.com",
    "ana@example.com-",
    "añá@example.com",  # not plain letters
    "ana@exämple.com",
    "ana@example.com\x00",
    "a" * 250 + "@example.com",  # over 254 characters
])
def test_anything_else_is_not_an_address(email):
    assert not auth.is_valid_email(email)


@pytest.mark.parametrize("born, on, years", [
    (date(2000, 6, 15), date(2030, 6, 15), 30),  # the birthday itself
    (date(2000, 6, 15), date(2030, 6, 14), 29),  # the day before
    (date(2000, 6, 15), date(2030, 6, 16), 30),
    (date(2000, 12, 31), date(2030, 1, 1), 29),
    (date(2012, 2, 29), date(2030, 2, 28), 17),  # a leap-day birthday comes on 1 March
    (date(2012, 2, 29), date(2030, 3, 1), 18),
    (date(2012, 2, 29), date(2032, 2, 29), 20),
])
def test_age_in_whole_years(born, on, years):
    assert auth.age_on(born, on) == years


TODAY = date(2030, 6, 15)


@pytest.mark.parametrize("born, allowed", [
    (date(2012, 6, 15), True),  # 18 today
    (date(2012, 6, 14), True),
    (date(2012, 6, 16), False),  # 18 tomorrow
    (date(2013, 6, 15), False),
    (date(2012, 2, 29), True),  # 18 since 1 March
    (date(2012, 3, 1), True),
    (date(1990, 1, 1), True),
    (date(1910, 6, 15), True),  # 120 today
    (date(1910, 6, 14), True),
    (date(1909, 6, 15), False),  # 121
    (TODAY + timedelta(days=1), False),  # not born yet
    (date(2030, 12, 31), False),
])
def test_only_adults_with_a_believable_date_can_sign_up(born, allowed):
    assert (auth.date_of_birth_problem(born, TODAY) is None) is allowed


def test_the_messages_name_the_rule_and_not_the_date():
    for born in (date(2015, 1, 1), date(2031, 1, 1), date(1800, 1, 1)):
        message = auth.date_of_birth_problem(born, TODAY)
        assert str(born.year) not in message


def test_someone_under_18_is_told_the_rule():
    message = auth.date_of_birth_problem(date(2015, 1, 1), TODAY)
    assert message == "You must be 18 or over to use MetrikXI."


def test_session_tokens_are_long_unique_and_safe_in_a_cookie():
    tokens = {auth.new_session_token() for _ in range(200)}

    assert len(tokens) == 200
    for token in tokens:
        assert len(token) >= 43  # 32 random bytes
        assert token.replace("-", "").replace("_", "").isalnum()


def test_the_stored_hash_of_a_token_is_not_the_token():
    token = auth.new_session_token()
    stored = auth.hash_token(token)

    assert len(stored) == 32
    assert stored == auth.hash_token(token)
    assert stored != auth.hash_token(token + "x")
    assert token.encode() not in stored


def test_the_session_limits():
    assert auth.IDLE_LIMIT == timedelta(days=7)
    assert auth.ABSOLUTE_LIMIT == timedelta(days=30)


# --- Settings --------------------------------------------------------------


def test_the_default_origin_is_the_angular_dev_server(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "BACKEND", tmp_path)  # no .env here
    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)

    assert settings.allowed_origins() == {"http://localhost:4200", "http://127.0.0.1:4200"}


def test_origins_can_be_set(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "BACKEND", tmp_path)
    monkeypatch.setenv("ALLOWED_ORIGINS", " https://metrikxi.example , https://www.metrikxi.example,")

    assert settings.allowed_origins() == {
        "https://metrikxi.example", "https://www.metrikxi.example"
    }


@pytest.mark.parametrize("value, secure", [
    (None, True),  # safe unless told otherwise
    ("true", True),
    ("anything else", True),
    ("false", False),
    ("FALSE", False),
    ("0", False),
])
def test_the_cookie_is_secure_unless_switched_off(monkeypatch, tmp_path, value, secure):
    monkeypatch.setattr(database, "BACKEND", tmp_path)
    if value is None:
        monkeypatch.delenv("COOKIE_SECURE", raising=False)
    else:
        monkeypatch.setenv("COOKIE_SECURE", value)

    assert settings.cookie_secure() is secure


def test_settings_can_come_from_the_env_file(monkeypatch, tmp_path):
    (tmp_path / ".env").write_text("POSTGRES_PASSWORD=x\nCOOKIE_SECURE=false\n", encoding="utf-8")
    monkeypatch.setattr(database, "BACKEND", tmp_path)
    monkeypatch.delenv("COOKIE_SECURE", raising=False)

    assert settings.cookie_secure() is False
