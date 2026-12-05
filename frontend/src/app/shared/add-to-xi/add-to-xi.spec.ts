import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { PlayerProfile, PlayerSummary } from '../../pro/pro-api';
import { SHADOW_XI_STORAGE } from '../../pro/shadow-xi-store';

// "Add to Shadow XI" where it is used: Scout and the player profile.
// Every player and club here is invented.

function invented(player_id: number, name: string): PlayerSummary {
  return {
    player_id,
    name,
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
}

const ONE = invented(1, 'Test One');
const TWO = invented(2, 'Test Two');

const board = (changes: object = {}) =>
  JSON.stringify({ version: 1, formation: '4-3-3', slots: {}, unplaced: [], ...changes });

const clean = (element: Element | null | undefined) =>
  element ? element.textContent!.replace(/\s+/g, ' ').trim() : '';

async function open(url: string, stored: string | null = null) {
  const storage = {
    text: stored,
    full: false,
    getItem: () => storage.text,
    setItem: (_: string, value: string) => {
      if (storage.full) throw new DOMException('full', 'QuotaExceededError');
      storage.text = value;
    },
  };
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      { provide: SHADOW_XI_STORAGE, useValue: () => storage },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  TestBed.tick();
  const http = TestBed.inject(HttpTestingController);
  const page = harness.routeNativeElement!;

  const draw = () => {
    harness.detectChanges();
    TestBed.tick(); // moves focus
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    draw();
  };
  const add = () => [...page.querySelectorAll<HTMLElement>('mx-add-to-xi')];
  const press = (index: number) => {
    const button = add()[index].querySelector('button')!;
    button.focus();
    button.click();
    draw();
  };
  const saved = () => JSON.parse(storage.text!);

  return { page, http, storage, settle, add, press, saved };
}

async function scout(stored: string | null = null) {
  const opened = await open('/pro/players', stored);
  opened.http
    .expectOne((r) => r.url === '/api/players')
    .flush({ source: 'Pro database', page: 1, page_size: 10, total: 2, items: [ONE, TWO] });
  await opened.settle();
  return opened;
}

describe('Add to Shadow XI on Scout', () => {
  it('has one button beside each row link, never inside it', async () => {
    const { page, add } = await scout();

    expect(add()).toHaveLength(2);
    expect(page.querySelector('li a mx-add-to-xi, li a button')).toBeNull();
    for (const item of page.querySelectorAll('li')) {
      expect([...item.children].map((child) => child.tagName)).toEqual(['A', 'MX-ADD-TO-XI']);
    }
    expect(clean(add()[1].querySelector('button'))).toBe('Add to Shadow XI: Test Two');
  });

  it('adds to Unplaced, never to a slot, and stays on Scout', async () => {
    const { press, saved, add } = await scout();

    press(0);

    expect(saved()).toEqual(JSON.parse(board({ unplaced: [1] })));
    expect(TestBed.inject(Router).url).toBe('/pro/players');
    expect(clean(add()[1].querySelector('button'))).toContain('Add to Shadow XI');
  });

  it('turns into a focused link to the board, and says what happened', async () => {
    const { press, add } = await scout();

    press(0);

    const link = add()[0].querySelector('a')!;
    expect(clean(link)).toBe('On your Shadow XI : Test One');
    expect(link.getAttribute('href')).toBe('/pro/shortlists');
    expect(add()[0].querySelector('button')).toBeNull();
    expect(document.activeElement).toBe(link);
    expect(clean(add()[0].querySelector('.said'))).toBe(
      'Added Test One to your Shadow XI, in Unplaced.',
    );
  });

  it('shows who is already on the board, in a slot or Unplaced', async () => {
    const { add, storage } = await scout(board({ slots: { st: [1] }, unplaced: [2] }));

    for (const control of add()) expect(clean(control)).toContain('On your Shadow XI');
    expect(storage.text).toBe(board({ slots: { st: [1] }, unplaced: [2] }));
  });

  it('says when the board is full', async () => {
    const unplaced = Array.from({ length: 50 }, (_, i) => i + 100);
    const { add } = await scout(board({ unplaced }));

    expect(clean(add()[0])).toContain('Shadow XI full (50)');
    expect(add()[0].querySelector('button')).toBeNull();
    expect(add()[0].querySelector('a')!.getAttribute('href')).toBe('/pro/shortlists');
  });

  it('leaves a locked board alone', async () => {
    const { add, storage } = await scout('{oops');

    expect(clean(add()[0])).toContain('Shadow XI locked');
    expect(add()[0].querySelector('button')).toBeNull();
    expect(storage.text).toBe('{oops');
  });

  it('warns when the browser will not save', async () => {
    const { press, add, storage } = await scout();
    storage.full = true;

    press(0);

    expect(clean(add()[0].querySelector('a'))).toBe('Added, not saved : Test One');
    expect(storage.text).toBeNull();
  });
});

describe('Add to Shadow XI on the player profile', () => {
  const profile: PlayerProfile = {
    ...ONE,
    source: 'Pro database',
    first_name: 'Test',
    last_name: 'One',
    height_in_cm: 180,
    statistics: {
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
    },
  };

  it('adds the player to Unplaced', async () => {
    const { http, settle, add, press, saved } = await open('/pro/players/1');
    http.expectOne('/api/players/1').flush(profile);
    await settle();
    expect(add()).toHaveLength(1);

    press(0);

    expect(saved().unplaced).toEqual([1]);
    expect(saved().slots).toEqual({});
    expect(clean(add()[0])).toContain('On your Shadow XI');
  });

  it('offers nothing when there is no player', async () => {
    const { http, settle, add } = await open('/pro/players/1');
    http.expectOne('/api/players/1').flush(null, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(add()).toHaveLength(0);
  });
});
