"""Talent twins: the players whose self-rated skills are close to one player's.

Only for discoverers (access.can_discover: admins, and scouts who are confirmed
and verified). The player and every twin pass the same visibility rule as the
list, so nothing here shows a draft, a minor or a disabled account. A player the
caller cannot open gives the same 404 as the profile page.

The formula is in app.talents.twin_rules.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict

from app.talents import age, countries, errors, positions, public_repository, twin_rules
from app.talents.public import PUBLIC_ID, ReadConnection, count_detail, require_discover
from app.talents.schemas import TwinItem, TwinsOut

router = APIRouter(prefix="/talents", tags=["talents"])

MOST_SHOWN = 12  # the artboard draws no paging
AGE_REACH = 2  # "Same age ±2"


class TwinFilters(BaseModel):
    """The artboard's three chips. False, or left out, means the chip is off."""

    # A misspelled filter is an error, not silently ignored.
    model_config = ConfigDict(extra="forbid")

    same_region: bool = False
    age_near: bool = False
    has_clip: bool = False


# Counted first, so a refused caller is counted too.
@router.get("/{public_id}/twins", response_model=TwinsOut,
            dependencies=[Depends(count_detail), Depends(require_discover)])
def talent_twins(public_id: str, filters: Annotated[TwinFilters, Query()],
                 connection: ReadConnection):
    if not PUBLIC_ID.fullmatch(public_id):
        raise errors.profile_not_found()
    today = age.today()
    born_by = age.latest_birth_date(age.ADULT_AGE, today)
    player = public_repository.get_published(
        connection, public_id=UUID(public_id), born_by=born_by, discoverer=True,
    )
    if player is None:
        raise errors.profile_not_found()

    state = twin_rules.state_of(player)
    if state != twin_rules.OK:
        return TwinsOut(state=state, total=0, items=[])

    born_after = born_from = None
    if filters.age_near:
        years = age.age_on(player["date_of_birth"], today)
        born_after = age.latest_birth_date(years + AGE_REACH + 1, today)
        born_from = age.latest_birth_date(years - AGE_REACH, today)

    areas = None
    if filters.same_region:
        region = countries.region_of(player["country"])
        areas = [code for code, its in countries.REGION_OF.items() if its == region]

    candidates = public_repository.twin_candidates(
        connection,
        public_id=UUID(public_id),
        codes=positions.GROUPS[positions.position_group(player["position"])],
        born_by=born_by, born_after=born_after, born_from=born_from,
        countries=areas, has_clip=filters.has_clip,
    )
    found = twin_rules.find_twins(player, candidates)

    items = [
        TwinItem(
            public_id=row["public_id"], display_name=row["display_name"],
            position=row["position"], strong_foot=row["strong_foot"],
            # The date itself goes no further.
            age=age.age_on(row["date_of_birth"], today),
            city=row["city"], **match._asdict(),
        )
        for row, match in found[:MOST_SHOWN]
    ]
    return TwinsOut(state=state, total=len(found), items=items)
