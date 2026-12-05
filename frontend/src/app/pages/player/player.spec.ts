import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { PlayerProfile, Statistics } from '../../pro/pro-api';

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

const PLAYER: PlayerProfile = {
  source: 'Pro database',
  player_id: 1,
  name: 'Test Madeup',
  first_name: 'Test',
  last_name: 'Madeup',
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
  statistics: STATISTICS,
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

async function open(url = '/pro/players/1') {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const page = harness.routeNativeElement!;
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const request = (id = 1) => {
    TestBed.tick();
    return http.expectOne(`/api/players/${id}`);
  };
  const answer = async (changes: Partial<PlayerProfile> = {}) => {
    request().flush({ ...PLAYER, ...changes });
    await settle();
  };
  const fail = async (status: number) => {
    request().flush({ detail: 'x' }, { status, statusText: 'x' });
    await settle();
  };
  const text = () => page.textContent!.replace(/\s+/g, ' ');
  const orbit = () => page.querySelector('a[href$="/similar"]');
  // The value shown beside a label, e.g. fact('Foot').
  const fact = (name: string) =>
    Array.from(page.querySelectorAll('dt'))
      .find((dt) => dt.textContent!.trim() === name)
      ?.nextElementSibling?.textContent!.trim();
  return { harness, http, page, answer, fail, request, settle, text, orbit, fact };
}

describe('Face-off link', () => {
  const faceOff = (page: Element) => page.querySelector('a.face-off');

  it('puts this player on the first side', async () => {
    const { page, answer } = await open();
    await answer();
    expect(faceOff(page)!.getAttribute('href')).toBe('/pro/compare?a=1');
    expect(faceOff(page)!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Face-off with Test Madeup',
    );
  });

  // Unlike Orbit, Face-off takes any player.
  it('is offered when Orbit is not', async () => {
    const { page, answer, orbit } = await open();
    await answer({ position: 'Goalkeeper', statistics: NOTHING });
    expect(orbit()).toBeNull();
    expect(faceOff(page)!.getAttribute('href')).toBe('/pro/compare?a=1');
  });
});

describe('Back to Scout', () => {
  const back = (page: Element) =>
    Array.from(page.querySelectorAll('a'))
      .find((a) => a.textContent!.trim() === 'Back to Scout')!
      .getAttribute('href');

  /** Visit Scout, then open a player from there. */
  async function visit(...searches: string[]) {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    for (const url of [...searches, '/pro/players/1']) {
      await harness.navigateByUrl(url);
      harness.detectChanges();
      TestBed.tick();
    }
    const answer = async (status = 200) => {
      http.expectOne('/api/players/1').flush(PLAYER, { status, statusText: 'x' });
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    return { answer, page: harness.routeNativeElement!, harness };
  }

  it('returns to the last search, filters and page included', async () => {
    const { answer, page } = await visit(
      '/pro/players?name=test&position=Attack&foot=left&inactive=true&page=3',
    );
    await answer();
    expect(back(page)).toBe(
      '/pro/players?name=test&position=Attack&foot=left&inactive=true&page=3',
    );
  });

  it('restores the search from the "not found" page too', async () => {
    const { answer, page } = await visit('/pro/players?foot=both');
    await answer(404);
    expect(back(page)).toBe('/pro/players?foot=both');
  });

  it('keeps only the latest search', async () => {
    const { answer, page } = await visit(
      '/pro/players?foot=both',
      '/pro/players?position=Defender',
    );
    await answer();
    expect(back(page)).toBe('/pro/players?position=Defender');
  });

  it('forgets a search that was cleared', async () => {
    const { answer, page } = await visit('/pro/players?foot=both', '/pro/players');
    await answer();
    expect(back(page)).toBe('/pro/players');
  });

  it('does not keep values Scout ignored', async () => {
    const { answer, page } = await visit('/pro/players?position=Wizard&page=-2&extra=1');
    await answer();
    expect(back(page)).toBe('/pro/players');
  });

  it('goes to a fresh Scout when you have not searched yet', async () => {
    const { answer, page } = await visit();
    await answer();
    expect(back(page)).toBe('/pro/players');
  });

  it('shows the restored search when you follow it', async () => {
    const { answer, page, harness } = await visit('/pro/players?name=test&foot=left');
    await answer();
    await harness.navigateByUrl(back(page)!);
    harness.detectChanges();
    const restored = harness.routeNativeElement!;
    expect(restored.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe('test');
    expect(restored.querySelector<HTMLSelectElement>('[name="foot"]')!.value).toBe('left');
  });
});

describe('Player', () => {
  it('shows loading, then the player, numbers and Orbit link', async () => {
    const { answer, text, page, orbit, fact } = await open();
    expect(text()).toContain('Loading player…');
    await answer();
    expect(page.querySelector('h1')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Test Madeup');
    expect(fact('Position')).toBe('Centre-Forward');
    expect(fact('Age')).toBe('25');
    expect(fact('Foot')).toBe('Right');
    expect(fact('Height')).toBe('180 cm');
    expect(fact('Listed club')).toBe('Fictional FC');
    expect(fact('Country')).toBe('Testland');
    expect(text()).toContain('Club matches only, up to 24 May 2026');
    expect(text()).toContain('from 1 August 2020 to 24 May 2026');
    expect(fact('Appearances')).toBe('120');
    expect(fact('Minutes played')).toBe('9,000');
    expect(fact('Goals')).toBe('30');
    expect(fact('Assists')).toBe('18');
    expect(fact('Goals per appearance')).toBe('0.25');
    expect(fact('Assists per appearance')).toBe('0.15');
    expect(fact('Yellow cards')).toBe('7');
    expect(fact('Red cards')).toBe('0');
    expect(text()).not.toContain('Last listed');
    expect(orbit()!.getAttribute('href')).toBe('/pro/players/1/similar');
    expect(TestBed.inject(Title).getTitle()).toBe('Test Madeup · MetrikXI');
  });

  it('names the data above the figures and explains it below', async () => {
    const { answer, text } = await open();
    await answer();
    const at = (words: string) => text().indexOf(words);
    expect(at('Club matches only, up to 24 May 2026')).toBeGreaterThan(-1);
    expect(at('Club matches only, up to 24 May 2026')).toBeLessThan(at('Appearances'));
    expect(at('National team matches are not included')).toBeGreaterThan(at('Red cards'));
    expect(at('This may not be the whole career')).toBeGreaterThan(at('Red cards'));
  });

  it('says Unknown for missing values and when there are no matches', async () => {
    const { answer, text, orbit, fact } = await open();
    await answer({
      position: null,
      sub_position: null,
      foot: null,
      height_in_cm: null,
      current_club: null,
      country_of_citizenship: null,
      statistics: NOTHING,
    });
    for (const name of ['Position', 'Foot', 'Height', 'Club', 'Country']) {
      expect(fact(name)).toBe('Unknown');
    }
    expect(text()).toContain('No club matches are recorded');
    expect(fact('Appearances')).toBeUndefined();
    expect(text()).toContain('Orbit needs a known position.');
    expect(orbit()).toBeNull();
  });

  it('keeps an unknown total Unknown, not 0', async () => {
    const { answer, fact } = await open();
    await answer({ statistics: { ...STATISTICS, minutes_played: null } });
    expect(fact('Minutes played')).toBe('Unknown');
  });

  it('says which season an inactive player was last listed', async () => {
    const { answer, page, text, fact } = await open();
    await answer({ active: false, last_season: 2022 });
    expect(page.querySelector('.tag')!.textContent).toBe('Last listed: 2022');
    expect(text()).not.toContain('Inactive');
    expect(fact('Last known club')).toBe('Fictional FC');
  });

  it('gives a goalkeeper no Orbit link', async () => {
    const { answer, text, orbit } = await open();
    await answer({ position: 'Goalkeeper', sub_position: 'Goalkeeper' });
    expect(text()).toContain('Orbit does not cover goalkeepers.');
    expect(text()).toContain('saves, clean sheets');
    expect(orbit()).toBeNull();
  });

  it.each([
    [99, false],
    [100, true],
  ])('with %s appearances, offers Orbit: %s', async (appearances, offered) => {
    const { answer, orbit } = await open();
    await answer({ statistics: { ...STATISTICS, appearances } });
    expect(!!orbit()).toBe(offered);
  });

  it('says when there is no such player', async () => {
    const { fail, text } = await open();
    await fail(404);
    expect(text()).toContain('Player not found');
    expect(text()).not.toContain('Try again');
  });

  it.each(['abc', '0', '-1', '1.5', '2147483648'])('sends nothing for the ID "%s"', async (id) => {
    const { http, text } = await open(`/pro/players/${id}`);
    TestBed.tick();
    http.expectNone((r) => r.url.startsWith('/api/players'));
    expect(text()).toContain('Player not found');
  });

  it.each([
    [503, 'The player database is not available.'],
    [500, 'Could not load this player.'],
  ])('shows an error after %s and tries again', async (status, message) => {
    const { fail, page, answer, text } = await open();
    await fail(status);
    expect(page.querySelector('[role="alert"]')!.textContent).toContain(message);
    page.querySelector<HTMLButtonElement>('button')!.click();
    await answer();
    expect(text()).toContain('Fictional FC');
  });

  it('loads the new player when only the ID changes', async () => {
    const { answer, harness, request, settle, text } = await open();
    await answer();
    await harness.navigateByUrl('/pro/players/2');
    harness.detectChanges();
    const next = request(2);
    expect(text()).toContain('Loading player…');
    next.flush({ ...PLAYER, player_id: 2, name: 'Other Invented', last_name: 'Invented' });
    await settle();
    expect(text()).toContain('Other Invented');
  });
});

const WARNING =
  'No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played.';
const TAG = 'No match on record since 2024';

describe('Missing record warning', () => {
  const warning = (page: Element) => page.querySelector('.numbers .gap');

  it.each([
    ['an active player', {}],
    ['an inactive player', { active: false, last_season: 2022 }],
    ['a player with no club matches at all', { statistics: NOTHING }],
  ])('warns about %s, above the numbers', async (_, changes) => {
    const { page, answer, text } = await open();
    await answer({ ...changes, has_recent_match: false });
    expect(warning(page)!.textContent!.trim()).toBe(WARNING);
    const after = text().includes('Appearances') ? 'Appearances' : 'No club matches are recorded';
    expect(text().indexOf(WARNING)).toBeLessThan(text().indexOf(after));
  });

  it('says nothing when there is a recent match', async () => {
    const { page, answer, text } = await open();
    await answer({ active: false, last_season: 2024 });
    expect(warning(page)).toBeNull();
    expect(text()).not.toContain('since 1 January 2024');
  });

  it('says Orbit counts recorded appearances', async () => {
    const { answer, text } = await open();
    await answer({ statistics: { ...STATISTICS, appearances: 99 } });
    expect(text()).toContain('Orbit needs at least 100 recorded club appearances.');
  });
});

// A club missing from the source's club list, with a name recovered elsewhere.
const RECOVERED = { current_club: null, last_known_club_name: 'Pretend Athletic' };
const SHOWN = 'Last known club: Pretend Athletic';

describe('Recovered club name', () => {
  it('is shown as the last known club', async () => {
    const { answer, fact } = await open();
    await answer(RECOVERED);
    expect(fact('Last known club')).toBe('Pretend Athletic');
    expect(fact('Listed club')).toBeUndefined();
    expect(SHOWN).toContain(fact('Last known club'));
  });
});
