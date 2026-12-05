// What the Pro database API sends. Keep in step with backend/app/schemas.py.
// null means Unknown.

/**
 * Last day of the imported club matches. The API does not send it:
 * update it by hand after a new import (see backend/docs/data-notes.md).
 */
export const CLUB_MATCHES_CUTOFF = '24 May 2026';

/**
 * The season behind "active": the source lists the player for it. That says
 * nothing about matches. Keep in step with ACTIVE_SINCE_SEASON in
 * backend/app/repositories/players.py.
 */
export const LISTED_SEASON = 2025;

// The only values the API accepts as filters.
export const POSITIONS = ['Goalkeeper', 'Defender', 'Midfield', 'Attack'];
export const FEET = ['right', 'left', 'both'];

// Who Similar Players covers. Keep in step with backend/app/services/similarity.py.
export const SIMILAR_MIN_APPEARANCES = 100;
export const SIMILAR_POSITIONS = ['Defender', 'Midfield', 'Attack'];

export interface Club {
  club_id: number;
  name: string;
}

export interface PlayerSummary {
  player_id: number;
  name: string;
  age: number;
  country_of_citizenship: string | null;
  position: string | null;
  sub_position: string | null;
  foot: string | null;
  current_club: Club | null;
  last_known_club_name: string | null; // only when current_club is null
  active: boolean; // listed for LISTED_SEASON
  last_season: number;
  has_recent_match: boolean; // false: our data has no club match since 2024
}

export interface BatchPlayer extends PlayerSummary {
  last_name: string | null; // as the source gives it, never worked out from name
}

/** GET /players/batch: only the requested players we may show. */
export interface PlayerBatch {
  source: string;
  items: BatchPlayer[];
}

export interface PlayerList {
  source: string;
  page: number;
  page_size: number;
  total: number;
  items: PlayerSummary[];
}

/** Totals over the recorded club matches. All null when there are none. */
export interface Statistics {
  scope: string;
  appearances: number | null;
  goals: number | null;
  assists: number | null;
  goals_per_appearance: number | null;
  assists_per_appearance: number | null;
  minutes_played: number | null;
  yellow_cards: number | null;
  red_cards: number | null;
  first_match_date: string | null; // "2024-08-17"
  last_match_date: string | null;
}

export interface PlayerProfile extends PlayerSummary {
  source: string;
  first_name: string | null;
  last_name: string | null;
  height_in_cm: number | null;
  statistics: Statistics;
}

/** A player as Similar Players sends them: never without these numbers. */
export interface ComparedPlayer extends PlayerSummary {
  appearances: number;
  goals_per_appearance: number;
  assists_per_appearance: number;
}

export interface SimilarPlayer extends ComparedPlayer {
  rank: number; // 1 is the closest
  distance: number;
  similarity: number; // for ranking only: never shown
}

export interface SimilarPlayers {
  source: string;
  scope: string;
  model: string;
  limitations: string[];
  player: ComparedPlayer;
  items: SimilarPlayer[];
}

/** "right" -> "Right";a missing value -> "Unknown". */
export function label(value: string | null): string {
  return value ? value[0].toUpperCase() + value.slice(1) : 'Unknown';
}
