"""Age from a date of birth. Pure unit tests: no database. All dates are invented."""

from datetime import date, datetime, timedelta, timezone

import pytest

from app.services import auth
from app.talents import age
from app.talents.age import age_on, is_adult


# --- Whole years -----------------------------------------------------------


def test_age_is_whole_years():
    born = date(2000, 6, 15)

    assert age_on(born, date(2000, 6, 15)) == 0
    assert age_on(born, date(2001, 6, 14)) == 0
    assert age_on(born, date(2001, 6, 15)) == 1
    assert age_on(born, date(2025, 1, 1)) == 24
    assert age_on(born, date(2025, 6, 14)) == 24
    assert age_on(born, date(2025, 6, 15)) == 25


def test_the_birthday_is_the_day_a_person_turns_a_year_older():
    born = date(2012, 6, 15)

    assert age_on(born, date(2030, 6, 14)) == 17
    assert age_on(born, date(2030, 6, 15)) == 18
    assert age_on(born, date(2030, 6, 16)) == 18


def test_the_last_day_of_the_year_works():
    born = date(2000, 12, 31)

    assert age_on(born, date(2018, 12, 30)) == 17
    assert age_on(born, date(2018, 12, 31)) == 18


def test_the_first_day_of_the_year_works():
    born = date(2000, 1, 1)

    assert age_on(born, date(2017, 12, 31)) == 17
    assert age_on(born, date(2018, 1, 1)) == 18


def test_born_on_the_reference_day_is_zero():
    assert age_on(date(2030, 6, 15), date(2030, 6, 15)) == 0


# --- Adult -----------------------------------------------------------------


def test_adult_means_18_or_over():
    born = date(2012, 6, 15)

    assert not is_adult(born, date(2030, 6, 14))  # the day before the 18th birthday
    assert is_adult(born, date(2030, 6, 15))  # the 18th birthday itself
    assert is_adult(born, date(2030, 6, 16))
    assert is_adult(born, date(2060, 1, 1))


def test_a_child_is_not_an_adult():
    assert not is_adult(date(2020, 1, 1), date(2030, 1, 1))
    assert not is_adult(date(2030, 1, 1), date(2030, 1, 1))


def test_someone_born_after_the_reference_date_is_not_an_adult():
    assert is_adult(date(2031, 1, 1), date(2030, 1, 1)) is False


def test_asking_the_age_of_someone_born_later_is_an_error():
    with pytest.raises(ValueError):
        age_on(date(2031, 1, 1), date(2030, 1, 1))


# --- 29 February -----------------------------------------------------------


def test_someone_born_on_29_february_turns_a_year_older_on_1_march_in_other_years():
    born = date(2000, 2, 29)

    assert age_on(born, date(2018, 2, 28)) == 17
    assert age_on(born, date(2018, 3, 1)) == 18
    assert not is_adult(born, date(2018, 2, 28))
    assert is_adult(born, date(2018, 3, 1))


def test_a_leap_day_birthday_is_the_day_itself_in_a_leap_year():
    born = date(2000, 2, 29)

    assert age_on(born, date(2024, 2, 28)) == 23
    assert age_on(born, date(2024, 2, 29)) == 24


def test_a_leap_day_birth_in_a_later_leap_year():
    born = date(2012, 2, 29)

    assert not is_adult(born, date(2030, 2, 28))
    assert is_adult(born, date(2030, 3, 1))
    assert age_on(born, date(2032, 2, 28)) == 19
    assert age_on(born, date(2032, 2, 29)) == 20


def test_a_reference_date_on_29_february():
    born = date(2003, 2, 28)

    assert age_on(born, date(2024, 2, 29)) == 21
    assert age_on(date(2003, 3, 1), date(2024, 2, 29)) == 20


# --- It agrees with sign-up ------------------------------------------------


@pytest.mark.parametrize("born", [
    date(2012, 6, 14), date(2012, 6, 15), date(2012, 6, 16), date(2012, 2, 29),
    date(2000, 2, 29), date(1990, 1, 1), date(2030, 6, 15), date(2012, 12, 31), date(2013, 1, 1),
])
def test_it_gives_the_same_answer_as_sign_up(born):
    on = date(2030, 6, 15)

    adult_for_sign_up = auth.date_of_birth_problem(born, on) is None
    assert is_adult(born, on) == adult_for_sign_up


def test_the_adult_age_is_the_one_sign_up_uses():
    assert age.ADULT_AGE == auth.ADULT_AGE == 18


# --- Dates only, and the UTC day -------------------------------------------


@pytest.mark.parametrize("value", [
    datetime(2000, 6, 15), datetime(2000, 6, 15, 23, 59, tzinfo=timezone.utc),
    "2000-06-15", 20000615, None, 946684800.0,
])
def test_only_calendar_dates_are_accepted_as_the_birth_date(value):
    with pytest.raises(TypeError):
        age_on(value, date(2030, 6, 15))
    with pytest.raises(TypeError):
        is_adult(value, date(2030, 6, 15))


@pytest.mark.parametrize("value", [
    datetime(2030, 6, 15), datetime(2030, 6, 15, 23, 59, tzinfo=timezone(timedelta(hours=14))),
    "2030-06-15", 20300615,
])
def test_only_calendar_dates_are_accepted_as_the_reference(value):
    with pytest.raises(TypeError):
        age_on(date(2000, 6, 15), value)
    with pytest.raises(TypeError):
        is_adult(date(2000, 6, 15), value)


class FixedClock:
    """Stands in for datetime inside the accounts code: always this moment, in UTC."""

    asked = []

    def __init__(self, moment):
        self.moment = moment

    def now(self, tz=None):
        FixedClock.asked.append(tz)
        return self.moment.astimezone(tz)


def clock_at(monkeypatch, moment):
    FixedClock.asked = []
    monkeypatch.setattr(auth, "datetime", FixedClock(moment))


def test_today_is_the_utc_date(monkeypatch):
    # 23:30 on 15 June in UTC is already 16 June in zones far enough east. The
    # answer must stay 15 June wherever the server runs.
    clock_at(monkeypatch, datetime(2030, 6, 15, 23, 30, tzinfo=timezone.utc))

    assert age.today() == date(2030, 6, 15)
    assert FixedClock.asked == [timezone.utc]


def test_the_default_reference_is_today_in_utc(monkeypatch):
    born = date(2012, 6, 16)

    clock_at(monkeypatch, datetime(2030, 6, 15, 23, 59, tzinfo=timezone.utc))
    assert age_on(born) == 17
    assert not is_adult(born)

    clock_at(monkeypatch, datetime(2030, 6, 16, 0, 0, tzinfo=timezone.utc))
    assert age_on(born) == 18
    assert is_adult(born)


def test_the_clock_is_not_read_when_a_date_is_given(monkeypatch):
    def fail():
        raise AssertionError("The clock was read.")

    monkeypatch.setattr(auth, "today", fail)

    assert age_on(date(2000, 6, 15), date(2030, 6, 15)) == 30
    assert is_adult(date(2000, 6, 15), date(2030, 6, 15))


def test_the_real_clock_gives_a_utc_date():
    before = datetime.now(timezone.utc).date()
    got = age.today()
    after = datetime.now(timezone.utc).date()

    assert before <= got <= after
