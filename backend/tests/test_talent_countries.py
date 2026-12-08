"""Countries and regions. Plain data checks: no database."""

import re
import unicodedata
from collections import Counter
from pathlib import Path

import pytest

from app.talents import countries
from app.talents.countries import COUNTRIES, REGION_OF, REGIONS, clean_country, region_of

ALL_CODES = [c.code for c in COUNTRIES]
BY_REGION = {region: {c.code for c in COUNTRIES if c.region == region} for region in REGIONS}

NOT_LISTED = ["AQ", "BV", "HM", "TF", "GS", "UM", "IO"]  # nobody lives there
NOT_COUNTRIES = ["EN", "UK", "GB-ENG", "ENG", "WLS", "XX", "ZZ", "AN", "YU", "SU", "EU"]


# --- The list --------------------------------------------------------------


def test_the_list_has_243_countries():
    # 249 ISO 3166-1 codes, less the 7 with no one living there, plus Kosovo.
    assert len(COUNTRIES) == 249 - len(NOT_LISTED) + 1 == 243


def test_every_code_is_two_capital_letters_and_used_once():
    assert all(re.fullmatch(r"[A-Z]{2}", code) for code in ALL_CODES)
    assert len(set(ALL_CODES)) == len(ALL_CODES)


def test_every_name_is_filled_and_used_once():
    names = [c.name for c in COUNTRIES]

    assert all(name.strip() == name and name for name in names)
    assert len(set(names)) == len(names)


@pytest.mark.parametrize("code", ["TN", "FR", "GB", "US", "BR", "SA", "AE", "QA", "EG", "MA",
                                  "DZ", "DE", "ES", "IT", "NG", "SN", "JP", "AU", "XK", "PS"])
def test_well_known_countries_are_listed(code):
    assert code in REGION_OF


@pytest.mark.parametrize("code", NOT_LISTED)
def test_places_with_no_people_are_not_listed(code):
    assert code not in REGION_OF


@pytest.mark.parametrize("code", NOT_COUNTRIES)
def test_codes_that_are_not_countries_are_not_listed(code):
    assert code not in REGION_OF


def test_the_united_kingdom_stands_for_england_scotland_wales_and_northern_ireland():
    assert REGION_OF["GB"] == "Europe"
    assert "EN" not in REGION_OF and "GB-ENG" not in REGION_OF


# --- Display order ---------------------------------------------------------


def plain(name):
    stripped = unicodedata.normalize("NFKD", name)
    return "".join(c for c in stripped if not unicodedata.combining(c)).lower()


def test_tunisia_comes_first():
    assert COUNTRIES[0].code == "TN"
    assert COUNTRIES[0].name == "Tunisia"


def test_the_rest_follow_in_name_order_ignoring_accents():
    rest = [plain(c.name) for c in COUNTRIES[1:]]

    assert rest == sorted(rest)


def test_accented_names_sort_under_their_plain_letter():
    names = [c.name for c in COUNTRIES]

    assert names.index("Afghanistan") < names.index("Åland Islands") < names.index("Albania")
    assert names.index("Côte d'Ivoire") < names.index("Croatia")
    assert names.index("Curaçao") < names.index("Cyprus")
    assert names.index("Türkiye") < names.index("Turkmenistan")


# --- Regions ---------------------------------------------------------------


def test_the_regions_are_these_seven_in_this_order():
    assert REGIONS == (
        "North Africa", "Rest of Africa", "Europe", "Gulf", "Asia", "Americas", "Oceania",
    )


def test_every_country_has_exactly_one_region():
    assert all(country.region in REGIONS for country in COUNTRIES)
    assert set(REGION_OF) == set(ALL_CODES)
    assert sum(len(codes) for codes in BY_REGION.values()) == len(COUNTRIES)
    for code in ALL_CODES:
        assert sum(code in codes for codes in BY_REGION.values()) == 1, code


def test_the_source_data_lists_no_country_under_two_regions():
    # The data is written once per region: a code in two regions would be two rows.
    rows = [code for region_rows in countries._BY_REGION.values() for code, _ in region_rows]

    assert [code for code, n in Counter(rows).items() if n > 1] == []
    assert len(rows) == len(COUNTRIES)
    assert set(countries._BY_REGION) == set(REGIONS)


def test_every_region_has_countries():
    assert all(BY_REGION[region] for region in REGIONS)


def test_north_africa_is_the_maghreb_egypt_sudan_and_western_sahara():
    assert BY_REGION["North Africa"] == {"DZ", "EG", "EH", "LY", "MA", "SD", "TN"}


def test_the_gulf_is_the_six_gulf_cooperation_council_states():
    assert BY_REGION["Gulf"] == {"AE", "BH", "KW", "OM", "QA", "SA"}


def test_mauritania_is_not_north_africa():
    assert REGION_OF["MR"] == "Rest of Africa"


def test_the_rest_of_africa_is_the_rest_of_africa():
    for code in ["NG", "GH", "SN", "CM", "CI", "ZA", "KE", "ET", "CD", "MR", "SS", "RE", "YT"]:
        assert REGION_OF[code] == "Rest of Africa", code


@pytest.mark.parametrize("code, region", [
    ("FR", "Europe"), ("GB", "Europe"), ("RU", "Europe"), ("TR", "Europe"), ("IL", "Europe"),
    ("CY", "Europe"), ("GE", "Europe"), ("AM", "Europe"), ("AZ", "Europe"), ("KZ", "Europe"),
    ("XK", "Europe"), ("FO", "Europe"), ("GI", "Europe"),
    ("JP", "Asia"), ("IN", "Asia"), ("CN", "Asia"), ("IR", "Asia"), ("IQ", "Asia"),
    ("JO", "Asia"), ("LB", "Asia"), ("SY", "Asia"), ("YE", "Asia"), ("PS", "Asia"),
    ("UZ", "Asia"), ("KR", "Asia"), ("TH", "Asia"),
    ("US", "Americas"), ("BR", "Americas"), ("AR", "Americas"), ("MX", "Americas"),
    ("CA", "Americas"), ("JM", "Americas"), ("GL", "Americas"), ("PR", "Americas"),
    ("AU", "Oceania"), ("NZ", "Oceania"), ("FJ", "Oceania"), ("PG", "Oceania"),
    ("DZ", "North Africa"), ("EG", "North Africa"), ("MA", "North Africa"), ("TN", "North Africa"),
])
def test_regions_of_known_countries(code, region):
    assert REGION_OF[code] == region
    assert region_of(code) == region


# --- Looking up ------------------------------------------------------------


@pytest.mark.parametrize("code", ALL_CODES)
def test_every_listed_code_is_accepted(code):
    assert clean_country(code) == (code, None)
    assert countries.is_country(code)


def test_no_country_clears_it():
    assert clean_country(None) == (None, None)


@pytest.mark.parametrize("value", ["", "tn", "Tn", " TN", "TN ", "TUN", "T", "T1", "XX", "UK",
                                   "EN", "Tunisia", 216, ["TN"], True, b"TN"])
def test_anything_else_is_refused(value):
    assert clean_country(value) == (None, countries.UNKNOWN_COUNTRY)
    assert not countries.is_country(value)


@pytest.mark.parametrize("value", [None, "", "tn", "XX", 5, ["TN"]])
def test_an_unknown_code_has_no_region(value):
    assert region_of(value) is None


def test_the_message_is_plain():
    assert countries.UNKNOWN_COUNTRY_MESSAGE == "Choose a country from the list."


def test_the_frontend_copy_of_the_list_matches():
    """The editor's country list is a copy (there is no endpoint for it)."""
    path = Path(__file__).parents[2] / "frontend" / "src" / "app" / "talent" / "countries.ts"
    copied = re.findall(r"^  \['([A-Z]{2})', (['\"])(.*)\2\],$",
                        path.read_text(encoding="utf-8"), re.MULTILINE)

    assert [(code, name) for code, _, name in copied] == [
        (country.code, country.name) for country in countries.COUNTRIES
    ]


def test_the_frontend_copy_of_the_regions_matches():
    """The Signal page names a player's region, so it has a copy of who is where."""
    path = Path(__file__).parents[2] / "frontend" / "src" / "app" / "talent" / "countries.ts"
    copied = re.findall(r"\[\s*'([A-Za-z ]+)',\s*'((?:[A-Z]{2} ?)+)',?\s*\]",
                        path.read_text(encoding="utf-8"))
    regions = {code: region for region, codes in copied for code in codes.split()}

    assert regions == countries.REGION_OF
