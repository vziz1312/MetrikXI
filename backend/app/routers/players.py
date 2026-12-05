"""Pro database player endpoints."""

from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.database import get_connection
from app.repositories import players as repository
from app.schemas import PlayerBatch, PlayerList, PlayerProfile, SimilarPlayers, Statistics
from app.services import similarity

router = APIRouter(prefix="/players", tags=["players"])

Connection = Annotated[psycopg.Connection, Depends(get_connection)]

# 2 to 100 characters after trimming. A zero byte is not valid text.
NameQuery = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=100,
                      pattern=r"^[^\x00]*$"),
]


class PlayerFilters(BaseModel):
    # A misspelled parameter is an error, not silently ignored.
    model_config = ConfigDict(extra="forbid")

    name: NameQuery | None = None
    position: Literal["Goalkeeper", "Defender", "Midfield", "Attack"] | None = None
    foot: Literal["right", "left", "both"] | None = None
    active_only: bool = True
    page: int = Field(1, ge=1, le=10_000)
    page_size: int = Field(20, ge=1, le=100)


LARGEST_ID = 2_147_483_647  # the largest number the column can hold
MOST_IDS = 50  # in one batch

PlayerId = Annotated[int, Path(ge=1, le=LARGEST_ID)]


class BatchFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Written as ?ids=1&ids=2. Repeats count towards the maximum.
    ids: list[Annotated[int, Field(ge=1, le=LARGEST_ID)]] = Field(
        min_length=1, max_length=MOST_IDS)


class SimilarFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(similarity.DEFAULT_LIMIT, ge=1, le=similarity.MAX_LIMIT)
    active_only: bool = False


@router.get("", response_model=PlayerList)
def list_players(filters: Annotated[PlayerFilters, Query()], connection: Connection):
    items, total = repository.search_players(
        connection,
        today=date.today(),
        name=filters.name,
        position=filters.position,
        foot=filters.foot,
        active_only=filters.active_only,
        limit=filters.page_size,
        offset=(filters.page - 1) * filters.page_size,
    )
    return PlayerList(page=filters.page, page_size=filters.page_size, total=total, items=items)


# Must stay above "/{player_id}": the first route that fits wins, and that one
# would read "batch" as a player ID.
@router.get("/batch", response_model=PlayerBatch)
def player_batch(filters: Annotated[BatchFilters, Query()], connection: Connection):
    # No 404: an unknown ID and an under-18 are both simply left out.
    items = repository.get_players(connection, today=date.today(), player_ids=filters.ids)
    return PlayerBatch(items=items)


@router.get("/{player_id}", response_model=PlayerProfile)
def player_profile(player_id: PlayerId, connection: Connection):
    row = repository.get_player(connection, today=date.today(), player_id=player_id)
    if row is None:
        # Same answer for "no such player" and "under 18".
        raise HTTPException(status_code=404, detail="Player not found")
    statistics = Statistics(**{k: row[k] for k in Statistics.model_fields if k != "scope"})
    return PlayerProfile(**row, statistics=statistics)


@router.get("/{player_id}/similar", response_model=SimilarPlayers)
def similar_players(
    player_id: PlayerId,
    filters: Annotated[SimilarFilters, Query()],
    connection: Connection,
):
    today = date.today()
    player = repository.get_player(connection, today=today, player_id=player_id)
    if player is None:
        raise HTTPException(status_code=404, detail="Player not found")
    try:
        similarity.check_comparable(player)
    except similarity.NotComparable as reason:
        raise HTTPException(status_code=422, detail=str(reason))

    candidates = repository.similarity_candidates(
        connection,
        today=today,
        player_id=player_id,
        position=player["position"],
        min_appearances=similarity.MIN_APPEARANCES,
        active_only=filters.active_only,
    )
    return SimilarPlayers(
        model=similarity.MODEL,
        limitations=similarity.LIMITATIONS,
        player=player,
        items=similarity.rank_similar(player, candidates, filters.limit),
    )
