"""A player's own profile: read it, start it, change it.

Only players can use these. A signed-out caller gets 401, a scout or admin 403.
Every change must come from our own pages (Origin) and be JSON. Nothing here is
public: a draft is visible to its owner only. The public routes are in
app/talents/public.py.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.security import Connection, check_origin, require_json, require_role
from app.services import rate_limit
from app.talents import (
    age, clips, errors, limits, profile_rules, quiz_rules, repository, shadow_repository,
    signal_rules,
)
from app.talents.schemas import (
    ClipOut, ClipsIn, ClipsOut, NoBody, OwnProfile, OwnTalent, ProfilePatch, QuizIn, QuizOut,
    SignalIn, SignalOut,
)

# The headers on these answers come from app.talents.routing, set up in app.main.
router = APIRouter(prefix="/talents", tags=["talents"], dependencies=[Depends(check_origin)])

Player = Annotated[dict, Depends(require_role("player"))]

NO_SIGNAL = {
    "status": None, "play_areas": [], "available_from": None, "open_to_trials": False,
}


def own_talent(connection, user, row):
    """The answer for this person's profile row, or {profile: null} if there is none."""
    if row is None:
        return OwnTalent(profile=None)
    signal = repository.get_signal(connection, row["profile_id"]) or NO_SIGNAL
    clips = repository.get_clips(connection, row["profile_id"])
    fields = {name: row[name] for name in OwnProfile.model_fields if name in row}
    profile = OwnProfile(
        **fields,
        age=age.age_on(row["date_of_birth"]),  # the date itself goes no further
        email_verified=user["email_verified"],
        missing=profile_rules.missing_fields(row),
        signal=SignalOut(**signal),
        clips=[ClipOut(**clip) for clip in clips],
    )
    return OwnTalent(profile=profile)


@router.get("/me", response_model=OwnTalent)
def my_profile(user: Player, connection: Connection):
    return own_talent(connection, user, repository.get_profile(connection, user["user_id"]))


@router.patch("/me/profile", response_model=OwnTalent, dependencies=[Depends(require_json)])
def edit_my_profile(body: ProfilePatch, user: Player, connection: Connection):
    # Counted before anything else, so a flood cannot get past the limit unnoticed.
    try:
        limits.count_profile_write(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    sent = {name: getattr(body, name) for name in body.model_fields_set}
    with connection.transaction():  # all of it or none of it
        repository.ensure_profile(connection, user["user_id"])
        current = repository.lock_profile(connection, user["user_id"])
        if current is None:  # the account was deleted a moment ago
            raise HTTPException(status_code=401, detail="Not signed in.")
        outcome = profile_rules.validate_patch(sent, current)
        if outcome.problems:
            # Leaving the block undoes the draft too, if this was the first call.
            raise errors.unprocessable(outcome.problems)
        repository.update_profile(connection, current["profile_id"], outcome.changes)
    return own_talent(connection, user, repository.get_profile(connection, user["user_id"]))


@router.post("/me/publish", response_model=OwnTalent, dependencies=[Depends(require_json)])
def publish_my_profile(body: NoBody, user: Player, connection: Connection):
    """Go public. Needs a verified email, age 18 or over, and the required fields."""
    try:
        limits.count_publish_action(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    with connection.transaction():
        current = repository.lock_profile(connection, user["user_id"])
        if current is not None and current["status"] == "published":
            return own_talent(connection, user, current)  # already public: change nothing
        # Without a profile every field is missing, and no draft is made by a refusal.
        profile = current or {}
        adult = current is not None and age.is_adult(current["date_of_birth"])
        missing = profile_rules.missing_fields(profile)
        if not user["email_verified"] or not adult or missing:
            raise errors.cannot_publish(user["email_verified"], adult or current is None, missing)
        repository.set_status(connection, current["profile_id"], "published")
    return own_talent(connection, user, repository.get_profile(connection, user["user_id"]))


@router.post("/me/unpublish", response_model=OwnTalent, dependencies=[Depends(require_json)])
def unpublish_my_profile(body: NoBody, user: Player, connection: Connection):
    """Back to a draft. Everything stays; only the public view goes."""
    try:
        limits.count_publish_action(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    with connection.transaction():
        current = repository.lock_profile(connection, user["user_id"])
        if current is not None and current["status"] == "published":
            repository.set_status(connection, current["profile_id"], "draft")
            shadow_repository.player_hidden(connection, user_id=user["user_id"])
    return own_talent(connection, user, repository.get_profile(connection, user["user_id"]))


def signal_of(connection, profile_id):
    return SignalOut(**(repository.get_signal(connection, profile_id) or NO_SIGNAL))


@router.get("/me/signal", response_model=SignalOut)
def my_signal(user: Player, connection: Connection):
    row = repository.get_profile(connection, user["user_id"])
    if row is None:
        raise errors.profile_required()
    return signal_of(connection, row["profile_id"])


@router.put("/me/signal", response_model=SignalOut, dependencies=[Depends(require_json)])
def replace_my_signal(body: SignalIn, user: Player, connection: Connection):
    """Replace the whole signal. It needs a profile, draft or public, and makes none."""
    try:
        limits.count_profile_write(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    status = signal_rules.clean_status(body.status)
    areas = signal_rules.clean_play_areas(body.play_areas)
    month = signal_rules.clean_available_from(body.available_from, age.today())
    problems = [
        profile_rules.Problem(field, checked.error, signal_rules.message(checked.error))
        for field, checked in (
            ("status", status), ("play_areas", areas), ("available_from", month)
        )
        if not checked.ok
    ]
    if problems:
        raise errors.unprocessable(problems)

    with connection.transaction():
        current = repository.lock_profile(connection, user["user_id"])
        if current is None:
            raise errors.profile_required()
        repository.save_signal(
            connection, current["profile_id"], status.value, areas.value, month.value
        )
    return signal_of(connection, current["profile_id"])


def quiz_of(connection, user_id):
    return QuizOut(answers=quiz_rules.known(repository.get_quiz_answers(connection, user_id)))


@router.get("/me/quiz", response_model=QuizOut)
def my_quiz(user: Player, connection: Connection):
    return quiz_of(connection, user["user_id"])


@router.put("/me/quiz", response_model=QuizOut, dependencies=[Depends(require_json)])
def replace_my_quiz(body: QuizIn, user: Player, connection: Connection):
    """Replace all the answers. No profile is needed, and none is made or changed."""
    try:
        limits.count_profile_write(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    problems = [
        profile_rules.Problem(field, checked.error, quiz_rules.message(checked.error))
        for field, checked in quiz_rules.clean_answers(body.answers)
    ]
    if problems:
        raise errors.unprocessable(problems)

    with connection.transaction():
        repository.replace_quiz_answers(connection, user["user_id"], body.answers)
    return quiz_of(connection, user["user_id"])


@router.put("/me/clips", response_model=ClipsOut, dependencies=[Depends(require_json)])
def replace_my_clips(body: ClipsIn, user: Player, connection: Connection):
    """Replace the whole list of clip links (three at most). It needs a profile."""
    try:
        limits.count_clip_write(connection, user["user_id"])
    except rate_limit.Limited as limited:
        raise errors.too_many(limited)

    checked, problems = clips.check_clip_links(body.urls)
    if problems:
        raise errors.bad_clips(problems, clips.message)

    with connection.transaction():
        current = repository.lock_profile(connection, user["user_id"])
        if current is None:
            raise errors.profile_required()
        repository.replace_clips(connection, current["profile_id"], checked)
        saved = repository.get_clips(connection, current["profile_id"])
    return ClipsOut(clips=[ClipOut(**clip) for clip in saved])
