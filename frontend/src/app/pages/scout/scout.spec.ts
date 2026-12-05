import { HttpRequest } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { PlayerSummary } from '../../pro/pro-api';

// Every player and number here is invented.
const PLAYER: PlayerSummary = {
  player_id: 1,
  name: 'Test Madeup',
  age: 25,
  country_of_citizenship: 'Testland',
  position: 'Attack',
  sub_position: 'Centre-Forward',
  foot: 'right',
  current_club: { club_id: 1, name: 'Fictional FC' },
  last_known_club_name: null,
  active: true,
  last_season: 2025,
  has_recent_match: true,
};

const isPlayers = (request: HttpRequest<unknown>) => request.url === '/api/players';
const pause = () => new Promise((done) => setTimeout(done, 400));

async function open(url = '/pro/players') {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const page = harness.routeNativeElement!;

  // Let the app react, then return the request it sent.
  const request = () => {
    TestBed.tick();
    return http.expectOne(isPlayers);
  };
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const answer = async (items: PlayerSummary[], total = items.length) => {
    request().flush({ source: 'Pro database', page: 1, page_size: 10, total, items });
    await settle();
  };
  const sent = () => {
    const r = request();
    const params = Object.fromEntries(
      r.request.params.keys().map((k) => [k, r.request.params.get(k)]),
    );
    return { r, params };
  };
  const control = <T extends HTMLElement>(name: string) =>
    page.querySelector<T>(`[name="${name}"]`)!;
  const choose = async (name: string, value: string) => {
    const select = control<HTMLSelectElement>(name);
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await settle0();
  };
  const type = (value: string) => {
    const box = control<HTMLInputElement>('name');
    box.value = value;
    box.dispatchEvent(new Event('input'));
  };
  // Wait for a navigation without waiting for the request it starts.
  const settle0 = () => new Promise((done) => setTimeout(done));
  const button = (text: string) =>
    Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;

  return {
    http,
    router,
    page,
    harness,
    answer,
    sent,
    settle,
    settle0,
    choose,
    type,
    control,
    button,
  };
}

describe('Scout', () => {
  it('asks for active players, 10 per page, and shows loading', async () => {
    const { sent, page } = await open();
    expect(page.textContent).toContain('Loading players…');
    expect(page.textContent).toContain('Club matches up to 24 May 2026');
    expect(sent().params).toEqual({ active_only: 'true', page: '1', page_size: '10' });
  });

  it('shows a player with age and a link to the profile', async () => {
    const { answer, page } = await open();
    await answer([PLAYER], 25);
    const text = page.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('25 players, sorted by name');
    expect(text).toContain('Position: Centre-Forward · Foot: Right · Age: 25');
    expect(text).toContain('Listed club: Fictional FC · Country: Testland');
    expect(text).toContain('Page 1 of 3');
    expect(text).not.toContain('Last listed');
    expect(page.querySelector('li a')!.getAttribute('href')).toBe('/pro/players/1');
  });

  it('says Unknown for missing values and labels inactive players', async () => {
    const { answer, page } = await open();
    await answer([
      {
        ...PLAYER,
        country_of_citizenship: null,
        position: null,
        sub_position: null,
        foot: null,
        current_club: null,
        last_known_club_name: null,
        active: false,
        last_season: 2022,
      },
    ]);
    const text = page.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Position: Unknown · Foot: Unknown');
    expect(text).toContain('Club: Unknown · Country: Unknown');
    expect(page.querySelector('.tag')!.textContent).toBe('Last listed: 2022');
  });

  it('reads the search from the URL', async () => {
    const { sent, control } = await open(
      '/pro/players?name=test&position=Attack&foot=left&inactive=true&page=3',
    );
    expect(sent().params).toEqual({
      name: 'test',
      position: 'Attack',
      foot: 'left',
      active_only: 'false',
      page: '3',
      page_size: '10',
    });
    expect(control<HTMLInputElement>('name').value).toBe('test');
    expect(control<HTMLSelectElement>('position').value).toBe('Attack');
    expect(control<HTMLInputElement>('inactive').checked).toBe(true);
  });

  it('ignores values the API would refuse', async () => {
    const { sent } = await open(
      '/pro/players?name=a&position=Wizard&foot=left&foot=right&inactive=yes&page=-2',
    );
    expect(sent().params).toEqual({ active_only: 'true', page: '1', page_size: '10' });
  });

  it('searches after a typing pause, from 2 letters, back on page 1', async () => {
    const { answer, sent, type, control, router, http, settle0 } =
      await open('/pro/players?page=2');
    await answer([PLAYER], 30);

    type('é');
    await pause();
    TestBed.tick();
    http.expectNone(isPlayers); // one letter: nothing is sent

    type('él');
    type('éli ');
    await pause();
    await settle0();
    expect(sent().params).toEqual({ name: 'éli', active_only: 'true', page: '1', page_size: '10' });
    expect(router.url).not.toContain('page=');
    expect(control<HTMLInputElement>('name').value).toBe('éli '); // typing is left alone
  });

  it('keeps the letter in the box when the search gets too short', async () => {
    const { answer, sent, type, control, settle0 } = await open('/pro/players?name=ab');
    await answer([PLAYER]);
    type('a');
    await pause();
    await settle0();
    expect(sent().params['name']).toBeUndefined();
    expect(control<HTMLInputElement>('name').value).toBe('a');
  });

  it('moves between pages and goes back to page 1 when a filter changes', async () => {
    const { answer, sent, button, choose, router, settle0 } = await open();
    await answer([PLAYER], 30);
    expect(button('Previous').disabled).toBe(true);

    button('Next').click();
    await settle0();
    expect(router.url).toBe('/pro/players?page=2');
    expect(sent().params['page']).toBe('2');

    await choose('foot', 'both');
    expect(router.url).toBe('/pro/players?foot=both');
  });

  it('offers to clear filters when nothing matches', async () => {
    const { answer, page, button, router, settle0, sent } = await open(
      '/pro/players?position=Defender',
    );
    await answer([]);
    expect(page.textContent).toContain('No players match');

    button('Clear filters').click();
    await settle0();
    expect(router.url).toBe('/pro/players');
    expect(sent().params['position']).toBeUndefined();
  });

  it('offers page 1 when the page is past the end', async () => {
    const { answer, page, button, router, settle0 } = await open('/pro/players?page=99');
    await answer([], 30);
    expect(page.textContent).toContain('There is nothing on this page.');

    button('Go to page 1').click();
    await settle0();
    expect(router.url).toBe('/pro/players');
  });

  it.each([
    [503, 'The player database is not available.'],
    [500, 'Could not load players.'],
  ])('shows an error after %s and tries again', async (status, message) => {
    const { sent, settle, page, button, answer } = await open();
    sent().r.flush({ detail: 'x' }, { status, statusText: 'x' });
    await settle();
    expect(page.querySelector('[role="alert"]')!.textContent).toContain(message);

    button('Try again').click();
    await answer([PLAYER]);
    expect(page.textContent).toContain('Test Madeup');
  });

  it('does not pull you back if you leave while a search is waiting', async () => {
    const { answer, type, router, harness } = await open();
    await answer([PLAYER]);
    type('test');
    await harness.navigateByUrl('/pro/compare');
    await pause();
    expect(router.url).toBe('/pro/compare');
  });
});

const WARNING =
  'No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played.';
const TAG = 'No match on record since 2024';

describe('Missing record tag', () => {
  it('marks only the players without a recent match, inactive ones too', async () => {
    const { answer, page } = await open();
    await answer([
      PLAYER,
      { ...PLAYER, player_id: 2, has_recent_match: false },
      { ...PLAYER, player_id: 3, has_recent_match: false, active: false, last_season: 2022 },
      { ...PLAYER, player_id: 4, active: false, last_season: 2024 },
    ]);
    const marked = Array.from(page.querySelectorAll('li'), (row) =>
      row.querySelector('.mx-gap-tag')?.textContent!.trim(),
    );
    expect(marked).toEqual([undefined, TAG, TAG, undefined]);
  });
});

// A club missing from the source's club list, with a name recovered elsewhere.
const RECOVERED = { current_club: null, last_known_club_name: 'Pretend Athletic' };
const SHOWN = 'Last known club: Pretend Athletic';

describe('Recovered club name', () => {
  it('is shown as the last known club', async () => {
    const { answer, page } = await open();
    await answer([{ ...PLAYER, ...RECOVERED }]);
    expect(page.querySelector('li')!.textContent!.replace(/\s+/g, ' ')).toContain(SHOWN);
  });
});
