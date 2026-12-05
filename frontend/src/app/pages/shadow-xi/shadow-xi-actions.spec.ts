import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { BatchPlayer } from '../../pro/pro-api';
import { SHADOW_XI_STORAGE } from '../../pro/shadow-xi-store';

// Adding, moving and removing players on the Shadow XI page.
// Every player and club here is invented.

function invented(player_id: number, last_name: string): BatchPlayer {
  return {
    player_id,
    name: `Test ${last_name}`,
    last_name,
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

const EVERYBODY = ['One', 'Two', 'Three', 'Four'].map((name, i) => invented(i + 1, name));

const clean = (element: Element | null | undefined) =>
  element ? element.textContent!.replace(/\s+/g, ' ').trim() : '';

/** Opens the page with this board; `gone` IDs are not returned by the API. */
async function open(board: object, gone: number[] = []) {
  const storage = {
    text: JSON.stringify({ version: 1, formation: '4-3-3', slots: {}, unplaced: [], ...board }),
    getItem: () => storage.text,
    setItem: (_: string, value: string) => void (storage.text = value),
  };
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      { provide: SHADOW_XI_STORAGE, useValue: () => storage },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/pro/shortlists');
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const page = harness.routeNativeElement!;

  const draw = () => {
    harness.detectChanges();
    TestBed.tick(); // runs requests and moves focus
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    draw();
  };
  const batches = () => {
    TestBed.tick();
    return http.match((r) => r.url === '/api/players/batch');
  };
  /** Answer the batch request that is waiting, if any. */
  const answer = async () => {
    for (const request of batches().filter((r) => !r.cancelled)) {
      const ids = request.request.params.getAll('ids')!.map(Number);
      request.flush({
        source: 'Pro database',
        items: EVERYBODY.filter((p) => ids.includes(p.player_id) && !gone.includes(p.player_id)),
      });
    }
    await settle();
  };
  await answer();

  const saved = () => JSON.parse(storage.text);
  const q = <T extends Element = HTMLElement>(selector: string) =>
    page.querySelector<T & HTMLElement>(selector)!;
  const row = (id: number) => q(`[data-player="${id}"]`);
  const button = (id: number, action: string) =>
    q<HTMLButtonElement>(`[data-player="${id}"] [data-action="${action}"]`);
  const press = (element: HTMLElement) => {
    element.focus();
    element.click();
    draw();
  };
  const act = (id: number, action: string) => press(button(id, action));
  const tap = (key: string) => press(q(`[data-slot="${key}"]`));
  const pickPlace = (id: number, value: string) => {
    const select = q<HTMLSelectElement>(`[data-player="${id}"] select`);
    select.value = value;
    select.dispatchEvent(new Event('change'));
    draw();
  };
  const order = () =>
    [...page.querySelectorAll<HTMLElement>('.panel [data-player]')].map((li) =>
      Number(li.dataset['player']),
    );
  const search = async (name: string, found: BatchPlayer[]) => {
    const box = q<HTMLInputElement>('.panel input[type="search"]');
    box.value = name;
    box.dispatchEvent(new Event('input'));
    q<HTMLFormElement>('.panel form[role="search"]').requestSubmit();
    draw();
    const request = http.expectOne((r) => r.url === '/api/players');
    request.flush({
      source: 'Pro database',
      page: 1,
      page_size: 8,
      total: found.length,
      items: found,
    });
    await settle();
    return [...page.querySelectorAll<HTMLButtonElement>('mx-player-picker li button')];
  };
  const said = () => clean(q('.said'));
  const focused = () => document.activeElement as HTMLElement;

  return {
    page,
    saved,
    q,
    row,
    button,
    press,
    act,
    tap,
    pickPlace,
    order,
    search,
    said,
    focused,
    answer,
    batches,
    draw,
  };
}

describe('Shadow XI actions', () => {
  describe('slot search', () => {
    it('adds the chosen player to the open slot and keeps focus on the result', async () => {
      const { tap, search, press, saved, said, answer, order, focused } = await open({});
      tap('st');

      const [result] = await search('test', [EVERYBODY[0]]);
      press(result);

      expect(saved().slots).toEqual({ st: [1] });
      expect(said()).toBe('Added to Striker. 1 on your board.');
      expect(focused()).toBe(result);
      expect(result.getAttribute('aria-disabled')).toBe('true');
      expect(clean(result)).toContain('On your board');
      await answer();
      expect(order()).toEqual([1]);
    });

    it('does not move or add twice somebody already on the board', async () => {
      const { tap, search, press, saved } = await open({ slots: { lw: [1] } });
      tap('st');

      const [result] = await search('test', [EVERYBODY[0]]);
      press(result);

      expect(clean(result)).toContain('On your board');
      expect(saved().slots).toEqual({ lw: [1] });
    });

    it('starts a new search for each slot and names it', async () => {
      const { tap, search, q } = await open({});
      tap('st');
      await search('test', [EVERYBODY[0]]);

      tap('gk');

      expect(q<HTMLInputElement>('.panel input[type="search"]').value).toBe('');
      expect(q('.panel form[role="search"]').getAttribute('aria-label')).toBe(
        'Search for a player for Goalkeeper',
      );
    });

    it('says why when the board is full', async () => {
      const unplaced = Array.from({ length: 50 }, (_, i) => i + 1);
      const { tap, page, q } = await open({ unplaced });
      tap('st');

      expect(clean(q('.panel'))).toContain('Your board is full (50 players).');
      expect(page.querySelector('mx-player-picker')).toBeNull();
    });
  });

  it('keeps players on screen while the board is asked about again', async () => {
    const { tap, act, row, batches, page } = await open({ slots: { st: [1, 2] } });
    tap('st');

    act(2, 'remove'); // the IDs change, so the API is asked again

    expect(batches().length).toBe(1);
    expect(clean(row(1))).toContain('Test One');
    expect(page.querySelector('mx-loading-state')).toBeNull();
  });

  describe('order', () => {
    const board = { slots: { st: [1, 2, 3] } };

    it('moves down, up and to first choice, keeping focus on the button', async () => {
      const { tap, act, order, saved, said, focused, button } = await open(board);
      tap('st');

      act(1, 'down');
      expect(order()).toEqual([2, 1, 3]);
      expect(said()).toBe('Test One is now backup 1.');
      expect(focused()).toBe(button(1, 'down'));

      act(1, 'up');
      expect(order()).toEqual([1, 2, 3]);
      expect(said()).toBe('Test One is now first choice.');
      expect(focused()).toBe(button(1, 'up'));

      act(3, 'first');
      expect(order()).toEqual([3, 1, 2]);
      expect(saved().slots.st).toEqual([3, 1, 2]);
      expect(focused()).toBe(button(3, 'first'));
    });

    it('marks the buttons that cannot act, without taking them away', async () => {
      const { tap, act, button, saved } = await open(board);
      tap('st');

      for (const [id, action] of [
        [1, 'up'],
        [1, 'first'],
        [3, 'down'],
      ] as const) {
        expect(button(id, action).getAttribute('aria-disabled')).toBe('true');
        expect(button(id, action).disabled).toBe(false);
        act(id, action);
      }
      expect(saved().slots.st).toEqual([1, 2, 3]);
    });

    it('names the player in every button', async () => {
      const { tap, row } = await open(board);
      tap('st');

      const labels = [...row(2).querySelectorAll('button')].map(clean);
      expect(labels).toEqual([
        'Move up: Test Two',
        'Move down: Test Two',
        'Make first choice: Test Two',
        'Move: Test Two',
        'Remove: Test Two',
      ]);
    });
  });

  describe('move to', () => {
    it('moves only when the Move button is pressed', async () => {
      const { tap, pickPlace, act, saved, said, focused, q } = await open({ slots: { st: [1] } });
      tap('st');

      act(1, 'move'); // nothing chosen yet
      pickPlace(1, 'lw');
      expect(saved().slots).toEqual({ st: [1] });

      act(1, 'move');
      expect(saved().slots).toEqual({ lw: [1] });
      expect(said()).toBe('Moved Test One to Left winger.');
      expect(focused()).toBe(q('#slot-title'));
    });

    it('offers every other slot and Unplaced, not the one the player is in', async () => {
      const { tap, row } = await open({ slots: { st: [1] }, unplaced: [2] });
      tap('st');

      const values = (id: number) =>
        [...row(id).querySelectorAll('option')].map((option) => option.value);
      expect(values(1)).toHaveLength(1 + 10 + 1); // "Choose…", other slots, Unplaced
      expect(values(1)).toContain('unplaced');
      expect(values(1)).not.toContain('st');
      expect(values(2)).toHaveLength(1 + 11);
      expect(values(2)).not.toContain('unplaced');
    });

    it('moves between a slot and Unplaced both ways', async () => {
      const { tap, pickPlace, act, saved, focused, q, row } = await open({ unplaced: [1] });

      expect(row(1).querySelector('[data-action="up"]')).toBeNull(); // no order here
      pickPlace(1, 'gk');
      act(1, 'move');
      expect(saved()).toMatchObject({ slots: { gk: [1] }, unplaced: [] });
      expect(focused()).toBe(q('#unplaced-title'));

      tap('gk');
      pickPlace(1, 'unplaced');
      act(1, 'move');
      expect(saved()).toMatchObject({ slots: {}, unplaced: [1] });
    });
  });

  describe('remove and undo', () => {
    it('removes from a slot, offers Undo there and puts the player back in place', async () => {
      const { tap, act, press, saved, said, focused, q, button, page, answer } = await open({
        slots: { st: [1, 2, 3] },
      });
      tap('st');

      act(2, 'remove');
      expect(saved().slots.st).toEqual([1, 3]);
      expect(said()).toBe('Removed Test Two from Striker.');
      expect(clean(q('.panel .undo'))).toContain('Removed Test Two from Striker.');
      expect(focused()).toBe(q('[data-undo]'));
      await answer();

      press(q('[data-undo]'));
      expect(saved().slots.st).toEqual([1, 2, 3]);
      expect(said()).toBe('Test Two is back in Striker.');
      expect(page.querySelector('.undo')).toBeNull();
      expect(focused()).toBe(button(2, 'remove'));
    });

    it('removes from Unplaced and offers Undo there', async () => {
      const { act, press, saved, q, page } = await open({ unplaced: [1] });

      act(1, 'remove');
      expect(saved().unplaced).toEqual([]);
      expect(clean(q('.unplaced .undo'))).toContain('Removed Test One from Unplaced.');
      expect(page.querySelector('.panel .undo')).toBeNull();
      expect(clean(q('.unplaced'))).toContain('Nobody is waiting for a position.');

      press(q('[data-undo]'));
      expect(saved().unplaced).toEqual([1]);
    });

    it('removes an unavailable player, in a slot and in Unplaced', async () => {
      const { tap, act, press, q, row, saved, said } = await open(
        { slots: { st: [1, 2] }, unplaced: [3] },
        [2, 3],
      );
      tap('st');
      expect(clean(row(2))).toContain('This player is no longer available.');
      expect(clean(row(2))).toContain('Remove: unavailable player, backup 1');
      expect(clean(row(3))).toContain('Remove: unavailable player, unplaced 1');

      act(2, 'remove');
      act(3, 'remove');

      expect(saved()).toMatchObject({ slots: { st: [1] }, unplaced: [] });
      expect(said()).toBe('Removed unavailable player, unplaced 1 from Unplaced.');

      press(q('[data-undo]'));
      expect(said()).toBe('Unavailable player, unplaced 1 is back in Unplaced.');
    });
  });
});
