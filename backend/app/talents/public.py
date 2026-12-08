"""Other people's published profiles: the list, and one profile.

- The list is for discoverers only (access.can_discover: admins, and scouts who
  have confirmed their email address).
- One profile is for anyone who has its address, signed in or not, unless its
  public link is off: then it is for discoverers only.

Being the owner changes nothing here. An owner reads their own profile through
/talents/me; here they are one more player.

Two connections on purpose: the write one counts the request for the rate limit
and looks up the session, and the profiles are read on the read-only one.

This router must be included after app.talents.router, so that "/talents/me" is
never read as a profile's ID.
"""

import re
import unicodedata
from typing import Annotated, Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import (
    AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints,
    model_validator,
)

from app.database import get_connection
from app.security import Connection, client_ip, optional_user
from app.services import rate_limit
from app.talents import (
    access, age, countries, errors, limits, positions, public_repository, signal_rules,
)
from app.talents.schemas import ClipOut, PublicList, PublicListItem, PublicProfile, SignalOut

router = APIRouter(prefix="/talents", tags=["talents"])

ReadConnection = Annotated[psycopg.Connection, Depends(get_connection)]
Visitor = Annotated[dict | None, Depends(optional_user)]

OLDEST_AGE_FILTER = 60
PAGE_SIZE, LARGEST_PAGE_SIZE = 24, 50
LAST_PAGE = 100  # nobody browses further by hand; it also bounds copying the whole list
LONGEST_SEARCH = 60

# The canonical form only. UUID() alone would also take braces, "urn:uuid:" and
# no dashes, which are not addresses we ever give out.
PUBLIC_ID = re.compile(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")


def _two_digits(value):
    # A number by default also takes "18.0", "+18", " 18" and "1_8".
    if isinstance(value, str) and not re.fullmatch(r"[0-9]{2}", value):
        raise ValueError("Enter a whole number of years.")
    return value


def _listed_country(code):
    if not countries.is_country(code):
        raise ValueError(countries.UNKNOWN_COUNTRY_MESSAGE)
    return code


AgeFilter = Annotated[
    int, BeforeValidator(_two_digits), Field(ge=age.ADULT_AGE, le=OLDEST_AGE_FILTER)
]
NO_ZERO_BYTE = r"^[^\x00]*$"  # not valid text: the database would fail on it


class ListFilters(BaseModel):
    # A misspelled filter is an error, not silently ignored.
    model_config = ConfigDict(extra="forbid")

    position: Literal[(*positions.GROUPS, *positions.POSITIONS)] | None = None
    foot: Literal[positions.STRONG_FEET] | None = None
    age_min: AgeFilter | None = None
    age_max: AgeFilter | None = None
    country: Annotated[str, AfterValidator(_listed_country)] | None = None
    # How wide to look around `country`: that country (the default), or its region.
    area: Literal["country", "region"] | None = None
    city: Annotated[str, StringConstraints(max_length=80, pattern=NO_ZERO_BYTE)] | None = None
    open_to_trials: bool | None = None
    has_clip: bool | None = None
    q: Annotated[
        str, StringConstraints(max_length=LONGEST_SEARCH, pattern=NO_ZERO_BYTE)
    ] | None = None
    page: int = Field(1, ge=1, le=LAST_PAGE)
    page_size: int = Field(PAGE_SIZE, ge=1, le=LARGEST_PAGE_SIZE)

    @model_validator(mode="after")
    def together(self):
        if self.area is not None and self.country is None:
            raise ValueError("Choose a country to use area.")
        if None not in (self.age_min, self.age_max) and self.age_min > self.age_max:
            raise ValueError("The youngest age is above the oldest.")
        return self


def _typed(text):
    """What was typed, in the form stored names and cities have: NFC, single spaces."""
    return " ".join(unicodedata.normalize("NFC", text or "").split())


def _count(connection, request, *rules):
    ip = client_ip(request)
    try:
        # All or nothing: a refused request uses up none of the other budget.
        rate_limit.attempt_all(connection, *((rule, ip) for rule in rules))
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)


# These run before the answer is made, so a refused or badly written request is
# counted too.
def count_list(request: Request, connection: Connection):
    searching = "q" in request.query_params
    extra = [limits.SEARCH_BY_IP] if searching else []
    _count(connection, request, limits.PUBLIC_READ_BY_IP, *extra)


def count_detail(request: Request, connection: Connection):
    _count(connection, request, limits.PUBLIC_READ_BY_IP)


def require_discover(user: Visitor):
    """401 for a stranger, 403 for someone signed in who may not search."""
    if not access.can_discover(user):
        if user is None:
            raise HTTPException(status_code=401, detail="Not signed in.")
        raise HTTPException(status_code=403, detail="You do not have access to this.")


def shown_signal(signal, today):
    """What others get of a signal: only what the profile page shows.

    "Not right now" sends no places and no month, and a month that has passed
    is not sent. The owner still gets everything from /talents/me.
    """
    if signal.status == "not":
        return signal.model_copy(update={"play_areas": [], "available_from": None})
    if signal_rules.month_has_passed(signal.available_from, today):
        return signal.model_copy(update={"available_from": None})
    return signal


# Counted first, so a refused caller is counted too.
@router.get("", response_model=PublicList,
            dependencies=[Depends(count_list), Depends(require_discover)])
def list_talents(filters: Annotated[ListFilters, Query()], connection: ReadConnection):
    """Published profiles, newest first. No total: only whether there is a next page."""
    today = age.today()

    areas = None
    if filters.country is not None:
        areas = [filters.country]
        if filters.area == "region":
            region = countries.region_of(filters.country)
            areas = [code for code, its in countries.REGION_OF.items() if its == region]

    is_group = filters.position in positions.GROUPS
    rows = public_repository.list_profiles(
        connection,
        born_by=age.latest_birth_date(filters.age_min or age.ADULT_AGE, today),
        born_after=(None if filters.age_max is None
                    else age.latest_birth_date(filters.age_max + 1, today)),
        group=filters.position if is_group else None,
        positions=None if is_group else filters.position,
        foot=filters.foot,
        countries=areas,
        city=_typed(filters.city) or None,
        open_to_trials=filters.open_to_trials,
        has_clip=filters.has_clip,
        words=_typed(filters.q).split(),
        limit=filters.page_size + 1,  # one extra says whether there is more
        offset=(filters.page - 1) * filters.page_size,
    )
    has_next = len(rows) > filters.page_size and filters.page < LAST_PAGE
    items = []
    for row in rows[:filters.page_size]:
        born = row.pop("date_of_birth")  # the date itself goes no further
        items.append(PublicListItem(**row, age=age.age_on(born, today)))
    return PublicList(items=items, has_next=has_next)


@router.get("/{public_id}", response_model=PublicProfile, dependencies=[Depends(count_detail)])
def talent_profile(public_id: str, user: Visitor, connection: ReadConnection):
    """One published profile. Every reason for not showing one gives the same 404."""
    if not PUBLIC_ID.fullmatch(public_id):
        raise errors.profile_not_found()
    today = age.today()
    row = public_repository.get_published(
        connection, public_id=UUID(public_id),
        born_by=age.latest_birth_date(age.ADULT_AGE, today),
        discoverer=access.can_discover(user),
    )
    if row is None:
        raise errors.profile_not_found()
    signal = SignalOut(**{name: row.pop(name) for name in SignalOut.model_fields})
    clips = [ClipOut(**clip) for clip in row.pop("clips")]
    born = row.pop("date_of_birth")  # the date itself goes no further
    return PublicProfile(
        **row, age=age.age_on(born, today), signal=shown_signal(signal, today), clips=clips
    )
