// What the Pro database API sends. Keep in step with backend/app/schemas.py.
// null means Unknown.

/**
 * Last day of the imported club matches. The API does not send it:
 * update it by hand after a new import (see backend/docs/data-notes.md).
 */
export const CLUB_MATCHES_CUTOFF = '24 May 2026';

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
  active: boolean;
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
  last_season: number;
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
