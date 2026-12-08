"""Fictional test accounts for your own computer. Never for a real site.

From backend/:
    .venv\\Scripts\\python.exe -m scripts.seed_dev            make them
    .venv\\Scripts\\python.exe -m scripts.seed_dev --remove   delete them again

Everyone here is invented, has an @example.com address and "(fictional)" in the
name. They all share one password, which is written below on purpose: it is not
a secret, so the script refuses to run anywhere but the local dev database.

Running it twice adds nothing. An account that already exists is left as it is,
so your own experiments stay; use --remove, then run it again, to start over.
Only the accounts and talents tables are written. The Pro database is not touched.
"""

import argparse
from datetime import date, timedelta
from typing import NamedTuple
from urllib.parse import urlsplit

import psycopg

from app import cli, database, settings
from app.database import connect
from app.repositories import accounts
from app.services import passwords
from app.talents import age, clips, profile_rules, repository

DEV_PASSWORD = "local-dev-only-XI"  # for invented accounts on this computer, nothing else
MARK = " (fictional)"
LOCAL_ADDRESSES = ("127.0.0.1", "::1")


class Refused(Exception):
    """This does not look like the local development database."""


# --- The guard. There is deliberately no option to get round it. -------------


def check_target(*, host, hostaddr, port, dbname, current_database, app_url):
    """Raise Refused unless every sign says: the dev database on this computer."""
    problems = []
    if host not in settings.LOCAL_HOSTS or hostaddr not in LOCAL_ADDRESSES:
        problems.append(f"the database server is not this computer ({host})")
    if port != database.PORT:
        problems.append(f"the port is {port}, not {database.PORT}")
    if (dbname, current_database) != (database.DATABASE, database.DATABASE):
        problems.append(f"the database is {current_database}, not {database.DATABASE}")
    # A real server can also reach its database as "localhost". Its web address cannot be local.
    if urlsplit(app_url).hostname not in settings.LOCAL_HOSTS:
        problems.append("APP_BASE_URL is not a local address, so this looks like a real site")
    if problems:
        raise Refused("Refusing to run: " + "; ".join(problems) + ".")


def require_dev_database(connection):
    """Asked of the open connection itself, not of what we meant to open."""
    info = connection.info
    check_target(
        host=info.host,
        hostaddr=info.hostaddr,
        port=info.port,
        dbname=info.dbname,
        current_database=connection.execute("SELECT current_database()").fetchone()[0],
        app_url=settings.app_base_url(),
    )


# --- Who is made ------------------------------------------------------------


class Person(NamedTuple):
    email: str
    name: str  # ends with MARK
    role: str  # scout, admin or player
    age: int
    verified: bool = True
    profile: dict | None = None  # the fields a player would type
    publish: bool = False
    clip_urls: tuple = ()
    signal: str | None = None  # trials, abroad, not, or nothing chosen
    play_areas: tuple = ()
    months_ahead: int | None = None  # "available from", counted from this month


PLACES = (  # mostly Tunisia, with enough elsewhere to try country and region
    ("Tunis", "TN"), ("Sfax", "TN"), ("Sousse", "TN"), ("Gabès", "TN"), ("Bizerte", "TN"),
    ("Kairouan", "TN"), ("Tunis", "TN"), ("Monastir", "TN"), ("Sfax", "TN"), ("Algiers", "DZ"),
    ("Mahdia", "TN"), ("Nabeul", "TN"), ("Casablanca", "MA"), ("Sousse", "TN"), ("Cairo", "EG"),
    ("Lyon", "FR"), ("Doha", "QA"),
)
POSITIONS = ("GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST", "LWB", "CF")
SECOND = {"CB": "CDM", "LB": "LWB", "RB": "CB", "CM": "CAM", "LW": "RW", "RW": "ST", "ST": "CF"}
FIRST_NAMES = (
    "Adem", "Bilel", "Chaker", "Dali", "Eya", "Firas", "Ghada", "Hamza", "Ines", "Jed",
    "Khalil", "Lina", "Moez", "Nader", "Oumaima", "Rayen",
)
LAST_NAMES = ("Testani", "Mockri", "Samplon", "Fauxel", "Dummati", "Demozi", "Exemplo", "Notreal")
SKILLS = ("pace", "dribbling", "passing", "finishing", "physical")

# Made-up paths on the allowed sites: they lead to no real video.
CLIPS = (
    "https://youtu.be/fictional-seed-clip-{}",
    "https://www.youtube.com/watch?v=fictional-seed-clip-{}",
    "https://vimeo.com/fictional-seed-clip-{}",
    "https://www.instagram.com/reel/fictional-seed-clip-{}/",
    "https://www.tiktok.com/fictional-seed-clip-{}",
)


def _extra_player(number):
    """One of the 32 others. The same number always gives the same person."""
    city, country = PLACES[number % len(PLACES)]
    position = POSITIONS[number % len(POSITIONS)]
    first = FIRST_NAMES[number % len(FIRST_NAMES)]
    last = LAST_NAMES[(number * 3 + number // len(FIRST_NAMES)) % len(LAST_NAMES)]
    name = f"{first} {last}{MARK}"
    profile = {
        "display_name": name,
        "position": position,
        "secondary_positions": [SECOND[position]] if position in SECOND and number % 2 else [],
        "strong_foot": ("right", "left", "right", "both", "right")[number % 5],
        "city": city,
        "country": country,
        "current_club": f"Fictional FC {city}" if number % 4 else None,
        "height_cm": 165 + number * 7 % 28 if number % 6 else None,
        "bio": "A fictional test player.\nNone of this is real." if number % 3 else None,
        "public_link": number % 8 != 5,  # a few are for scouts and admins only
    }
    for place, skill in enumerate(SKILLS):
        # Some are left empty, to show "Unknown".
        missing = (number + place) % 7 == 0 or number % 11 == 4
        profile[skill] = None if missing else 40 + (number * 13 + place * 17) % 56
    how_many = (1, 0, 2, 1, 3, 0)[number % 6]
    return Person(
        email=f"seed.p{number:02}@example.com",
        name=name,
        role="player",
        age=18 + number * 5 % 17,
        profile=profile,
        publish=number % 9 != 7,  # a few stay drafts
        clip_urls=tuple(CLIPS[(number + n) % len(CLIPS)].format(f"{number}-{n}")
                        for n in range(how_many)),
        **_signal(number),
    )


def _signal(number):
    """A mix of every choice, including none."""
    status = (None, "trials", "abroad", "not")[number % 4]
    if status is None:
        return {}
    areas = {"trials": ("city", "country"), "abroad": ("country", "europe", "gulf"),
             "not": ("city",)}[status]
    return {"signal": status, "play_areas": areas, "months_ahead": number % 5}


def _people():
    main_player = Person(
        email="seed.player@example.com",
        name=f"Yassine Testani{MARK}",
        role="player",
        age=21,
        profile={
            "display_name": f"Yassine Testani{MARK}",
            "position": "LW", "secondary_positions": ["RW", "CAM"], "strong_foot": "left",
            "city": "Sfax", "country": "TN", "current_club": "Fictional FC Sfax",
            "height_cm": 178, "pace": 86, "dribbling": 82, "passing": 71, "finishing": 68,
            "physical": 60,
            "bio": "A fictional test player.\nLikes to cut inside from the left.",
            "public_link": True,
        },
        publish=True,
        clip_urls=tuple(CLIPS[n].format(f"main-{n}") for n in range(3)),
        signal="trials",
        play_areas=("city", "country"),
        months_ahead=1,
    )
    return (
        Person("seed.scout@example.com", f"Sami Scout{MARK}", "scout", 34),
        Person("seed.admin@example.com", f"Amel Admin{MARK}", "admin", 36),
        Person("seed.unconfirmed@example.com", f"Nour Unconfirmed{MARK}", "player", 23,
               verified=False),
        *(_extra_player(number) for number in range(1, 33)),
        main_player,  # last, so that it is the newest and first in the list
    )


PEOPLE = _people()


# --- Making and removing ----------------------------------------------------


def _month_from_now(months):
    """The first day of the month that many months ahead, so it is never in the past."""
    if months is None:
        return None
    today = age.today()
    years, month = divmod(today.month - 1 + months, 12)
    return date(today.year + years, month + 1, 1)


def _make_profile(connection, user_id, person):
    """The same checks and writes as the API's own routes."""
    repository.ensure_profile(connection, user_id)
    current = repository.lock_profile(connection, user_id)
    outcome = profile_rules.validate_patch(person.profile, current)
    if outcome.problems:
        raise ValueError(f"{person.email}: {outcome.problems}")
    repository.update_profile(connection, current["profile_id"], outcome.changes)

    checked, problems = clips.check_clip_links(list(person.clip_urls))
    if problems:
        raise ValueError(f"{person.email}: {problems}")
    repository.replace_clips(connection, current["profile_id"], checked)
    repository.save_signal(
        connection, current["profile_id"], person.signal, list(person.play_areas),
        _month_from_now(person.months_ahead),
    )

    if person.publish:
        saved = repository.get_profile(connection, user_id)
        # The publish rules: confirmed email, 18 or over, nothing required missing.
        if (not person.verified or not age.is_adult(saved["date_of_birth"])
                or profile_rules.missing_fields(saved)):
            raise ValueError(f"{person.email} may not be published.")
        repository.set_status(connection, saved["profile_id"], "published")


def seed(connection):
    """Make whoever is missing. Returns (how many were made, addresses used by someone else)."""
    password_hash = passwords.hash_password(DEV_PASSWORD)
    today = age.today()
    made, taken = 0, []
    for number, person in enumerate(PEOPLE):
        with connection.transaction():  # a person is made whole or not at all
            user_id = accounts.create_user(
                connection,
                email=person.email,
                password_hash=password_hash,
                role="scout" if person.role == "admin" else person.role,
                display_name=person.name,
                date_of_birth=age.latest_birth_date(person.age, today)
                - timedelta(days=number * 7),
            )
            if user_id is None:
                existing = accounts.user_for_login(connection, person.email)
                if existing["display_name"] != person.name:
                    taken.append(person.email)
                continue
            if person.verified:
                accounts.mark_email_verified(connection, user_id)
            if person.role == "admin":
                cli.make_admin(connection, person.email)  # the one place that gives the role
            if person.profile:
                _make_profile(connection, user_id, person)
            made += 1
    return made, taken


def remove(connection):
    """Delete the accounts this script makes, and nothing else. Returns how many.

    Both the address and the name must be the script's own, so an account you
    made yourself is safe even if it uses one of these addresses. Profiles,
    clips, signals and sessions go with their account.
    """
    with connection.transaction():
        return sum(
            connection.execute(
                "DELETE FROM accounts.users WHERE email = %s AND display_name = %s",
                (person.email, person.name),
            ).rowcount
            for person in PEOPLE
        )


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="python -m scripts.seed_dev", description=__doc__.split("\n")[0]
    )
    parser.add_argument("--remove", action="store_true",
                        help="Delete the accounts this script made.")
    args = parser.parse_args(argv)

    try:
        with connect(database.DATABASE) as connection:
            require_dev_database(connection)  # before anything is written
            if args.remove:
                print(f"Removed {remove(connection)} fictional accounts.")
                return
            made, taken = seed(connection)
    except (Refused, database.DatabaseNotConfigured, ValueError) as error:
        raise SystemExit(str(error))
    except psycopg.OperationalError:
        raise SystemExit("Could not reach the database. Run: docker compose up -d --wait")
    except psycopg.errors.UndefinedTable:
        raise SystemExit("The account tables are missing. Run: python -m app.migrations")

    print(f"Made {made} fictional accounts ({len(PEOPLE) - made - len(taken)} were there already).")
    for email in taken:
        print(f"Left alone, because it is not one of this script's accounts: {email}")
    print()
    print("  seed.scout@example.com        scout, email confirmed")
    print("  seed.admin@example.com        admin")
    print("  seed.player@example.com       player with a published profile")
    print("  seed.unconfirmed@example.com  player, email not confirmed, no profile")
    print()
    print(f"Password for all of them: {DEV_PASSWORD}")


if __name__ == "__main__":
    main()
