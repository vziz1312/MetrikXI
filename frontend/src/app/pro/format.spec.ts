import {
  CLUB_MATCHES_SCOPE,
  NO_RECENT_MATCH_TAG,
  NO_RECENT_MATCH_WARNING,
  clubOf,
  count,
  day,
  listing,
  longestPart,
  rate,
  searchTerm,
} from './format';
import { PlayerSummary } from './pro-api';

// Every number and name here is invented.
describe('count', () => {
  it('says Unknown for a missing number, but keeps a real 0', () => {
    expect(count(null)).toBe('Unknown');
    expect(count(0)).toBe('0');
  });

  it('separates thousands', () => {
    expect(count(12345)).toBe('12,345');
  });
});

describe('rate', () => {
  it('says Unknown for a missing rate, but keeps a real 0', () => {
    expect(rate(null)).toBe('Unknown');
    expect(rate(0)).toBe('0.00');
  });

  it('shows two decimals', () => {
    expect(rate(0.25)).toBe('0.25');
    expect(rate(1 / 3)).toBe('0.33');
  });
});

describe('day', () => {
  it('writes the date in words, without shifting it by time zone', () => {
    expect(day('2024-08-17')).toBe('17 August 2024');
    expect(day('2024-01-01')).toBe('1 January 2024');
  });

  it('says Unknown for a missing date', () => {
    expect(day(null)).toBe('Unknown');
    expect(day('')).toBe('Unknown');
  });
});

describe('longestPart', () => {
  it.each([
    ['Alpha', 5],
    ['Test Longername', 10],
    ['Madeup-Ab', 7], // "Madeup-", the hyphen stays on the first line
    ['', 0],
  ])('of "%s" is %s', (text, length) => {
    expect(longestPart(text)).toBe(length);
  });
});

describe('searchTerm', () => {
  it('trims spaces and removes zero bytes', () => {
    expect(searchTerm('  made up  ')).toBe('made up');
    expect(searchTerm('ma\0de\0')).toBe('made');
  });

  it('needs at least 2 characters', () => {
    expect(searchTerm('')).toBe('');
    expect(searchTerm(' a ')).toBe('');
    expect(searchTerm('ab')).toBe('ab');
  });

  it('keeps at most 100 characters, and does not end on a space', () => {
    expect(searchTerm('a'.repeat(101))).toBe('a'.repeat(100));
    expect(searchTerm(`${'a'.repeat(99)} b`)).toBe('a'.repeat(99));
  });

  it('counts an emoji as one character, as the API does', () => {
    expect(searchTerm('⚽')).toBe('');
    expect(searchTerm('😀')).toBe(''); // two UTF-16 units, one character
  });

  it('ignores anything that is not text', () => {
    // A repeated ?name= in the address arrives as an array.
    expect(searchTerm(['ab', 'cd'])).toBe('');
    expect(searchTerm(undefined)).toBe('');
    expect(searchTerm(42)).toBe('');
  });
});

describe('listing', () => {
  const player = (active: boolean, last_season: number) =>
    ({ active, last_season }) as PlayerSummary;

  it('names the season, without claiming the player is playing', () => {
    expect(listing(player(true, 2025))).toBe('Season 2025');
    expect(listing(player(false, 2022))).toBe('Last listed 2022');
  });
});

describe('clubOf', () => {
  const listed = { club_id: 1, name: 'Fictional FC' };
  const player = (
    active: boolean,
    current_club: PlayerSummary['current_club'],
    last_known_club_name: string | null = null,
  ) => ({ active, current_club, last_known_club_name }) as PlayerSummary;

  it.each([
    ['a listed club', player(true, listed), 'Listed club', 'Fictional FC'],
    ['an inactive player', player(false, listed), 'Last known club', 'Fictional FC'],
    [
      'a recovered name',
      player(true, null, 'Pretend Athletic'),
      'Last known club',
      'Pretend Athletic',
    ],
    ['neither', player(true, null), 'Club', 'Unknown'],
    ['neither, inactive', player(false, null), 'Club', 'Unknown'],
  ])('labels %s', (_, given, label, name) => {
    expect(clubOf(given)).toEqual({ label, name });
  });

  it('never lets a recovered name replace a listed club', () => {
    expect(clubOf(player(true, listed, 'Pretend Athletic')).name).toBe('Fictional FC');
  });
});

describe('shared Pro wording', () => {
  it('says what the numbers cover in one line, with the cut-off date', () => {
    expect(CLUB_MATCHES_SCOPE).toBe('Club matches to 24 May 2026');
  });

  it('keeps the missing-record wording short, and about our data only', () => {
    expect(NO_RECENT_MATCH_WARNING).toBe(
      'No club match on record since January 2024. Our data may be incomplete.',
    );
    expect(NO_RECENT_MATCH_TAG).toBe('No match on record since 2024');
  });
});
