import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlayerProfile, Statistics } from '../../pro/pro-api';
import { Comparison } from './comparison';

// Every player and number here is invented.
const STATISTICS: Statistics = {
  scope: 'Club matches only',
  appearances: 120,
  goals: 30,
  assists: 18,
  goals_per_appearance: 0.25,
  assists_per_appearance: 0.15,
  minutes_played: 9000,
  yellow_cards: 7,
  red_cards: 0,
  first_match_date: '2020-08-01',
  last_match_date: '2026-05-24',
};

const NOTHING: Statistics = {
  scope: 'Club matches only',
  appearances: null,
  goals: null,
  assists: null,
  goals_per_appearance: null,
  assists_per_appearance: null,
  minutes_played: null,
  yellow_cards: null,
  red_cards: null,
  first_match_date: null,
  last_match_date: null,
};

type Changes = Partial<Omit<PlayerProfile, 'statistics'>> & { statistics?: Partial<Statistics> };

function invented(name: string, changes: Changes = {}): PlayerProfile {
  const { statistics, ...facts } = changes;
  return {
    source: 'Pro database',
    player_id: name.length,
    name: `Test ${name}`,
    first_name: 'Test',
    last_name: name,
    age: 25,
    country_of_citizenship: 'Testland',
    position: 'Attack',
    sub_position: 'Centre-Forward',
    foot: 'right',
    height_in_cm: 180,
    current_club: { club_id: 1, name: 'Fictional FC' },
    last_known_club_name: null,
    active: true,
    last_season: 2025,
    has_recent_match: true,
    statistics: { ...STATISTICS, ...statistics },
    ...facts,
  };
}

// The panel holds a link, so every test needs a router.
beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

async function show(first: Changes = {}, second: Changes = {}) {
  const fixture = TestBed.createComponent(Comparison);
  fixture.componentRef.setInput('players', [invented('Alpha', first), invented('Beta', second)]);
  fixture.componentRef.setInput('headings', ['Alpha', 'Beta']);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  const clean = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  const row = (title: string) =>
    Array.from(page.querySelectorAll('tbody tr')).find(
      (tr) => clean(tr.querySelector('th')!) === title,
    )!;
  /** The two values in one row. */
  const values = (title: string) => Array.from(row(title).querySelectorAll('td'), clean);
  const widths = (title: string) =>
    Array.from(row(title).querySelectorAll<HTMLElement>('.bar span'), (bar) => bar.style.width);
  const warnings = () => Array.from(page.querySelectorAll('.warnings li'), clean);
  return { page, clean, row, values, widths, warnings };
}

describe('Face-off table', () => {
  it('is a real table with named columns and rows', async () => {
    const { page, clean } = await show();
    expect(clean(page.querySelector('caption')!)).toBe('Side by side: Test Alpha and Test Beta');
    expect(Array.from(page.querySelectorAll('thead th[scope="col"]'), clean)).toEqual([
      'Measure',
      expect.stringMatching(/^Player 1 ?Alpha$/),
      expect.stringMatching(/^Player 2 ?Beta$/),
    ]);
    expect(Array.from(page.querySelectorAll('th[scope="row"]'), clean)).toEqual([
      'Position',
      'Age',
      'Foot',
      'Height',
      'Listed club',
      'Country',
      'Status',
      'Appearances',
      'Minutes played',
      'First recorded match',
      'Last recorded match',
      'Goals per appearance',
      'Assists per appearance',
      'Goals',
      'Assists',
      'Yellow cards',
      'Red cards',
    ]);
  });

  it('tells each heading how long its longest part is, so it can shrink', async () => {
    const { page } = await show();
    const letters = Array.from(page.querySelectorAll<HTMLElement>('thead .who'), (who) =>
      who.style.getPropertyValue('--letters'),
    );
    expect(letters).toEqual(['5', '4']); // Alpha, Beta
  });

  it('shows the facts and numbers of each player', async () => {
    const { values } = await show({}, { foot: 'both', statistics: { minutes_played: 12345 } });
    expect(values('Foot')).toEqual(['Right', 'Both']);
    expect(values('Height')).toEqual(['180 cm', '180 cm']);
    expect(values('Status')).toEqual(['Season 2025', 'Season 2025']);
    expect(values('Minutes played')).toEqual(['9,000', '12,345']);
    expect(values('First recorded match')).toEqual(['1 August 2020', '1 August 2020']);
  });

  it('labels the club of an inactive player', async () => {
    const inactive = { active: false, last_season: 2022 };
    const mixed = await show({}, inactive);
    expect(mixed.values('Club')).toEqual([
      'Listed club: Fictional FC',
      'Last known club: Fictional FC',
    ]);
    expect(mixed.values('Status')).toEqual(['Season 2025', 'Last listed 2022']);

    const both = await show(inactive, inactive);
    expect(both.values('Last known club')).toEqual(['Fictional FC', 'Fictional FC']);
  });

  it('shows rates with three decimals', async () => {
    const { values } = await show(
      { statistics: { goals_per_appearance: 1 / 3 } },
      { statistics: { goals_per_appearance: 0.3331 } },
    );
    expect(values('Goals per appearance')).toEqual(['0.333', '0.333']);
    expect(values('Assists per appearance')).toEqual(['0.150', '0.150']);
  });

  it('draws bars for the two rates only, the higher one full', async () => {
    const { page, widths } = await show(
      { statistics: { goals_per_appearance: 0.5 } },
      { statistics: { goals_per_appearance: 0.25 } },
    );
    expect(widths('Goals per appearance')).toEqual(['100%', '50%']);
    expect(widths('Assists per appearance')).toEqual(['100%', '100%']);
    expect(page.querySelectorAll('.bar')).toHaveLength(4);
    expect(page.querySelectorAll('.bar:not([aria-hidden="true"])')).toHaveLength(0);
  });

  it('keeps a real 0 as 0, with an empty bar', async () => {
    const zero = { statistics: { goals: 0, goals_per_appearance: 0 } };
    const one = await show(zero);
    expect(one.values('Goals')).toEqual(['0', '30']);
    expect(one.values('Goals per appearance')).toEqual(['0.000', '0.250']);
    expect(one.widths('Goals per appearance')).toEqual(['0%', '100%']);

    const both = await show(zero, zero);
    expect(both.widths('Goals per appearance')).toEqual(['0%', '0%']);
  });

  it('draws no bars in a row where a rate is unknown', async () => {
    const { values, widths } = await show({ statistics: { goals_per_appearance: null } });
    expect(values('Goals per appearance')).toEqual(['Unknown', '0.250']);
    expect(widths('Goals per appearance')).toEqual([]);
    expect(widths('Assists per appearance')).toHaveLength(2);
  });

  it('says Unknown for every missing value', async () => {
    const { page, values, warnings } = await show({
      position: null,
      sub_position: null,
      foot: null,
      height_in_cm: null,
      current_club: null,
      country_of_citizenship: null,
      statistics: NOTHING,
    });
    for (const title of [
      'Position',
      'Foot',
      'Height',
      'Listed club', // titled for the other player, whose club is known
      'Country',
      'Appearances',
      'Minutes played',
      'First recorded match',
      'Last recorded match',
      'Goals per appearance',
      'Assists per appearance',
      'Goals',
      'Assists',
      'Yellow cards',
      'Red cards',
    ]) {
      expect(values(title)[0], title).toBe('Unknown');
    }
    expect(page.querySelector('.bar')).toBeNull();
    // Unknown is not "few", and an unknown position is not a different one.
    expect(warnings()).toEqual(['Test Alpha: No club matches are recorded for this player.']);
  });
});

describe('Face-off notes', () => {
  it('shows no warnings for a pair that needs none', async () => {
    const { page, warnings } = await show();
    expect(warnings()).toEqual([]);
    expect(page.querySelector('.warnings')).toBeNull();
  });

  it('warns about different positions', async () => {
    const { warnings } = await show({}, { position: 'Defender' });
    expect(warnings()).toEqual(['These players have different positions.']);
  });

  it('warns about goalkeepers, once', async () => {
    const keeper = { position: 'Goalkeeper', sub_position: 'Goalkeeper' };
    const { warnings } = await show(keeper, keeper);
    expect(warnings()).toEqual(['Saves, clean sheets and goals conceded are not shown.']);
  });

  it.each([
    [99, ['Test Alpha: Few appearances: rates can change a lot.']],
    [100, []],
  ])('with %s appearances', async (appearances, expected) => {
    const { warnings } = await show({ statistics: { appearances } });
    expect(warnings()).toEqual(expected);
  });

  it('always says what the numbers leave out, and links to the full notes', async () => {
    const { page, clean } = await show();
    const text = clean(page);
    for (const sentence of [
      'Bars are relative to the higher of the two.',
      'Club matches only, recorded from July 2012.',
      "Rates don't reflect minutes played, league level or defending.",
    ]) {
      expect(text).toContain(sentence);
    }
    const link = page.querySelector('.limits a')!;
    expect(link.textContent!.trim()).toBe('About this data');
    expect(link.getAttribute('href')).toBe('/about-data');
  });

  it('has no score, percentage or winner', async () => {
    const { page } = await show({ statistics: { goals_per_appearance: 0.9 } });
    expect(page.textContent).not.toMatch(/%|score|match(es)? rating|similar|winner|better/i);
  });
});

const WARNING =
  'No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played.';
const TAG = 'No match on record since 2024';

describe('Missing record warning', () => {
  it('names each player it applies to, inactive ones too', async () => {
    const { warnings } = await show(
      { has_recent_match: false },
      { has_recent_match: false, active: false, last_season: 2022 },
    );
    expect(warnings()).toEqual([`Test Alpha: ${WARNING}`, `Test Beta: ${WARNING}`]);
  });

  it('is left out for a player with a recent match', async () => {
    const { warnings } = await show({}, { has_recent_match: false });
    expect(warnings()).toEqual([`Test Beta: ${WARNING}`]);
  });

  it('follows the note that no club matches are recorded', async () => {
    const { warnings } = await show({ has_recent_match: false, statistics: NOTHING });
    expect(warnings()).toEqual([
      'Test Alpha: No club matches are recorded for this player.',
      `Test Alpha: ${WARNING}`,
    ]);
  });
});

describe('Club row', () => {
  const recovered = { current_club: null, last_known_club_name: 'Pretend Athletic' };
  const none = { current_club: null };

  it('is titled "Last known club" when that fits both', async () => {
    const { values } = await show(recovered, { active: false, last_season: 2022 });
    expect(values('Last known club')).toEqual(['Pretend Athletic', 'Fictional FC']);
  });

  it('labels each cell when the two differ', async () => {
    const { values } = await show({}, recovered);
    expect(values('Club')).toEqual([
      'Listed club: Fictional FC',
      'Last known club: Pretend Athletic',
    ]);
  });

  it('keeps the known label beside an unknown club', async () => {
    const { values } = await show({}, none);
    expect(values('Listed club')).toEqual(['Fictional FC', 'Unknown']);
  });

  it('is just "Club" when neither is known', async () => {
    const { values } = await show(none, none);
    expect(values('Club')).toEqual(['Unknown', 'Unknown']);
  });
});
