"""What the talent API accepts and returns.

Answers list every field they may contain. A field that is not listed here is
never sent: not the email address, not the date of birth, not the account's ID,
not reports. Quiz answers are sent only to the player who gave them. Every value on a profile is self-reported, and
the answer says so.
"""

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StrictStr

# Only to cut off a huge value early. The real limits, and their messages, are in
# app/talents/text.py and the other rule modules.
LongestText = Annotated[StrictStr, Field(max_length=2000)]
Code = Annotated[StrictStr, Field(max_length=10)]
Number = Annotated[StrictInt, Field(ge=-1_000_000, le=1_000_000)]

SOURCE = "Self-reported"


class ProfilePatch(BaseModel):
    """Only the fields that are sent change. null clears a field that may be empty.

    A field this model does not list (status, an ID, a date of birth, anything)
    is an error, not ignored.
    """

    model_config = ConfigDict(extra="forbid")

    display_name: LongestText | None = None
    position: Code | None = None
    secondary_positions: Annotated[list[Code], Field(max_length=20)] | None = None
    strong_foot: Code | None = None
    city: LongestText | None = None
    country: Code | None = None
    current_club: LongestText | None = None
    height_cm: Number | None = None
    pace: Number | None = None
    dribbling: Number | None = None
    passing: Number | None = None
    finishing: Number | None = None
    physical: Number | None = None
    bio: LongestText | None = None
    public_link: StrictBool | None = None


class NoBody(BaseModel):
    """What publish and unpublish take: an empty JSON object, nothing else."""

    model_config = ConfigDict(extra="forbid")


class SignalOut(BaseModel):
    status: str | None  # trials, abroad, not, or null for not chosen
    play_areas: list[str]
    available_from: date | None
    open_to_trials: bool


class ClipOut(BaseModel):
    url: str
    platform: str


class SignalIn(BaseModel):
    """The whole signal. Everything is sent every time: what is left out is not kept.

    open_to_trials is not taken: it follows from the status.
    """

    model_config = ConfigDict(extra="forbid")

    status: Code | None
    play_areas: Annotated[list[Code], Field(max_length=20)]
    available_from: Annotated[StrictStr, Field(max_length=20)] | None


class ClipsIn(BaseModel):
    """The whole list of clip links, up to three. An empty list removes them all."""

    model_config = ConfigDict(extra="forbid")

    urls: Annotated[list[LongestText], Field(max_length=30)]


class ClipsOut(BaseModel):
    clips: list[ClipOut]


class QuizIn(BaseModel):
    """All the quiz answers, question key to answer key. An empty object removes them.

    The values are not typed here: an error from this model would repeat the key
    that was sent. app/talents/quiz_rules.py checks both.
    """

    model_config = ConfigDict(extra="forbid")

    answers: Annotated[dict[str, Any], Field(max_length=20)]


class QuizOut(BaseModel):
    """A player's own answers. No other answer anywhere carries them."""

    answers: dict[str, str]


class PublicListItem(BaseModel):
    """One published profile in the list. No skills and no bio here."""

    source: str = SOURCE
    public_id: UUID
    display_name: str
    position: str
    secondary_positions: list[str]
    strong_foot: str
    age: int
    city: str
    country: str
    current_club: str | None
    open_to_trials: bool
    has_clip: bool


class PublicList(BaseModel):
    """A page of the list. There is no total on purpose."""

    items: list[PublicListItem]
    has_next: bool


class PublicProfile(BaseModel):
    """One published profile, as someone other than its owner sees it."""

    source: str = SOURCE
    public_id: UUID
    display_name: str
    position: str
    secondary_positions: list[str]
    strong_foot: str
    age: int
    city: str
    country: str
    current_club: str | None
    height_cm: int | None
    pace: int | None
    dribbling: int | None
    passing: int | None
    finishing: int | None
    physical: int | None
    bio: str | None
    signal: SignalOut
    clips: list[ClipOut]


class TwinItem(BaseModel):
    """One twin of a player: a published profile and how close its skills are."""

    public_id: UUID
    display_name: str
    position: str
    strong_foot: str
    age: int
    city: str
    similarity: int  # 81 to 100, from the two players' self-rated skills only
    skills_compared: int  # how many of the five both have rated
    shared_skills: list[str]  # the closest skills, closest first, two at most
    same_foot: bool


class TwinsOut(BaseModel):
    """A player's twins. `total` counts every twin, `items` holds the closest ones."""

    source: str = SOURCE
    state: Literal["ok", "goalkeeper", "not_enough_skills"]
    total: int
    items: list[TwinItem]


class OwnProfile(BaseModel):
    """A player's own profile, draft or published."""

    source: str = SOURCE
    public_id: UUID  # the ID in the profile's public address
    status: Literal["draft", "published"]
    display_name: str | None
    position: str | None
    position_group: str | None
    secondary_positions: list[str]
    strong_foot: str | None
    age: int  # worked out from the private date of birth, which is never sent
    city: str | None
    country: str | None
    current_club: str | None
    height_cm: int | None
    pace: int | None
    dribbling: int | None
    passing: int | None
    finishing: int | None
    physical: int | None
    bio: str | None
    # Once published: may someone who is not a scout or an admin open it by its address?
    public_link: bool
    published_at: datetime | None
    updated_at: datetime
    email_verified: bool  # publishing needs a confirmed address
    missing: list[str]  # fields still needed before the profile can be published
    signal: SignalOut
    clips: list[ClipOut]


class OwnTalent(BaseModel):
    profile: OwnProfile | None  # null until the player starts one


# --- Shadow XI. A scout's own squad. ----------------------------------------


class SlotIn(BaseModel):
    """Who to put in a slot. Anything that is not a profile's ID is a 404."""

    model_config = ConfigDict(extra="forbid")

    public_id: str


class SavedPlayer(BaseModel):
    """A saved player as the scout sees one. What the list shows, and no more."""

    public_id: UUID
    display_name: str
    position: str
    strong_foot: str
    age: int
    city: str


class SlotOut(BaseModel):
    slot: str
    player: SavedPlayer | None
    fit: int | None  # null for an empty slot, a goalkeeper's, or an unrated skill


class SquadStats(BaseModel):
    """Of the players on the pitch only."""

    filled: int
    average_age: float | None
    left_footed: int


class ShadowXI(BaseModel):
    source: str = SOURCE
    formation: str
    fit_caption: str
    slots: list[SlotOut]
    shortlist: list[SavedPlayer]
    stats: SquadStats
