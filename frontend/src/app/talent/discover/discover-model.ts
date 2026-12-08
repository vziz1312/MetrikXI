/** What core/Discover shows, built from the filters and the API's answer. */
import { COUNTRIES } from '../countries';
import { FEET, initials, shortCode } from '../talent-labels';
import { TalentCard } from '../talent-types';
import { POSITION_CHOICES, Query } from './filters';

export interface Choice {
  /** What goes in the address. */
  value: string;
  label: string;
  on: boolean;
}

export interface Card {
  /** null only in the design build, where a card goes nowhere. */
  link: string[] | null;
  initials: string;
  name: string;
  line: string;
  clip: boolean;
  clipLabel: string;
  tags: string[];
  /** The artboard's match score and highlighted card. The API has no such thing. */
  fit?: string;
  top?: boolean;
}

export interface DiscoverModel {
  eyebrow: string;
  searchLabel: string;
  q: string;
  positions: Choice[];
  feet: Choice[];
  ageMin: string;
  ageMax: string;
  ageError: string;
  placeLabel: string;
  city: string;
  /** null in the design build: the artboard draws no country list. */
  countries: { code: string; options: readonly (readonly [string, string])[] } | null;
  /** "Whole region", offered once a country is chosen. */
  region: boolean | null;
  mustHave: Choice[];
  signals: Choice[];
  /** The artboard's "Save as radar". Not on the real site yet. */
  radar: boolean;
  title: string;
  sorts: Choice[];
}

export function discoverModel(query: Query, ageError: string): DiscoverModel {
  const choice = (value: string, label: string, chosen: string | undefined): Choice => ({
    value,
    label,
    on: value === chosen,
  });
  return {
    eyebrow: 'Discover · self-reported',
    searchLabel: 'Search by name',
    q: query.q ?? '',
    positions: POSITION_CHOICES.map((code) => choice(code, shortCode(code), query.position)),
    feet: FEET.map(([value, label]) => choice(value, label, query.foot)),
    ageMin: query.age_min ?? '',
    ageMax: query.age_max ?? '',
    ageError,
    placeLabel: 'City',
    city: query.city ?? '',
    countries: { code: query.country ?? '', options: COUNTRIES },
    region: query.country ? query.area === 'region' : null,
    mustHave: [choice('true', 'Video', query.has_clip)],
    signals: [choice('true', 'Open to trials', query.open_to_trials)],
    radar: false,
    title: 'Talents that fit',
    sorts: [{ value: 'newest', label: 'Newest', on: true }],
  };
}

export function cardFor(talent: TalentCard): Card {
  return {
    link: ['/open-talent', talent.public_id],
    initials: initials(talent.display_name),
    name: talent.display_name,
    line: [shortCode(talent.position), talent.strong_foot, talent.age, talent.city].join(' · '),
    clip: talent.has_clip,
    clipLabel: 'Has a clip',
    tags: talent.open_to_trials ? ['Trials'] : [],
  };
}
