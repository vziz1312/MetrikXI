/**
 * The Discover filters. The address holds them, under the API's own names, so a
 * search can be gone back to. Anyone can type an address, so only values the API
 * accepts are ever sent. No Angular in here.
 */
import { COUNTRIES } from '../countries';
import { TalentFilters } from '../talent-types';

/** The drawn seven, then RB, DM and AM so that every spot on the editor's pitch is here. */
export const POSITION_CHOICES = [
  'LW',
  'RW',
  'ST',
  'CM',
  'CB',
  'LB',
  'GK',
  'RB',
  'CDM',
  'CAM',
] as const;

export const YOUNGEST = 18;
export const OLDEST = 60;
export const LAST_PAGE = 100;
export const LONGEST_SEARCH = 60;
export const LONGEST_CITY = 80;

/** The query part of the address, as text. */
export type Query = Partial<Record<FilterName, string>>;
export type FilterName =
  | 'q'
  | 'position'
  | 'foot'
  | 'age_min'
  | 'age_max'
  | 'city'
  | 'country'
  | 'area'
  | 'has_clip'
  | 'open_to_trials'
  | 'page';

export interface Search {
  filters: TalentFilters;
  /** Why an age is not being used, for the line under its box. */
  ageError: string;
}

const typed = (value: string | undefined, longest: number): string =>
  // Control characters are not text the database accepts.
  (value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, longest)
    .trim();

const years = (value: string | undefined): number | null => {
  if (!value) return null;
  const number = /^[0-9]{2}$/.test(value) ? Number(value) : NaN;
  return number >= YOUNGEST && number <= OLDEST ? number : NaN;
};

export function searchFrom(query: Query): Search {
  const filters: TalentFilters = {};
  const q = typed(query.q, LONGEST_SEARCH);
  if (q) filters.q = q;
  if ((POSITION_CHOICES as readonly string[]).includes(query.position ?? '')) {
    filters.position = query.position;
  }
  if (query.foot === 'left' || query.foot === 'right' || query.foot === 'both') {
    filters.foot = query.foot;
  }

  const youngest = years(query.age_min);
  const oldest = years(query.age_max);
  let ageError = '';
  if (Number.isNaN(youngest) || Number.isNaN(oldest)) {
    ageError = `Ages go from ${YOUNGEST} to ${OLDEST}.`;
  }
  if (youngest && oldest && youngest > oldest) {
    ageError = 'The youngest age is above the oldest.';
  } else {
    if (youngest) filters.age_min = youngest;
    if (oldest) filters.age_max = oldest;
  }

  const city = typed(query.city, LONGEST_CITY);
  if (city) filters.city = city;
  if (COUNTRIES.some(([code]) => code === query.country)) {
    filters.country = query.country;
    if (query.area === 'region') filters.area = 'region';
  }
  if (query.has_clip === 'true') filters.has_clip = true;
  if (query.open_to_trials === 'true') filters.open_to_trials = true;

  const page = Number(query.page);
  if (Number.isInteger(page) && page > 1 && page <= LAST_PAGE) filters.page = page;
  return { filters, ageError };
}

/** The query after a change. An empty value takes the filter off; the page starts again. */
export function changed(query: Query, change: Query): Query {
  const next: Query = { ...query, page: undefined, ...change };
  if (!next.country) next.area = undefined; // the API needs a country for the region
  return Object.fromEntries(Object.entries(next).filter(([, value]) => value));
}
