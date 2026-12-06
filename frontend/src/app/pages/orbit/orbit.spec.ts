import { HttpRequest } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { ComparedPlayer, SimilarPlayer, SimilarPlayers } from '../../pro/pro-api';

// Every player and number here is invented.
const CHOSEN: ComparedPlayer = {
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
  appearances: 120,
  goals_per_appearance: 0.25,
  assists_per_appearance: 0.15,
};

const FIRST: SimilarPlayer = {
  ...CHOSEN,
  player_id: 2,
  name: 'Near Invented',
  appearances: 140,
  goals_per_appearance: 0.2514,
  rank: 1,
  distance: 0.0014,
  similarity: 0.9986,
};

const SECOND: SimilarPlayer = {
  ...FIRST,
  player_id: 3,
  name: 'Far Invented',
  active: false,
  last_season: 2022,
  current_club: null,
  rank: 2,
  distance: 0.1,
  similarity: 0.909,
};

const ANSWER: SimilarPlayers = {
  source: 'Pro database',
  scope: 'Club matches only',
  model: 'A made-up model sentence.',
  limitations: ['First made-up limit.', 'Second made-up limit.'],
  player: CHOSEN,
  items: [FIRST, SECOND],
};

const isSimilar = (request: HttpRequest<unknown>) => request.url.endsWith('/similar');

async function open(url = '/pro/players/1/similar') {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const page = harness.routeNativeElement!;

  const request = () => {
    TestBed.tick();
    return http.expectOne(isSimilar);
  };
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const answer = async (changes: Partial<SimilarPlayers> = {}) => {
    request().flush({ ...ANSWER, ...changes });
    await settle();
  };
  const fail = async (status: number, detail: unknown = 'x') => {
    request().flush({ detail }, { status, statusText: 'x' });
    await settle();
  };
  // Wait for a navigation without waiting for the request it starts.
  const navigated = async () => {
    await new Promise((done) => setTimeout(done));
    harness.detectChanges();
  };
  const text = () => page.textContent!.replace(/\s+/g, ' ');
  const heading = () => page.querySelector('h1')!.textContent!.replace(/\s+/g, ' ').trim();
  const toggle = () => page.querySelector<HTMLInputElement>('[name="active"]');
  const button = (name: string) =>
    Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.trim() === name);

  return {
    harness,
    http,
    router,
    page,
    request,
    settle,
    answer,
    fail,
    navigated,
    text,
    heading,
    toggle,
    button,
  };
}

describe('Orbit', () => {
  it('includes inactive players by default and shows loading', async () => {
    const { request, text, toggle } = await open();
    expect(text()).toContain('Finding similar players…');
    expect(toggle()!.checked).toBe(false);
    const sent = request().request;
    expect(sent.url).toBe('/api/players/1/similar');
    expect(sent.params.get('active_only')).toBe('false');
    expect(sent.params.keys()).toEqual(['active_only']);
  });

  it('lists players in rank order with raw rates to 3 decimals', async () => {
    const { answer, text, heading, page } = await open();
    await answer();
    expect(heading()).toBe('Who orbits Test Madeup?');
    expect(text()).toContain('Club matches only, up to 24 May 2026');
    expect(TestBed.inject(Title).getTitle()).toBe('Orbit: Test Madeup · MetrikXI');

    const rows = Array.from(page.querySelectorAll('ol li'), (li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Rank 1 Near Invented');
    expect(rows[0]).toContain('Goals per appearance: 0.251');
    expect(rows[0]).toContain('Assists per appearance: 0.150');
    expect(rows[0]).not.toContain('Last listed');
    expect(rows[1]).toContain('Rank 2 Far Invented');
    expect(rows[1]).toContain('Last listed 2022');
    expect(rows[1]).toContain('Club: Unknown');
    expect(page.querySelector('ol a')!.getAttribute('href')).toBe('/pro/players/2');
  });

  it('never shows the score or a percentage', async () => {
    const { answer, text } = await open();
    await answer();
    expect(text()).not.toContain('%');
    expect(text()).not.toMatch(/0\.99|0\.90|0\.001/);
  });

  it('keeps a short warning and links to how Orbit works', async () => {
    const { answer, page, text } = await open();
    await answer();
    expect(text()).toContain('Read this with care');
    expect(Array.from(page.querySelectorAll('.limits li'), (li) => li.textContent)).toEqual([
      'Based on goals and assists per appearance only.',
      'Ignores league level and minutes per match.',
      'Rank shows closeness, not a percentage match.',
    ]);
    // The method is explained once, on the About page, not repeated here.
    expect(text()).not.toContain('A made-up model sentence.');
    const link = page.querySelector('.limits a')!;
    expect(link.textContent!.trim()).toBe('How Orbit works');
    expect(link.getAttribute('href')).toBe('/about-data');
  });

  it('keeps the toggle in the address and the player on screen while reloading', async () => {
    const { answer, toggle, router, navigated, request, heading, text } = await open();
    await answer();

    toggle()!.click();
    await navigated();
    expect(router.url).toBe('/pro/players/1/similar?active=true');
    expect(request().request.params.get('active_only')).toBe('true');
    expect(heading()).toBe('Who orbits Test Madeup?');
    expect(text()).toContain('Finding similar players…');
    expect(text()).not.toContain('Near Invented');
  });

  it('forgets the old player when you move to another orbit', async () => {
    const { answer, page, router, navigated, request, heading } = await open(
      '/pro/players/1/similar?active=true',
    );
    await answer();

    page.querySelector<HTMLAnchorElement>('ol a[href^="/pro/players/2/similar"]')!.click();
    await navigated();
    expect(router.url).toBe('/pro/players/2/similar?active=true');
    expect(request().request.url).toBe('/api/players/2/similar');
    expect(heading()).toBe('Orbit');
  });

  it.each([
    'Similar Players does not cover goalkeepers',
    'Similar Players needs a known position',
    'Similar Players needs at least 100 recorded club appearances; this player has 99',
  ])('shows the 422 reason "%s" without a retry', async (reason) => {
    const { fail, text, button, toggle, page } = await open();
    await fail(422, reason);
    expect(text()).toContain(reason);
    expect(button('Try again')).toBeUndefined();
    expect(toggle()).toBeNull();
    expect(page.querySelector('a.mx-button')!.getAttribute('href')).toBe('/pro/players');
  });

  it.each([
    [404, 'Player not found'],
    [422, [{ msg: 'unreadable' }]],
  ])('says "not found" after %s', async (status, detail) => {
    const { fail, heading, button } = await open();
    await fail(status, detail);
    expect(heading()).toBe('Player not found');
    expect(button('Try again')).toBeUndefined();
  });

  it.each(['abc', '0', '-1', '2147483648', '1.5'])('sends nothing for the ID %s', async (id) => {
    const { http, heading } = await open(`/pro/players/${id}/similar`);
    TestBed.tick();
    http.expectNone(isSimilar);
    expect(heading()).toBe('Player not found');
  });

  it.each([
    [503, 'The player database is not available.'],
    [500, 'Could not load similar players.'],
  ])('shows an error after %s and tries again', async (status, message) => {
    const { fail, page, button, answer, text } = await open();
    await fail(status);
    expect(page.querySelector('[role="alert"]')!.textContent).toContain(message);

    button('Try again')!.click();
    await answer();
    expect(text()).toContain('Near Invented');
  });

  it('offers inactive players when there is nobody active', async () => {
    const { answer, text, button, router, navigated, request } = await open(
      '/pro/players/1/similar?active=true',
    );
    await answer({ items: [] });
    expect(text()).toContain('No players to compare.');

    button('Include players outside Season 2025')!.click();
    await navigated();
    expect(router.url).toBe('/pro/players/1/similar');
    expect(request().request.params.get('active_only')).toBe('false');
  });

  it('offers no button when there is nobody at all', async () => {
    const { answer, button } = await open();
    await answer({ items: [] });
    expect(button('Include players outside Season 2025')).toBeUndefined();
  });

  it('draws one circle per player, hidden from screen readers', async () => {
    const { answer, page } = await open();
    await answer();
    const stage = page.querySelector('.stage')!;
    expect(stage.getAttribute('aria-hidden')).toBe('true');
    expect(stage.querySelector('.centre')!.textContent).toBe('Test Madeup');
    expect(Array.from(stage.querySelectorAll('.player'), (p) => p.textContent!.trim())).toEqual([
      '1',
      '2',
    ]);
    expect(stage.querySelectorAll('.ring')).toHaveLength(3);
    // Nothing inside the hidden picture can be reached with the Tab key.
    expect(stage.querySelectorAll('a, button:not([tabindex="-1"])')).toHaveLength(0);
  });

  it('selects rank 1 first, then whatever you click, in circles and list alike', async () => {
    const { answer, page, settle } = await open();
    await answer();
    const circles = () => Array.from(page.querySelectorAll<HTMLButtonElement>('.player'));
    const picks = () => Array.from(page.querySelectorAll<HTMLButtonElement>('.pick'));
    const state = () => ({
      circles: circles().map((c) => c.classList.contains('selected')),
      list: picks().map((b) => b.getAttribute('aria-pressed')),
      panel: page.querySelector('mx-head-to-head .selected h2')!.textContent,
    });
    expect(state()).toEqual({
      circles: [true, false],
      list: ['true', 'false'],
      panel: 'Near Invented',
    });

    circles()[1].click();
    await settle();
    expect(state()).toEqual({
      circles: [false, true],
      list: ['false', 'true'],
      panel: 'Far Invented',
    });

    picks()[0].click();
    await settle();
    expect(state().panel).toBe('Near Invented');
    expect(picks()[1].textContent!.replace(/\s+/g, ' ').trim()).toBe('Compare Far Invented');
  });

  it('does not let a click move focus into the hidden picture', async () => {
    const { answer, page } = await open();
    await answer();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    page.querySelector('.player')!.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('compares both players in the panel, with bars and a spoken sentence', async () => {
    const { answer, page } = await open();
    await answer();
    const panel = page.querySelector('mx-head-to-head')!;
    const text = panel.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Chosen player');
    expect(text).toContain(
      'Centre-Forward · Age: 25 · Listed club: Fictional FC · Appearances: 120',
    );
    expect(text).toContain('Test Madeup 0.250');
    expect(text).toContain('Near Invented 0.251');

    // Goals: 0.2514 is the highest of the three, so that bar is full.
    const widths = Array.from(panel.querySelectorAll<HTMLElement>('.bar'), (bar) =>
      parseFloat(bar.style.width),
    );
    expect(widths[0]).toBeCloseTo((0.25 / 0.2514) * 100, 3);
    expect(widths.slice(1)).toEqual([100, 100, 100]);

    expect(panel.querySelector('[role="status"]')!.textContent).toBe(
      'Comparing Near Invented, rank 1, with Test Madeup. ' +
        'Goals per appearance: 0.251, against 0.250. ' +
        'Assists per appearance: 0.150, against 0.150.',
    );
  });

  it('keeps the chosen numbers in the panel while reloading, then selects rank 1', async () => {
    const { answer, page, toggle, navigated, settle } = await open();
    await answer();
    page.querySelectorAll<HTMLButtonElement>('.pick')[1].click();
    await settle();

    toggle()!.click();
    await navigated();
    const panel = () => page.querySelector('mx-head-to-head')!;
    expect(panel().textContent).toContain('Test Madeup');
    expect(panel().querySelector('.selected')).toBeNull();

    await answer();
    expect(panel().querySelector('.selected h2')!.textContent).toBe('Near Invented');
  });

  describe('Face-off link', () => {
    const faceOff = (page: Element) =>
      page.querySelector('mx-head-to-head a[href^="/pro/compare"]');

    it('puts the chosen player first and the selected one second', async () => {
      const { answer, page, settle } = await open();
      await answer();
      expect(faceOff(page)!.getAttribute('href')).toBe('/pro/compare?a=1&b=2');
      expect(faceOff(page)!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Face-off: Test Madeup and Near Invented',
      );

      page.querySelectorAll<HTMLButtonElement>('.pick')[1].click();
      await settle();
      expect(faceOff(page)!.getAttribute('href')).toBe('/pro/compare?a=1&b=3');
    });

    it('is in the part of the panel that phones hide', async () => {
      const { answer, page } = await open();
      await answer();
      expect(faceOff(page)!.closest('.selected')).not.toBeNull();
    });

    it('is missing when nobody is selected', async () => {
      const { answer, page } = await open();
      await answer({ items: [] });
      expect(faceOff(page)).toBeNull();
    });
  });

  describe('Previous and Next', () => {
    const THIRD: SimilarPlayer = { ...FIRST, player_id: 4, name: 'Last Invented', rank: 3 };

    async function ranked(items = [FIRST, SECOND, THIRD]) {
      const orbit = await open();
      await orbit.answer({ items });
      const { page, settle } = orbit;
      const step = (name: 'Previous' | 'Next') =>
        Array.from(page.querySelectorAll<HTMLButtonElement>('.step')).find((b) =>
          b.textContent!.trim().startsWith(name),
        )!;
      const press = async (name: 'Previous' | 'Next') => {
        step(name).click();
        await settle();
      };
      const off = () => [
        step('Previous').getAttribute('aria-disabled') === 'true',
        step('Next').getAttribute('aria-disabled') === 'true',
      ];
      const shown = () => page.querySelector('mx-head-to-head .selected h2')!.textContent;
      return { ...orbit, step, press, off, shown };
    }

    it('walks the ranks and is disabled at the first and last', async () => {
      const { press, off, shown } = await ranked();
      expect([shown(), ...off()]).toEqual(['Near Invented', true, false]);

      await press('Next');
      expect([shown(), ...off()]).toEqual(['Far Invented', false, false]);
      await press('Next');
      expect([shown(), ...off()]).toEqual(['Last Invented', false, true]);
      await press('Next'); // past the end: nothing happens
      expect(shown()).toBe('Last Invented');

      await press('Previous');
      await press('Previous');
      await press('Previous'); // past the start
      expect([shown(), ...off()]).toEqual(['Near Invented', true, false]);
    });

    it('shares the selection with the circles and the list', async () => {
      const { press, off, shown, page, settle } = await ranked();
      const marked = () => [
        Array.from(page.querySelectorAll('.player'), (c) => c.classList.contains('selected')),
        Array.from(page.querySelectorAll('.pick'), (b) => b.getAttribute('aria-pressed')),
      ];

      await press('Next');
      expect(marked()).toEqual([
        [false, true, false],
        ['false', 'true', 'false'],
      ]);

      page.querySelectorAll<HTMLButtonElement>('.player')[2].click();
      await settle();
      expect(off()).toEqual([false, true]);
      await press('Previous');
      expect(shown()).toBe('Far Invented');
    });

    it('announces each change in one place only', async () => {
      const { press, page, step } = await ranked();
      const live = page.querySelectorAll('mx-head-to-head :is([role="status"], [aria-live])');
      expect(live).toHaveLength(1);
      const label = step('Next').textContent;

      await press('Next');
      expect(live[0].textContent).toContain('Comparing Far Invented, rank 2');
      // A button whose name changed would be read out a second time.
      expect(step('Next').textContent).toBe(label);
    });

    it('keeps focus on the button when it reaches the end', async () => {
      const { press, step, page } = await ranked([FIRST, SECOND]);
      document.body.appendChild(page);
      step('Next').focus();
      await press('Next');
      expect(step('Next').disabled).toBe(false);
      expect(document.activeElement).toBe(step('Next'));
      page.remove();
    });

    it('disables both when there is only one player', async () => {
      const { off } = await ranked([FIRST]);
      expect(off()).toEqual([true, true]);
    });
  });

  it('measures the longest word of the name, split at spaces and hyphens', async () => {
    const { answer, page } = await open();
    // "s" appears often here: only spaces and hyphens may split a word.
    await answer({ player: { ...CHOSEN, name: 'Sassos Ssissipopoulos-Os' } });
    const centre = page.querySelector<HTMLElement>('.centre')!;
    expect(centre.style.getPropertyValue('--longest-word')).toBe('14');
  });

  it('pauses the rings, and stays paused when the list reloads', async () => {
    const { answer, page, button, settle, toggle, navigated } = await open();
    await answer();
    const paused = () => page.querySelector('.rings')!.classList.contains('paused');
    expect(paused()).toBe(false);

    button('Pause rings')!.click();
    await settle();
    expect(paused()).toBe(true);

    toggle()!.click();
    await navigated();
    await answer();
    expect(paused()).toBe(true);

    button('Play rings')!.click();
    await settle();
    expect(paused()).toBe(false);
  });

  it('draws no orbit when there is nobody to compare', async () => {
    const { answer, page } = await open();
    await answer({ items: [] });
    expect(page.querySelector('mx-orbit-stage')).toBeNull();
  });

  it('opens from the Orbit button on the player profile', async () => {
    const { harness, http, navigated, router, request, page } = await open('/pro/players/1');
    TestBed.tick();
    http.expectOne('/api/players/1').flush({
      ...CHOSEN,
      source: 'Pro database',
      first_name: 'Test',
      last_name: 'Madeup',
      height_in_cm: 180,
      statistics: {
        ...CHOSEN,
        scope: 'Club matches only',
        goals: 30,
        assists: 18,
        minutes_played: 9000,
        yellow_cards: 7,
        red_cards: 0,
        first_match_date: '2020-08-01',
        last_match_date: '2026-05-24',
      },
    });
    await harness.fixture.whenStable();
    harness.detectChanges();

    const link = Array.from(page.ownerDocument.querySelectorAll('a')).find(
      (a) => a.textContent!.trim() === 'See who orbits this player',
    )!;
    link.click();
    await navigated();
    expect(router.url).toBe('/pro/players/1/similar');
    expect(request().request.url).toBe('/api/players/1/similar');
    expect(harness.routeNativeElement!.textContent).toContain('Pro database · Orbit');
  });
});

const WARNING =
  'No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played.';
const TAG = 'No match on record since 2024';

describe('Missing record tag', () => {
  const tagged = (element: Element | null) =>
    element!.querySelector('.mx-gap-tag')?.textContent!.trim();

  it('marks the ranked list and both players in the panel', async () => {
    const { answer, page } = await open();
    await answer({
      player: { ...CHOSEN, has_recent_match: false },
      items: [{ ...FIRST, has_recent_match: false }, SECOND],
    });
    expect(Array.from(page.querySelectorAll('ol li'), tagged)).toEqual([TAG, undefined]);
    expect(tagged(page.querySelector('mx-head-to-head .chosen'))).toBe(TAG);
    expect(tagged(page.querySelector('mx-head-to-head .selected'))).toBe(TAG);
  });

  it('marks an inactive player, and nobody with a recent match', async () => {
    const { answer, page } = await open();
    await answer({ items: [FIRST, { ...SECOND, has_recent_match: false }] });
    expect(Array.from(page.querySelectorAll('ol li'), tagged)).toEqual([undefined, TAG]);
    expect(tagged(page.querySelector('mx-head-to-head .chosen'))).toBeUndefined();
    expect(tagged(page.querySelector('mx-head-to-head .selected'))).toBeUndefined();
  });
});

// A club missing from the source's club list, with a name recovered elsewhere.
const RECOVERED = { current_club: null, last_known_club_name: 'Pretend Athletic' };
const SHOWN = 'Last known club: Pretend Athletic';

describe('Recovered club name', () => {
  it('is shown in the ranked list and for both players in the panel', async () => {
    const { answer, page } = await open();
    await answer({
      player: { ...CHOSEN, ...RECOVERED },
      items: [{ ...FIRST, ...RECOVERED }],
    });
    for (const selector of ['ol li', 'mx-head-to-head .chosen', 'mx-head-to-head .selected']) {
      expect(page.querySelector(selector)!.textContent!.replace(/\s+/g, ' ')).toContain(SHOWN);
    }
  });
});
