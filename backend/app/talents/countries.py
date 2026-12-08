"""The countries a profile can name, and the region each one belongs to.

Plain data, no dependency. A profile stores the two-letter ISO 3166-1 code in
upper case; the names here are for display.

What is in the list:
- Every ISO 3166-1 country and territory, plus Kosovo (XK), which is not an ISO
  code but plays in FIFA and UEFA competitions.
- Not in the list: Antarctica, Bouvet Island, Heard Island and McDonald Islands,
  the French Southern Territories, South Georgia and the South Sandwich Islands,
  the United States Minor Outlying Islands and the British Indian Ocean
  Territory. Nobody lives there to be a player.
- England, Scotland, Wales and Northern Ireland are not ISO countries. A player
  there chooses the United Kingdom (GB).

Regions are a football view. North Africa follows the UN list (Algeria, Egypt,
Libya, Morocco, Sudan, Tunisia and Western Sahara), so Mauritania is in Rest of
Africa. Gulf is the six Gulf Cooperation Council states. Europe is every UEFA
member and the territories of Europe, so it includes Türkiye, Israel, Cyprus,
Georgia, Armenia, Azerbaijan, Kazakhstan and Russia. Each country has exactly
one region.

Tunisia comes first in display order, then the rest by name.
"""

import unicodedata
from typing import NamedTuple

from app.talents.checked import Checked

NORTH_AFRICA = "North Africa"
REST_OF_AFRICA = "Rest of Africa"
EUROPE = "Europe"
GULF = "Gulf"
ASIA = "Asia"
AMERICAS = "Americas"
OCEANIA = "Oceania"

# The order the regions are listed in.
REGIONS = (NORTH_AFRICA, REST_OF_AFRICA, EUROPE, GULF, ASIA, AMERICAS, OCEANIA)

FIRST = "TN"  # Tunisia opens the list

_BY_REGION = {
    NORTH_AFRICA: (
        ("DZ", "Algeria"), ("EG", "Egypt"), ("EH", "Western Sahara"), ("LY", "Libya"),
        ("MA", "Morocco"), ("SD", "Sudan"), ("TN", "Tunisia"),
    ),
    GULF: (
        ("AE", "United Arab Emirates"), ("BH", "Bahrain"), ("KW", "Kuwait"), ("OM", "Oman"),
        ("QA", "Qatar"), ("SA", "Saudi Arabia"),
    ),
    EUROPE: (
        ("AD", "Andorra"), ("AL", "Albania"), ("AM", "Armenia"), ("AT", "Austria"),
        ("AX", "Åland Islands"), ("AZ", "Azerbaijan"), ("BA", "Bosnia and Herzegovina"),
        ("BE", "Belgium"), ("BG", "Bulgaria"), ("BY", "Belarus"), ("CH", "Switzerland"),
        ("CY", "Cyprus"), ("CZ", "Czechia"), ("DE", "Germany"), ("DK", "Denmark"),
        ("EE", "Estonia"), ("ES", "Spain"), ("FI", "Finland"), ("FO", "Faroe Islands"),
        ("FR", "France"), ("GB", "United Kingdom"), ("GE", "Georgia"), ("GG", "Guernsey"),
        ("GI", "Gibraltar"), ("GR", "Greece"), ("HR", "Croatia"), ("HU", "Hungary"),
        ("IE", "Ireland"), ("IL", "Israel"), ("IM", "Isle of Man"), ("IS", "Iceland"),
        ("IT", "Italy"), ("JE", "Jersey"), ("KZ", "Kazakhstan"), ("LI", "Liechtenstein"),
        ("LT", "Lithuania"), ("LU", "Luxembourg"), ("LV", "Latvia"), ("MC", "Monaco"),
        ("MD", "Moldova"), ("ME", "Montenegro"), ("MK", "North Macedonia"), ("MT", "Malta"),
        ("NL", "Netherlands"), ("NO", "Norway"), ("PL", "Poland"), ("PT", "Portugal"),
        ("RO", "Romania"), ("RS", "Serbia"), ("RU", "Russia"), ("SE", "Sweden"),
        ("SI", "Slovenia"), ("SJ", "Svalbard and Jan Mayen"), ("SK", "Slovakia"),
        ("SM", "San Marino"), ("TR", "Türkiye"), ("UA", "Ukraine"), ("VA", "Vatican City"),
        ("XK", "Kosovo"),
    ),
    REST_OF_AFRICA: (
        ("AO", "Angola"), ("BF", "Burkina Faso"), ("BI", "Burundi"), ("BJ", "Benin"),
        ("BW", "Botswana"), ("CD", "DR Congo"), ("CF", "Central African Republic"),
        ("CG", "Congo"), ("CI", "Côte d'Ivoire"), ("CM", "Cameroon"), ("CV", "Cabo Verde"),
        ("DJ", "Djibouti"), ("ER", "Eritrea"), ("ET", "Ethiopia"), ("GA", "Gabon"),
        ("GH", "Ghana"), ("GM", "Gambia"), ("GN", "Guinea"), ("GQ", "Equatorial Guinea"),
        ("GW", "Guinea-Bissau"), ("KE", "Kenya"), ("KM", "Comoros"), ("LR", "Liberia"),
        ("LS", "Lesotho"), ("MG", "Madagascar"), ("ML", "Mali"), ("MR", "Mauritania"),
        ("MU", "Mauritius"), ("MW", "Malawi"), ("MZ", "Mozambique"), ("NA", "Namibia"),
        ("NE", "Niger"), ("NG", "Nigeria"), ("RE", "Réunion"), ("RW", "Rwanda"),
        ("SC", "Seychelles"), ("SH", "Saint Helena, Ascension and Tristan da Cunha"),
        ("SL", "Sierra Leone"), ("SN", "Senegal"), ("SO", "Somalia"), ("SS", "South Sudan"),
        ("ST", "São Tomé and Príncipe"), ("SZ", "Eswatini"), ("TD", "Chad"), ("TG", "Togo"),
        ("TZ", "Tanzania"), ("UG", "Uganda"), ("YT", "Mayotte"), ("ZA", "South Africa"),
        ("ZM", "Zambia"), ("ZW", "Zimbabwe"),
    ),
    ASIA: (
        ("AF", "Afghanistan"), ("BD", "Bangladesh"), ("BN", "Brunei"), ("BT", "Bhutan"),
        ("CN", "China"), ("HK", "Hong Kong"), ("ID", "Indonesia"), ("IN", "India"),
        ("IQ", "Iraq"), ("IR", "Iran"), ("JO", "Jordan"), ("JP", "Japan"),
        ("KG", "Kyrgyzstan"), ("KH", "Cambodia"), ("KP", "North Korea"), ("KR", "South Korea"),
        ("LA", "Laos"), ("LB", "Lebanon"), ("LK", "Sri Lanka"), ("MM", "Myanmar"),
        ("MN", "Mongolia"), ("MO", "Macao"), ("MV", "Maldives"), ("MY", "Malaysia"),
        ("NP", "Nepal"), ("PH", "Philippines"), ("PK", "Pakistan"), ("PS", "Palestine"),
        ("SG", "Singapore"), ("SY", "Syria"), ("TH", "Thailand"), ("TJ", "Tajikistan"),
        ("TL", "Timor-Leste"), ("TM", "Turkmenistan"), ("TW", "Taiwan"), ("UZ", "Uzbekistan"),
        ("VN", "Vietnam"), ("YE", "Yemen"),
    ),
    AMERICAS: (
        ("AG", "Antigua and Barbuda"), ("AI", "Anguilla"), ("AR", "Argentina"), ("AW", "Aruba"),
        ("BB", "Barbados"), ("BL", "Saint Barthélemy"), ("BM", "Bermuda"), ("BO", "Bolivia"),
        ("BQ", "Bonaire, Sint Eustatius and Saba"), ("BR", "Brazil"), ("BS", "Bahamas"),
        ("BZ", "Belize"), ("CA", "Canada"), ("CL", "Chile"), ("CO", "Colombia"),
        ("CR", "Costa Rica"), ("CU", "Cuba"), ("CW", "Curaçao"), ("DM", "Dominica"),
        ("DO", "Dominican Republic"), ("EC", "Ecuador"), ("FK", "Falkland Islands"),
        ("GD", "Grenada"), ("GF", "French Guiana"), ("GL", "Greenland"), ("GP", "Guadeloupe"),
        ("GT", "Guatemala"), ("GY", "Guyana"), ("HN", "Honduras"), ("HT", "Haiti"),
        ("JM", "Jamaica"), ("KN", "Saint Kitts and Nevis"), ("KY", "Cayman Islands"),
        ("LC", "Saint Lucia"), ("MF", "Saint Martin (French part)"), ("MQ", "Martinique"),
        ("MS", "Montserrat"), ("MX", "Mexico"), ("NI", "Nicaragua"), ("PA", "Panama"),
        ("PE", "Peru"), ("PM", "Saint Pierre and Miquelon"), ("PR", "Puerto Rico"),
        ("PY", "Paraguay"), ("SR", "Suriname"), ("SV", "El Salvador"),
        ("SX", "Sint Maarten (Dutch part)"), ("TC", "Turks and Caicos Islands"),
        ("TT", "Trinidad and Tobago"), ("US", "United States"), ("UY", "Uruguay"),
        ("VC", "Saint Vincent and the Grenadines"), ("VE", "Venezuela"),
        ("VG", "British Virgin Islands"), ("VI", "U.S. Virgin Islands"),
    ),
    OCEANIA: (
        ("AS", "American Samoa"), ("AU", "Australia"), ("CC", "Cocos (Keeling) Islands"),
        ("CK", "Cook Islands"), ("CX", "Christmas Island"), ("FJ", "Fiji"),
        ("FM", "Micronesia"), ("GU", "Guam"), ("KI", "Kiribati"), ("MH", "Marshall Islands"),
        ("MP", "Northern Mariana Islands"), ("NC", "New Caledonia"), ("NF", "Norfolk Island"),
        ("NR", "Nauru"), ("NU", "Niue"), ("NZ", "New Zealand"), ("PF", "French Polynesia"),
        ("PG", "Papua New Guinea"), ("PN", "Pitcairn Islands"), ("PW", "Palau"),
        ("SB", "Solomon Islands"), ("TK", "Tokelau"), ("TO", "Tonga"), ("TV", "Tuvalu"),
        ("VU", "Vanuatu"), ("WF", "Wallis and Futuna"), ("WS", "Samoa"),
    ),
}


class Country(NamedTuple):
    code: str
    name: str
    region: str


def _sort_key(country):
    """Tunisia first, then by name with accents ignored ("Åland" sorts under A)."""
    plain = unicodedata.normalize("NFKD", country.name)
    plain = "".join(c for c in plain if not unicodedata.combining(c)).lower()
    return (country.code != FIRST, plain)


COUNTRIES = tuple(sorted(
    (Country(code, name, region) for region, rows in _BY_REGION.items() for code, name in rows),
    key=_sort_key,
))
REGION_OF = {country.code: country.region for country in COUNTRIES}
NAME_OF = {country.code: country.name for country in COUNTRIES}


UNKNOWN_COUNTRY = "unknown_country"
UNKNOWN_COUNTRY_MESSAGE = "Choose a country from the list."


def is_country(code):
    return isinstance(code, str) and code in REGION_OF


def clean_country(value):
    """A country code exactly as listed (upper case). None clears it."""
    if value is None:
        return Checked(None, None)
    if not is_country(value):
        return Checked(None, UNKNOWN_COUNTRY)
    return Checked(value, None)


def region_of(code):
    """The region of a country code, or None for a code that is not on the list."""
    return REGION_OF.get(code) if isinstance(code, str) else None
