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

/** "right" -> "Right"; a missing value -> "Unknown". */
export function label(value: string | null): string {
  return value ? value[0].toUpperCase() + value.slice(1) : 'Unknown';
}
