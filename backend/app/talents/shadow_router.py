"""A scout's own Shadow XI: the squad, saving and removing, and the slots.

Only for those who may search (access.can_discover: verified scouts and admins),
and only ever their own. The saved player is never told: nothing here sends an
email or writes anything that a player is shown.

The order of the checks is the same as for contact requests, so that no answer
says more than it should:
1. 401, not signed in.
2. 429, the count. It is made before anything is looked up.
3. 403. The same for every address: no profile has been read.
4. 422, a slot the formation does not have.
5. 429, the count of new saves, before the player is looked up.
6. 404 for every player who cannot be saved, then 409 if the squad is full.

Removing and emptying a slot answer 204 whatever was there.

The headers (no-store, noindex) come from app.talents.routing.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response

from app.security import Connection, check_origin, current_user, require_json
from app.services import rate_limit
from app.talents import access, age, errors, limits, shadow_repository, shadow_rules
from app.talents.public import PUBLIC_ID, ReadConnection
from app.talents.schemas import (
    NoBody, SavedPlayer, ShadowXI, SlotIn, SlotOut, SquadStats,
)

router = APIRouter(prefix="/scout", tags=["scout"], dependencies=[Depends(check_origin)])

SignedIn = Annotated[dict, Depends(current_user)]


def born_by():
    return age.latest_birth_date(age.ADULT_AGE, age.today())


def _count(connection, rule, user):
    try:
        rate_limit.attempt(connection, rule, str(user["user_id"]))
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)


def count_read(user: SignedIn, connection: Connection):
    _count(connection, limits.SHADOW_READ_BY_USER, user)


def count_change(user: SignedIn, connection: Connection):
    _count(connection, limits.SHADOW_CHANGE_BY_USER, user)


def require_discoverer(user: SignedIn):
    if access.can_discover(user):
        return
    if user["role"] not in access.DISCOVER_ROLES:
        raise HTTPException(status_code=403, detail="You do not have access to this.")
    if not user["email_verified"]:
        raise errors.request_email_not_verified()
    raise errors.scout_not_verified()


# The dependencies run in this order, before the function itself.
READING = [Depends(count_read), Depends(require_discoverer)]
REMOVING = [Depends(count_change), Depends(require_discoverer)]
CHANGING = [*REMOVING, Depends(require_json)]


def _uuid(text):
    """None for anything that is not an ID we would give out."""
    return UUID(text) if PUBLIC_ID.fullmatch(text) else None


def count_new_save(connection, user, public_id):
    """Count one new save, before the player is looked up. Saving or moving a
    player who is already saved and visible is not one: it is not counted, and it
    still works when the allowance is used up."""
    def already_saved():
        return public_id is not None and shadow_repository.is_saved(
            connection, user_id=user["user_id"], public_id=public_id, born_by=born_by()
        )

    who = str(user["user_id"])
    try:
        counted = rate_limit.attempt_all(
            connection,
            # The day first: when it is used up, Retry-After says tomorrow.
            (limits.SHADOW_SAVE_BY_DAY, who),
            (limits.SHADOW_SAVE_BY_HOUR, who),
        )
    except rate_limit.Limited as limited:
        if not already_saved():
            raise errors.too_many(limited)
        return
    if already_saved():
        rate_limit.give_back(connection, *counted)


def lock_player_to_save(connection, user, public_id):
    """The player's profile_id, with room for them. Call inside a transaction."""
    mine = {"user_id": user["user_id"], "born_by": born_by()}
    shadow_repository.lock_scout(connection, user["user_id"])
    profile_id = None
    if public_id is not None:
        profile_id = shadow_repository.lock_visible(
            connection, public_id=public_id, born_by=mine["born_by"]
        )
    if profile_id is None:
        raise errors.profile_not_found()
    if (not shadow_repository.is_saved(connection, public_id=public_id, **mine)
            and shadow_repository.saved_count(connection, **mine) >= shadow_rules.MOST_SAVED):
        raise errors.shadow_xi_full()
    return profile_id


def check_slot(connection, user, slot):
    formation = shadow_repository.formation(connection, user["user_id"])
    if slot not in shadow_rules.FORMATIONS[formation]:
        raise errors.unknown_slot()


def saved_player(row, today):
    return SavedPlayer(
        public_id=row["public_id"], display_name=row["display_name"],
        position=row["position"], strong_foot=row["strong_foot"], city=row["city"],
        age=age.age_on(row["date_of_birth"], today),  # the date itself goes no further
    )


@router.get("/shadow-xi", response_model=ShadowXI, dependencies=READING)
def my_shadow_xi(user: SignedIn, connection: ReadConnection):
    """The formation, its slots, the shortlist and the numbers above the pitch."""
    today = age.today()
    formation = shadow_repository.formation(connection, user["user_id"])
    slots = shadow_rules.FORMATIONS[formation]
    placed, shortlist = {}, []
    for row in shadow_repository.saved_players(
        connection, user_id=user["user_id"], born_by=born_by()
    ):
        if row["slot"] in slots:
            placed[row["slot"]] = row
        else:
            shortlist.append(saved_player(row, today))

    players = {slot: saved_player(row, today) for slot, row in placed.items()}
    return ShadowXI(
        formation=formation,
        fit_caption=shadow_rules.FIT_CAPTION,
        slots=[
            SlotOut(
                slot=slot, player=players.get(slot),
                fit=shadow_rules.fit(slot, placed[slot]) if slot in placed else None,
            )
            for slot in slots
        ],
        shortlist=shortlist,
        stats=SquadStats(**shadow_rules.summary(
            [player.model_dump() for player in players.values()]
        )),
    )


@router.put("/shadow-xi/players/{public_id}", status_code=204, dependencies=CHANGING)
def save_player(public_id: str, body: NoBody, user: SignedIn, connection: Connection):
    """Save a player to the shortlist. Saving again changes nothing."""
    target = _uuid(public_id)
    count_new_save(connection, user, target)
    with connection.transaction():
        profile_id = lock_player_to_save(connection, user, target)
        shadow_repository.save(connection, user_id=user["user_id"], profile_id=profile_id)
    return Response(status_code=204)


@router.delete("/shadow-xi/players/{public_id}", status_code=204, dependencies=REMOVING)
def remove_player(public_id: str, user: SignedIn, connection: Connection):
    """Remove from the shortlist and the pitch."""
    target = _uuid(public_id)
    if target is not None:
        with connection.transaction():
            shadow_repository.lock_scout(connection, user["user_id"])
            shadow_repository.remove(connection, user_id=user["user_id"], public_id=target)
    return Response(status_code=204)


@router.put("/shadow-xi/slots/{slot}", status_code=204, dependencies=CHANGING)
def fill_slot(slot: str, body: SlotIn, user: SignedIn, connection: Connection):
    """Put a player in a slot, or move them there. It saves them if needed."""
    check_slot(connection, user, slot)
    target = _uuid(body.public_id)
    count_new_save(connection, user, target)
    with connection.transaction():
        profile_id = lock_player_to_save(connection, user, target)
        check_slot(connection, user, slot)  # again: the formation cannot change now
        shadow_repository.place(
            connection, user_id=user["user_id"], profile_id=profile_id, slot=slot
        )
    return Response(status_code=204)


@router.delete("/shadow-xi/slots/{slot}", status_code=204, dependencies=REMOVING)
def empty_slot(slot: str, user: SignedIn, connection: Connection):
    """Take the player off the pitch. They stay saved."""
    with connection.transaction():
        shadow_repository.lock_scout(connection, user["user_id"])
        check_slot(connection, user, slot)
        shadow_repository.clear_slot(connection, user_id=user["user_id"], slot=slot)
    return Response(status_code=204)
