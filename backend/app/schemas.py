"""What the API returns. A field that is not listed here is never sent.

null means Unknown.
"""

from datetime import date

from pydantic import BaseModel


class Club(BaseModel):
    club_id: int
    name: str


class PlayerSummary(BaseModel):
    player_id: int
    name: str
    age: int
    country_of_citizenship: str | None
    position: str | None
    sub_position: str | None
    foot: str | None
    current_club: Club | None
    last_known_club_name: str | None  # only when current_club is null
    active: bool
    last_season: int
    has_recent_match: bool  # false: our data has no club match since 2024


class PlayerList(BaseModel):
    source: str = "Pro database"
    page: int
    page_size: int
    total: int
    items: list[PlayerSummary]


class BatchPlayer(PlayerSummary):
    last_name: str | None  # never guessed from name


class PlayerBatch(BaseModel):
    source: str = "Pro database"
    items: list[BatchPlayer]  # only the requested players we may show


class Statistics(BaseModel):
    scope: str = "Club matches only"
    appearances: int | None
    goals: int | None
    assists: int | None
    goals_per_appearance: float | None
    assists_per_appearance: float | None
    minutes_played: int | None
    yellow_cards: int | None
    red_cards: int | None
    first_match_date: date | None
    last_match_date: date | None


class PlayerProfile(PlayerSummary):
    source: str = "Pro database"
    first_name: str | None
    last_name: str | None
    height_in_cm: int | None
    statistics: Statistics


class ComparedPlayer(PlayerSummary):
    appearances: int
    goals_per_appearance: float
    assists_per_appearance: float


class SimilarPlayer(ComparedPlayer):
    rank: int
    distance: float
    similarity: float  # for ranking; never a percentage match


class SimilarPlayers(BaseModel):
    source: str = "Pro database"
    scope: str = "Club matches only"
    model: str
    limitations: list[str]
    player: ComparedPlayer
    items: list[SimilarPlayer]


# --- Accounts. Never includes the password, its hash or the date of birth. ---


class SessionUser(BaseModel):
    display_name: str
    role: str  # scout, player or admin
    email_verified: bool
    scout_verified: bool  # checked by MetrikXI; always false for anyone but a scout


class CurrentUser(SessionUser):
    """What /auth/me sends. The email address appears here and nowhere else."""

    email: str


class Message(BaseModel):
    message: str
