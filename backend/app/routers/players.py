"""Pro database player endpoints."""

from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.database import get_connection
from app.repositories import players as repository
from app.schemas import PlayerList, PlayerProfile, Statistics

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


@router.get("/{player_id}", response_model=PlayerProfile)
def player_profile(
    player_id: Annotated[int, Path(ge=1, le=2_147_483_647)], connection: Connection
):
    row = repository.get_player(connection, today=date.today(), player_id=player_id)
    if row is None:
        # Same answer for "no such player" and "under 18".
        raise HTTPException(status_code=404, detail="Player not found")
    statistics = Statistics(**{k: row[k] for k in Statistics.model_fields if k != "scope"})
    return PlayerProfile(**row, statistics=statistics)
