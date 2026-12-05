import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { PlayerProfile } from '../../pro/pro-api';

// Every player and number here is invented.
function invented(player_id: number, last_name: string, changes: Partial<PlayerProfile> = {}) {
  const player: PlayerProfile = {
    source: 'Pro database',
    player_id,
    name: `Test ${last_name}`,
    first_name: 'Test',
    last_name,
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
    statistics: {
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
    },
    ...changes,
  };
  return player;
}

async function open(url: string) {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const page = harness.routeNativeElement!;
  // Not whenStable(): that waits for the other player's request too.
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
  };
  const request = (id: number) => {
    TestBed.tick();
    return http.expectOne(`/api/players/${id}`);
  };
  const answer = async (player: PlayerProfile) => {
    request(player.player_id).flush(player);
    await settle();
  };
  const fail = async (id: number, status: number) => {
    request(id).flush({ detail: 'x' }, { status, statusText: 'x' });
    await settle();
  };
  const go = async (next: string) => {
    await harness.navigateByUrl(next);
    harness.detectChanges();
    TestBed.tick();
  };
  const clean = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  const heading = () => clean(page.querySelector('h1')!);
  const panel = (number: 1 | 2) => clean(page.querySelectorAll('.panel')[number - 1]);
  const announced = () => clean(page.querySelector('.announce')!);
  const title = () => TestBed.inject(Title).getTitle();
  /** No request may be waiting, or have been sent unnoticed. */
  const quiet = () => {
    TestBed.tick();
    http.expectNone(() => true);
  };
  return { page, answer, fail, request, settle, go, heading, panel, announced, title, quiet };
}

describe('Face-off with nobody chosen', () => {
  it('shows two empty panels and asks the API nothing', async () => {
    const { heading, panel, quiet, title, page } = await open('/pro/compare');
    expect(heading()).toBe('Face-off');
    expect(title()).toBe('Face-off · MetrikXI');
    expect(panel(1)).toMatch(/^Player 1 ?No player chosen yet\./);
    expect(panel(2)).toMatch(/^Player 2 ?No player chosen yet\./);
    expect(page.textContent).toContain('Club matches only, up to 24 May 2026');
    quiet();
  });

  it('treats an empty value as nobody', async () => {
    const { panel, quiet } = await open('/pro/compare?a=&b=');
    expect(panel(1)).toContain('No player chosen yet.');
    expect(panel(2)).toContain('No player chosen yet.');
    quiet();
  });
});

describe('Face-off players', () => {
  it('loads one player and leaves the other side empty', async () => {
    const { answer, heading, panel, announced, quiet } = await open('/pro/compare?b=2');
    await answer(invented(2, 'Beta'));
    expect(heading()).toBe('Face-off');
    expect(announced()).toBe('');
    expect(panel(1)).toContain('No player chosen yet.');
    expect(panel(2)).toContain('Test Beta');
    expect(panel(2)).toContain('Centre-Forward · Age: 25 Listed club: Fictional FC');
    quiet();
  });

  it('loads both and names them in the headline, title and announcement', async () => {
    const { answer, heading, title, announced, page } = await open('/pro/compare?a=1&b=2');
    await answer(invented(1, 'Alpha'));
    await answer(invented(2, 'Beta'));
    expect(heading()).toBe('Alpha versus Beta');
    expect(title()).toBe('Face-off: Alpha v Beta · MetrikXI');
    expect(announced()).toBe('Comparing Test Alpha with Test Beta.');
    const profiles = Array.from(page.querySelectorAll('.panel a'), (a) => a.getAttribute('href'));
    expect(profiles).toEqual(['/pro/players/1', '/pro/players/2']);
    expect(page.textContent).not.toContain('%');
  });

  it('uses full names when both have the same surname', async () => {
    const { answer, heading } = await open('/pro/compare?a=1&b=2');
    await answer(invented(1, 'Alpha', { name: 'One Alpha' }));
    await answer(invented(2, 'Alpha', { name: 'Two Alpha' }));
    expect(heading()).toBe('One Alpha versus Two Alpha');
  });

  it('says Unknown, and when a player was last listed', async () => {
    const { answer, panel } = await open('/pro/compare?a=1');
    await answer(
      invented(1, 'Alpha', {
        position: null,
        sub_position: null,
        current_club: null,
        last_known_club_name: null,
        active: false,
        last_season: 2022,
      }),
    );
    expect(panel(1)).toContain('Unknown · Age: 25');
    expect(panel(1)).toContain('Club: Unknown');
    expect(panel(1)).toContain('Last listed: 2022');
  });

  it('follows the address when it changes', async () => {
    const { answer, go, heading, title, panel, quiet } = await open('/pro/compare?a=1&b=2');
    await answer(invented(1, 'Alpha'));
    await answer(invented(2, 'Beta'));

    await go('/pro/compare?a=1&b=3');
    expect(heading()).toBe('Face-off');
    expect(title()).toBe('Face-off · MetrikXI');
    expect(panel(2)).toContain('Loading player…');
    await answer(invented(3, 'Gamma'));
    expect(heading()).toBe('Alpha versus Gamma');

    await go('/pro/compare');
    expect(panel(1)).toContain('No player chosen yet.');
    expect(panel(2)).toContain('No player chosen yet.');
    quiet();
  });
});

describe('Face-off table on the page', () => {
  it('appears only when both players have loaded', async () => {
    const { answer, go, page } = await open('/pro/compare?a=1&b=2');
    await answer(invented(1, 'Alpha'));
    expect(page.querySelector('table')).toBeNull();
    await answer(invented(2, 'Beta'));
    expect(page.querySelector('table')!.textContent).toContain('0.250');

    await go('/pro/compare?a=1');
    expect(page.querySelector('table')).toBeNull();
  });
});

describe('Face-off problems', () => {
  it('shows a loading state in each panel', async () => {
    const { panel, request } = await open('/pro/compare?a=1&b=2');
    expect(panel(1)).toContain('Loading player…');
    expect(panel(2)).toContain('Loading player…');
    request(1);
    request(2);
  });

  it('says "not found" for that side only', async () => {
    const { answer, fail, panel, heading } = await open('/pro/compare?a=1&b=2');
    await answer(invented(1, 'Alpha'));
    await fail(2, 404);
    expect(panel(1)).toContain('Test Alpha');
    expect(panel(2)).toContain('Player not found');
    expect(heading()).toBe('Face-off');
  });

  it.each(['abc', '0', '-1', '1.5', '2147483648', '1&a=2'])(
    'refuses the ID "%s" without asking the API',
    async (bad) => {
      const { panel, quiet } = await open(`/pro/compare?a=${bad}`);
      expect(panel(1)).toContain('Player not found');
      quiet();
    },
  );

  it.each([
    [500, 'Could not load player 2.'],
    [503, 'The player database is not available.'],
  ])('shows an error for status %s and can try again', async (status, message) => {
    const { answer, fail, panel, page, settle } = await open('/pro/compare?a=1&b=2');
    document.body.appendChild(page);
    await answer(invented(1, 'Alpha'));
    await fail(2, status);
    expect(panel(1)).toContain('Test Alpha');
    expect(panel(2)).toContain(message);

    page.querySelector<HTMLButtonElement>('mx-error-state button')!.click();
    await Promise.resolve();
    expect(document.activeElement).toBe(page.querySelector('#player-2'));
    await answer(invented(2, 'Beta'));
    await settle();
    expect(panel(2)).toContain('Test Beta');
    page.remove();
  });

  it.each(['/pro/compare?a=7&b=7', '/pro/compare?a=7&b=007'])(
    'will not compare a player with themselves: %s',
    async (url) => {
      const { answer, panel, heading, quiet } = await open(url);
      await answer(invented(7, 'Alpha'));
      expect(panel(1)).toContain('Test Alpha');
      expect(panel(2)).toContain('Choose a different player');
      expect(heading()).toBe('Face-off');
      quiet(); // one request, not two
    },
  );
});

/** The search in one panel, with the ways a person uses it. */
async function searching(url: string) {
  const opened = await open(url);
  const { page, settle } = opened;
  const http = TestBed.inject(HttpTestingController);
  const side = (number: 1 | 2) => page.querySelectorAll<HTMLElement>('.panel')[number - 1];
  const box = (number: 1 | 2) => side(number).querySelector<HTMLInputElement>('[name="name"]');
  const type = async (number: 1 | 2, value: string) => {
    box(number)!.value = value;
    box(number)!.dispatchEvent(new Event('input'));
    await settle();
  };
  /** Longer than the typing pause. */
  const pause = async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await settle();
  };
  const sent = () => {
    TestBed.tick();
    return http.expectOne((request) => request.url === '/api/players');
  };
  const found = (...players: PlayerProfile[]) => ({
    source: 'Pro database',
    page: 1,
    page_size: 8,
    total: players.length,
    items: players,
  });
  const results = (number: 1 | 2) =>
    Array.from(side(number).querySelectorAll<HTMLButtonElement>('li button'));
  const names = (number: 1 | 2) =>
    results(number).map((button) => button.querySelector('.name')!.textContent);
  const status = (number: 1 | 2) => side(number).querySelector('.summary')!.textContent!.trim();
  const change = (number: 1 | 2) => side(number).querySelector<HTMLButtonElement>('.change')!;
  const address = () => TestBed.inject(Router).url;
  /** Type, wait and answer, in one go. */
  const search = async (number: 1 | 2, value: string, ...players: PlayerProfile[]) => {
    await type(number, value);
    await pause();
    sent().flush(found(...players));
    await settle();
  };
  return {
    ...opened,
    ...{ side, box, type, pause, sent, found, results, names, status, change, address, search },
  };
}

describe('Face-off search', () => {
  it('is offered on empty, not-found and duplicate sides only', async () => {
    const { answer, box } = await searching('/pro/compare?a=7&b=7');
    await answer(invented(7, 'Alpha'));
    expect(box(1)).toBeNull();
    expect(box(2)).not.toBeNull();

    TestBed.resetTestingModule();
    const other = await searching('/pro/compare?a=abc');
    expect(other.box(1)).not.toBeNull();
    expect(other.box(2)).not.toBeNull();
  });

  it('waits for 2 letters and a pause, and leaves inactive players out', async () => {
    const { type, pause, sent, quiet, status } = await searching('/pro/compare');
    await type(1, 'a');
    await pause();
    expect(status(1)).toBe('Type at least 2 letters.');
    quiet();

    await type(1, 'al');
    quiet(); // not before the pause
    await pause();
    const { params } = sent().request;
    expect(params.get('name')).toBe('al');
    expect(params.get('active_only')).toBe('true');
    expect(params.get('page_size')).toBe('8');
  });

  it('can include inactive players, and labels them', async () => {
    const { search, side, sent, settle, found, results } = await searching('/pro/compare');
    await search(1, 'alpha');
    side(1).querySelector<HTMLInputElement>('[type="checkbox"]')!.click();
    await settle();
    const request = sent();
    expect(request.request.params.get('active_only')).toBe('false');
    request.flush(
      found(invented(1, 'Alpha', { active: false, last_season: 2022, current_club: null })),
    );
    await settle();
    expect(results(1)[0].textContent).toContain('Last listed: 2022');
    expect(results(1)[0].textContent!.replace(/\s+/g, ' ')).toContain('Club: Unknown');
  });

  it('hides the old results as soon as the name changes', async () => {
    const { search, type, names, status } = await searching('/pro/compare');
    await search(1, 'al', invented(1, 'Alpha'));
    expect(names(1)).toEqual(['Test Alpha']);

    await type(1, 'alb'); // the pause has not passed yet
    expect(names(1)).toEqual([]);
    expect(status(1)).toBe('Searching…');
  });

  it('cancels a slow search, so it cannot replace a newer one', async () => {
    const { type, pause, sent, found, settle, names } = await searching('/pro/compare');
    await type(1, 'al');
    await pause();
    const slow = sent();

    await type(1, 'bet');
    await pause();
    const quick = sent();
    expect(slow.cancelled).toBe(true);
    quick.flush(found(invented(2, 'Beta')));
    await settle();
    expect(names(1)).toEqual(['Test Beta']);
  });

  it('drops a search when the box is emptied', async () => {
    const { type, pause, sent, quiet, status, names } = await searching('/pro/compare');
    await type(1, 'al');
    await pause();
    const slow = sent();
    await type(1, '');
    expect(slow.cancelled).toBe(true);
    expect(status(1)).toBe('');
    expect(names(1)).toEqual([]);
    quiet();
  });

  it('says how many matched', async () => {
    const { search, type, pause, sent, found, settle, status } = await searching('/pro/compare');
    await search(1, 'zz');
    expect(status(1)).toBe('No players match.');
    await search(1, 'al', invented(1, 'Alpha'));
    expect(status(1)).toBe('1 player found.');

    await type(1, 'te');
    await pause();
    sent().flush({ ...found(invented(1, 'Alpha')), total: 1234 });
    await settle();
    expect(status(1)).toBe('Showing 1 of 1,234. Type more to narrow.');
  });

  it('can try a failed search again, with focus in the box', async () => {
    const { page, type, pause, sent, settle, found, side, box, names } =
      await searching('/pro/compare');
    document.body.appendChild(page);
    await type(1, 'al');
    await pause();
    sent().flush(null, { status: 503, statusText: 'x' });
    await settle();
    expect(side(1).textContent).toContain('The player database is not available.');

    side(1).querySelector<HTMLButtonElement>('mx-error-state button')!.click();
    await settle();
    expect(document.activeElement).toBe(box(1));
    sent().flush(found(invented(1, 'Alpha')));
    await settle();
    expect(names(1)).toEqual(['Test Alpha']);
    page.remove();
  });
});

describe('Face-off choosing', () => {
  it('puts the choice in the address, keeps the other side and moves focus', async () => {
    const { page, answer, search, results, address, settle, panel } =
      await searching('/pro/compare?a=1');
    document.body.appendChild(page);
    await answer(invented(1, 'Alpha'));
    await search(2, 'bet', invented(2, 'Beta'));
    results(2)[0].click();
    await settle();

    expect(address()).toBe('/pro/compare?a=1&b=2');
    expect(document.activeElement).toBe(page.querySelector('#player-2'));
    await answer(invented(2, 'Beta'));
    expect(panel(2)).toContain('Test Beta');
    page.remove();
  });

  it('will not choose the player on the other side', async () => {
    const { answer, search, results, address, settle, quiet } = await searching('/pro/compare?a=1');
    await answer(invented(1, 'Alpha'));
    await search(2, 'alp', invented(1, 'Alpha'));
    expect(results(2)[0].textContent).toContain('Already chosen');
    expect(results(2)[0].getAttribute('aria-disabled')).toBe('true');

    results(2)[0].click();
    await settle();
    expect(address()).toBe('/pro/compare?a=1');
    quiet();
  });

  it('"Change" empties that side only and puts focus in its search box', async () => {
    const { page, answer, change, address, settle, box, panel, quiet } =
      await searching('/pro/compare?a=1&b=2');
    document.body.appendChild(page);
    await answer(invented(1, 'Alpha'));
    await answer(invented(2, 'Beta'));
    expect(change(1).textContent!.replace(/\s+/g, ' ').trim()).toBe('Change player 1');

    change(1).click();
    await settle();
    expect(address()).toBe('/pro/compare?b=2');
    expect(document.activeElement).toBe(box(1));
    expect(panel(2)).toContain('Test Beta');
    quiet(); // the other player is not loaded again
    page.remove();
  });

  it('does not steal focus when a side empties without "Change"', async () => {
    const { page, answer, change, go, settle, box } = await searching('/pro/compare?a=1');
    document.body.appendChild(page);
    await answer(invented(1, 'Alpha'));
    change(1).click();
    await settle();
    box(1)!.blur();

    await go('/pro/compare?a=1');
    await answer(invented(1, 'Alpha'));
    await go('/pro/compare');
    await settle();
    expect(document.activeElement).not.toBe(box(1));
    page.remove();
  });

  it('offers "Change" when a player cannot be loaded', async () => {
    const { fail, change, address, settle, box } = await searching('/pro/compare?a=1');
    await fail(1, 500);
    change(1).click();
    await settle();
    expect(address()).toBe('/pro/compare');
    expect(box(1)).not.toBeNull();
  });
});

const WARNING =
  'No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played.';
const TAG = 'No match on record since 2024';

describe('Missing record tag', () => {
  it('marks a panel, even while the other side is empty', async () => {
    const { answer, page } = await open('/pro/compare?a=1');
    await answer(invented(1, 'Alpha', { has_recent_match: false }));
    const panels = Array.from(page.querySelectorAll('.panel'), (panel) =>
      panel.querySelector('.player .mx-gap-tag')?.textContent!.trim(),
    );
    expect(panels).toEqual([TAG, undefined]);
  });

  it('marks search results without a recent match', async () => {
    const { search, results } = await searching('/pro/compare');
    await search(1, 'al', invented(1, 'Alpha', { has_recent_match: false }), invented(2, 'Beta'));
    expect(results(1)[0].textContent).toContain(TAG);
    expect(results(1)[1].textContent).not.toContain(TAG);
  });
});

// A club missing from the source's club list, with a name recovered elsewhere.
const RECOVERED = { current_club: null, last_known_club_name: 'Pretend Athletic' };
const SHOWN = 'Last known club: Pretend Athletic';

describe('Recovered club name', () => {
  it('is shown on a panel', async () => {
    const { answer, panel } = await open('/pro/compare?a=1');
    await answer(invented(1, 'Alpha', RECOVERED));
    expect(panel(1)).toContain(SHOWN);
  });

  it('is shown in the search results', async () => {
    const { search, results } = await searching('/pro/compare');
    await search(1, 'al', invented(1, 'Alpha', RECOVERED));
    expect(results(1)[0].textContent!.replace(/\s+/g, ' ')).toContain(SHOWN);
  });
});
