import { CLUB_MATCHES_CUTOFF, PlayerSummary } from './pro-api';

// How Pro database values are written on screen, and what counts as a name
// search. Shared by the pages, so they all behave the same way.

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC', // "2024-08-17" must not become the 16th west of London
});

/** A missing number is "Unknown", never 0. */
export function count(value: number | null): string {
  return value === null ? 'Unknown' : value.toLocaleString('en-GB');
}

/** A per-appearance rate with two decimals. */
export function rate(value: number | null): string {
  return value === null ? 'Unknown' : value.toFixed(2);
}

/** "2024-08-17" -> "17 August 2024". */
export function day(value: string | null): string {
  return value ? DATE.format(new Date(value)) : 'Unknown';
}

/**
 * The club to show, with the label that says how far to trust it. "Listed" is
 * what the source lists now; "Last known" is older or recovered information.
 */
export function clubOf({ active, current_club, last_known_club_name }: PlayerSummary): {
  label: 'Listed club' | 'Last known club' | 'Club';
  name: string;
} {
  const name = current_club?.name ?? last_known_club_name;
  if (!name) return { label: 'Club', name: 'Unknown' };
  return { label: current_club && active ? 'Listed club' : 'Last known club', name };
}

/**
 * What "active" really means: the season the source lists the player for.
 * It is not a claim that the player is playing.
 */
export function listing({ active, last_season }: PlayerSummary): string {
  return active ? `Season ${last_season}` : `Last listed ${last_season}`;
}

/** The one line every Pro page uses to say what its numbers cover. */
export const CLUB_MATCHES_SCOPE = `Club matches to ${CLUB_MATCHES_CUTOFF}`;

// For has_recent_match: false. Both speak about our data only, never about
// whether the player played. The date is RECENT_SINCE in the backend.
export const NO_RECENT_MATCH_WARNING =
  'No club match on record since January 2024. Our data may be incomplete.';
export const NO_RECENT_MATCH_TAG = 'No match on record since 2024';

/**
 * Characters in the longest part of a name that cannot wrap. A line may end after
 * a space or a hyphen. Headings use this to shrink long names until they fit.
 */
export function longestPart(text: string): number {
  const parts = text.split(/(?<=-)|\s+/);
  return Math.max(...parts.map((part) => Array.from(part).length));
}

/** The name to search for, or '' when the API would refuse it as too short or long. */
export function searchTerm(typed: unknown): string {
  if (typeof typed !== 'string') return '';
  // Array.from counts characters the way the API does.
  const characters = Array.from(typed.replaceAll('\0', '').trim()).slice(0, 100);
  return characters.length < 2 ? '' : characters.join('').trim();
}
