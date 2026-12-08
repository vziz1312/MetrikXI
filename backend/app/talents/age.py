"""Age from the private date of birth. Pure: no database, no web code.

The date of birth is never kept on a profile and never returned. Age is worked
out when it is needed, from the date held in accounts.users.

It reuses the accounts rule (whole years; someone born on 29 February turns a
year older on 1 March), so a profile can never disagree with sign-up about who
is an adult.

Both dates are plain calendar dates with no time and no time zone. "Today" is
the UTC date, the same one sign-up uses, so the answer does not depend on where
the server runs.
"""

from datetime import date, datetime

from app.services import auth

ADULT_AGE = auth.ADULT_AGE


def today():
    """The current date in UTC."""
    return auth.today()


def _plain_date(value):
    # A datetime is a date too, but comparing one with a date raises an error,
    # and a time could hide a time zone. Only calendar dates are accepted.
    if isinstance(value, datetime) or not isinstance(value, date):
        raise TypeError("Pass a date without a time.")
    return value


def age_on(born, on=None):
    """Whole years old on that date. `on` is today (UTC) if left out."""
    born, on = _plain_date(born), _plain_date(on if on is not None else today())
    if born > on:
        raise ValueError("Born after the reference date.")
    return auth.age_on(born, on)


def latest_birth_date(years, on):
    """The latest date of birth of someone who is at least `years` old on that date.

    For filtering in the database, and it agrees with age_on to the day: born on
    or before this date means age_on(born, on) >= years. On 29 February, in a
    year with no 29 February to go back to, that is 28 February.
    """
    on = _plain_date(on)
    try:
        return on.replace(year=on.year - years)
    except ValueError:
        return on.replace(year=on.year - years, day=28)


def is_adult(born, on=None):
    """18 or over on that date. Someone born after it is not an adult."""
    born, on = _plain_date(born), _plain_date(on if on is not None else today())
    return born <= on and auth.age_on(born, on) >= ADULT_AGE
