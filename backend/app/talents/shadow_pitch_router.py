"""Shadow XI: changing the formation, and who is suggested for a slot.

Who may call these, the order of the checks and the limits are those of
app.talents.shadow_router.
"""

from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict

from app.security import Connection, check_origin
from app.talents import (
    age, public_repository, shadow_pitch_repository, shadow_repository, shadow_rules,
)
from app.talents.public import ReadConnection
from app.talents.schemas import SOURCE, SavedPlayer
from app.talents.shadow_router import (
    CHANGING, READING, SignedIn, born_by, check_slot, saved_player,
)

router = APIRouter(prefix="/scout", tags=["scout"], dependencies=[Depends(check_origin)])


class FormationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    formation: Literal[tuple(shadow_rules.FORMATIONS)]


class Suggestion(SavedPlayer):
    fit: int | None  # null only for the goalkeeper's slot


class Suggestions(BaseModel):
    source: str = SOURCE
    slot: str
    fit_caption: str
    items: list[Suggestion]


@router.put("/shadow-xi/formation", status_code=204, dependencies=CHANGING)
def change_formation(body: FormationIn, user: SignedIn, connection: Connection):
    """A player keeps their slot, or takes its equivalent in the new formation
    (shadow_rules.change_formation). Anyone left without one stays saved."""
    with connection.transaction():
        shadow_repository.lock_scout(connection, user["user_id"])
        slots, _ = shadow_rules.change_formation(
            shadow_pitch_repository.placements(connection, user["user_id"]), body.formation
        )
        shadow_pitch_repository.set_formation(
            connection, user_id=user["user_id"], formation=body.formation, slots=slots
        )
    return Response(status_code=204)


@router.get("/shadow-xi/suggestions", response_model=Suggestions, dependencies=READING)
def suggest(slot: str, user: SignedIn, connection: ReadConnection):
    """Two visible talents, at most, for a slot of the person's formation."""
    check_slot(connection, user, slot)
    today = age.today()
    found = shadow_rules.suggestions(slot, public_repository.shadow_candidates(
        connection, user_id=user["user_id"], codes=shadow_rules.positions_for(slot),
        born_by=born_by(),
    ))
    return Suggestions(
        slot=slot,
        fit_caption=shadow_rules.FIT_CAPTION,
        items=[
            Suggestion(**saved_player(row, today).model_dump(), fit=fit)
            for row, fit in found
        ],
    )
