/**
 * The signal's words and small rules: the three choices, the places, the month.
 * The Signal page and the profile both read them here. No Angular in here.
 */
import { COUNTRIES, regionOf } from '../countries';
import { PlayArea, Signal, SignalStatus } from '../talent-types';

export const STATUS_LABELS: Record<SignalStatus, string> = {
  trials: 'Open to trials',
  abroad: 'Open to clubs abroad',
  not: 'Not right now',
};

/** Countries that take "the" in a sentence: "in the Netherlands". */
const WITH_THE = new Set(
  'AE AX BS CC CD CF CG CK DO FK FO GB GM IM KM KY MH MP MV NL PH PN SB SC TC US VG VI'.split(' '),
);

/** The country as written inside a sentence, or null for one not on the list. */
function countryName(code: string | null | undefined): string | null {
  const name = COUNTRIES.find(([known]) => known === code)?.[1];
  if (!name) return null;
  return WITH_THE.has(code!) ? `the ${name}` : name;
}

/** The three cards of features/Signal, in its order. */
export function statusChoices(country: string | null | undefined) {
  const home = countryName(country) ?? 'your country';
  const choice = (id: SignalStatus, line: string) => ({ id, title: STATUS_LABELS[id], line });
  return [
    choice('trials', 'I want a trial or a training session.'),
    choice('abroad', `I can move for the right club, outside ${home} too.`),
    choice('not', 'Keep my profile visible, but no new requests for now.'),
  ];
}

interface Place {
  city: string | null;
  country: string | null;
}

/**
 * The places a player can choose, named after their own city and country. One
 * with no value is not offered, and neither is a region that is already there
 * as "Europe" or "Gulf".
 */
export function areaChoices({ city, country }: Place): { value: PlayArea; label: string }[] {
  const name = countryName(country);
  const region = country ? regionOf(country) : null;
  const offered: [PlayArea, string | null][] = [
    ['city', city],
    ['country', name && `Anywhere in ${name}`],
    ['region', region === 'Europe' || region === 'Gulf' ? null : region],
    ['europe', 'Europe'],
    ['gulf', 'Gulf'],
  ];
  return offered.flatMap(([value, label]) => (label ? [{ value, label }] : []));
}

/** A saved "region" that is Europe or the Gulf is shown as that chip. */
export function ownRegion(areas: PlayArea[], country: string | null): PlayArea[] {
  const region = country ? regionOf(country) : null;
  const same = region === 'Europe' ? 'europe' : region === 'Gulf' ? 'gulf' : null;
  if (!same) return areas;
  return [...new Set(areas.map((area) => (area === 'region' ? same : area)))];
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2027-01-01" as "January 2027". Empty for no month. */
export function monthText(stored: string | null): string {
  const found = /^(\d{4})-(\d{2})/.exec(stored ?? '');
  const name = found && MONTHS[Number(found[2]) - 1];
  return name ? `${name} ${found[1]}` : '';
}

/**
 * "January 2027" as the API's "2027-01". null for an empty box, undefined for
 * words that are not a month and a year.
 */
export function monthValue(typed: string): string | null | undefined {
  const text = typed.trim();
  if (!text) return null;
  const found = /^([a-z]+)\s+(\d{4})$/i.exec(text);
  const month = found
    ? MONTHS.findIndex((name) => name.toLowerCase() === found[1].toLowerCase())
    : -1;
  return month < 0 ? undefined : `${found![2]}-${String(month + 1).padStart(2, '0')}`;
}

/** Whether a stored month is before the current one. */
export function monthPassed(stored: string | null, today = new Date()): boolean {
  if (!stored) return false;
  const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return stored.slice(0, 7) < now;
}

/**
 * The profile's "Can play in" and "Available from". Nothing for "Not right now",
 * and no month that has passed: the same as the API sends to others.
 */
export function signalRows(signal: Signal, place: Place): { label: string; value: string }[] {
  if (signal.status === 'not') return [];
  const areas = ownRegion(signal.play_areas, place.country);
  const places = areaChoices(place)
    .filter((choice) => areas.includes(choice.value))
    .map((choice) => choice.label);
  const month = monthPassed(signal.available_from) ? '' : monthText(signal.available_from);
  return [
    { label: 'Can play in', value: places.join(', ') },
    { label: 'Available from', value: month },
  ].filter((row) => row.value);
}
