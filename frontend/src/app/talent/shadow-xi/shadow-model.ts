/** The API's answers as the Shadow XI view writes them. No Angular in here. */
import { footLabel, initials, shortCode } from '../talent-labels';
import { SavedPlayer, ShadowXi, Suggestions } from './shadow-types';
import type { ShadowPlayer, ShadowViewModel } from './shadow-view';

/** The API's limit on saved players (shadow_rules.MOST_SAVED). */
export const MOST_SAVED = 50;

/**
 * "Nour Ayari" as "Nour A.": the first word and the initial of the last (D12).
 * Words that do not start with a letter, such as "(fictional)", are passed over.
 */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  const lettered = words.filter((word) => /^\p{L}/u.test(word));
  if (lettered.length < 2) return lettered[0] ?? words.join(' ');
  return `${lettered[0]} ${Array.from(lettered.at(-1)!)[0].toUpperCase()}.`;
}

function shadowPlayer(player: SavedPlayer, line: (string | number)[]): ShadowPlayer {
  const name = shortName(player.display_name);
  return {
    id: player.public_id,
    initials: initials(name),
    name,
    fullName: player.display_name,
    line: line.join(' · '),
  };
}

/** "LB · left foot · 18 · Bizerte", as a suggestion is drawn. */
const fullLine = (player: SavedPlayer) =>
  shadowPlayer(player, [
    shortCode(player.position),
    footLabel(player.strong_foot).toLowerCase(),
    player.age,
    player.city,
  ]);

/** "ST · 19 · Gabès", as a shortlist row is drawn. */
const briefLine = (player: SavedPlayer) =>
  shadowPlayer(player, [shortCode(player.position), player.age, player.city]);

export type Squad = Pick<
  ShadowViewModel,
  | 'formation'
  | 'filled'
  | 'averageAge'
  | 'leftFooted'
  | 'slots'
  | 'shortlist'
  | 'fitCaption'
  | 'listFull'
>;

export function squadModel(xi: ShadowXi): Squad {
  const { filled, average_age, left_footed } = xi.stats;
  return {
    formation: xi.formation,
    filled,
    // An empty pitch has no average: never 0 (D13).
    averageAge: average_age === null ? '—' : average_age.toFixed(1),
    leftFooted: left_footed,
    slots: xi.slots.map(({ slot, player }) => ({ slot, player: player && fullLine(player) })),
    shortlist: xi.shortlist.map(briefLine),
    fitCaption: xi.fit_caption,
    listFull: filled + xi.shortlist.length >= MOST_SAVED,
  };
}

export const suggestionRows = (answer: Suggestions): ShadowViewModel['suggestions'] =>
  answer.items.map((item) => ({ ...fullLine(item), fit: item.fit }));
