import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { BatchPlayer, PlayerList } from '../../pro/pro-api';
import { SHADOW_XI_STORAGE } from '../../pro/shadow-xi-store';

// Every player and club here is invented.
function invented(player_id: number, name: string, changes: Partial<BatchPlayer> = {}) {
  const player: BatchPlayer = {
    player_id,
    name,
    last_name: null,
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
    ...changes,
  };
  return player;
}

const saved = (changes: object = {}) =>
  JSON.stringify({ version: 1, formation: '4-3-3', slots: {}, unplaced: [], ...changes });

const clean = (element: Element | null) =>
  element ? element.textContent!.replace(/\s+/g, ' ').trim() : '';

async function open(stored: string | null = null) {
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
  await harness.navigateByUrl('/pro/shortlists');
  harness.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  const page = harness.routeNativeElement!;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
  };
  const request = () => {
    TestBed.tick();
    return http.expectOne((r) => r.url === '/api/players/batch');
  };
  const answer = async (...items: BatchPlayer[]) => {
    request().flush({ source: 'Pro database', items });
    await settle();
  };
  const noRequest = () => {
    TestBed.tick();
    http.expectNone((r) => r.url === '/api/players/batch');
  };
  const text = () => clean(page);
  const shirt = (key: string) => page.querySelector<HTMLButtonElement>(`[data-slot="${key}"]`)!;
  const tap = (key: string) => {
    shirt(key).click();
    harness.detectChanges();
  };
  const click = (words: string) => {
    [...page.querySelectorAll('button')].find((b) => clean(b) === words)!.click();
    harness.detectChanges();
  };
  const choose = (formation: string) => {
    const select = page.querySelector('select')!;
    select.value = formation;
    select.dispatchEvent(new Event('change'));
    harness.detectChanges();
  };
  const applyButton = () => page.querySelector<HTMLButtonElement>('.apply')!;
  const apply = () => {
    applyButton().focus();
    applyButton().click();
    harness.detectChanges();
  };
  const notice = () => clean(page.querySelector('.notice'));
  const panel = () => clean(page.querySelector('.panel'));
  return {
    storage,
    page,
    settle,
    request,
    answer,
    noRequest,
    text,
    shirt,
    tap,
    click,
    choose,
    apply,
    applyButton,
    notice,
    panel,
  };
}

const striker = invented(1, 'Test van Madeup', { last_name: 'van Madeup' });
const backup = invented(2, 'Test Backup');
const spare = invented(3, 'Test Spare');

describe('Shadow XI page', () => {
  describe('empty board', () => {
    it('shows 11 empty shirts, asks the API nothing and writes nothing', async () => {
      const { page, noRequest, text, shirt, storage } = await open();

      expect(page.querySelectorAll('[data-slot]')).toHaveLength(11);
      expect(shirt('st').getAttribute('aria-label')).toBe('Striker: empty');
      expect(text()).toContain('No players on your board yet.');
      expect(text()).toContain('Saved only in this browser. Clearing browser data removes it.');
      expect(text()).toContain('Tap a shirt to see who could wear it next.');
      expect(text()).toContain('Nobody is waiting for a position.');
      noRequest();
      expect(storage.text).toBeNull();
    });

    it('lists the shirts from goalkeeper to attack', async () => {
      const { page } = await open();

      const keys = [...page.querySelectorAll<HTMLElement>('[data-slot]')].map(
        (button) => button.dataset['slot'],
      );
      expect(keys[0]).toBe('gk');
      expect(keys.at(-1)).toBe('rw');
    });

    it('opens an empty slot with a link to Scout that filter', async () => {
      const { tap, panel, page, shirt } = await open();

      tap('lb');

      expect(shirt('lb').getAttribute('aria-pressed')).toBe('true');
      expect(panel()).toContain('Left back');
      expect(panel()).toContain('No targets here yet.');
      const link = page.querySelector('.scout')!;
      expect(clean(link)).toBe('Scout defenders');
      expect(link.getAttribute('href')).toBe('/pro/players?position=Defender');
    });
  });

  describe('with players', () => {
    const board = saved({ slots: { st: [1, 2] }, unplaced: [3] });

    it('asks for everyone once, and shows loading until they arrive', async () => {
      const { request, text, shirt } = await open(board);

      expect(text()).toContain('Loading your players…');
      expect(shirt('st').getAttribute('aria-label')).toBe(
        'Striker: loading, first choice, 1 backup',
      );
      expect(request().request.params.getAll('ids')).toEqual(['1', '2', '3']);
    });

    it('puts the whole name on the shirt when there is no last name', async () => {
      const { answer, shirt } = await open(saved({ slots: { st: [1] } }));
      await answer(invented(1, 'Test Du Fauxmont'));

      expect(clean(shirt('st').querySelector('.name'))).toBe('Test Du Fauxmont');
    });

    it('shows the last name and backups on the shirt, and the full name in words', async () => {
      const { answer, shirt, text } = await open(board);
      await answer(striker, backup, spare);

      expect(clean(shirt('st').querySelector('.name'))).toBe('van Madeup');
      expect(clean(shirt('st').querySelector('.backups'))).toBe('+1');
      expect(shirt('st').getAttribute('aria-label')).toBe(
        'Striker: Test van Madeup, first choice, 1 backup',
      );
      expect(shirt('st').querySelector('.flag')).toBeNull();
      expect(text()).not.toContain('Check the data: no match on record since 2024, or outside Season 2025');
      expect(text()).not.toContain('Loading');
    });

    it('lists a slot in order, and Unplaced', async () => {
      const { answer, tap, panel, page } = await open(board);
      await answer(striker, backup, spare);
      tap('st');

      expect(panel()).toMatch(/First choice ?Test van Madeup.*Backup 1 ?Test Backup/);
      expect(panel()).toContain('Centre-Forward · Age: 25');
      expect(panel()).toContain('Listed club: Fictional FC');
      expect(panel()).not.toContain('Listed position');
      expect(clean(page.querySelector('.unplaced'))).toContain('Test Spare');
      expect(page.querySelector('.panel a[href="/pro/players/1"]')).not.toBeNull();
      expect(clean(page.querySelector('.announce'))).toBe('Striker: 2 players');
    });

    it('labels an older listing, a missing record, the club and the position', async () => {
      const { answer, shirt, tap, panel, text } = await open(saved({ slots: { lb: [1] } }));
      await answer(
        invented(1, 'Test Old', {
          active: false,
          last_season: 2022,
          has_recent_match: false,
          current_club: null,
          last_known_club_name: 'Pretend Athletic',
          position: 'Defender',
          sub_position: 'Centre-Back',
        }),
      );
      tap('lb');

      expect(shirt('lb').querySelector('.flag')).not.toBeNull();
      expect(shirt('lb').getAttribute('aria-label')).toBe(
        'Left back: Test Old, first choice. No match on record since 2024. Last listed 2022',
      );
      expect(text()).toContain('Check the data: no match on record since 2024, or outside Season 2025');
      expect(panel()).toContain('Last known club: Pretend Athletic');
      expect(panel()).toContain('Last listed 2022');
      expect(panel()).toContain('No match on record since 2024');
      expect(panel()).toContain('Listed position: Centre-Back');
    });

    it('says Unknown for a missing club and position', async () => {
      const { answer, tap, panel } = await open(saved({ slots: { st: [1] } }));
      await answer(
        invented(1, 'Blank', { current_club: null, position: null, sub_position: null }),
      );
      tap('st');

      expect(panel()).toContain('Club: Unknown');
      expect(panel()).toContain('Listed position: Unknown');
    });

    it('shows a player the API leaves out as unavailable, and keeps the ID', async () => {
      const { answer, shirt, tap, panel, page, storage } = await open(board);
      await answer(backup); // 1 and 3 are not returned
      tap('st');

      expect(clean(shirt('st').querySelector('.name'))).toBe('N/A');
      expect(shirt('st').getAttribute('aria-label')).toBe(
        'Striker: player no longer available, first choice, 1 backup',
      );
      expect(panel()).toMatch(/First choice ?This player is no longer available\..*Test Backup/);
      expect(clean(page.querySelector('.unplaced'))).toContain(
        'This player is no longer available.',
      );
      expect(page.querySelector('.panel a[href="/pro/players/1"]')).toBeNull();
      expect(storage.text).toBe(board);
    });

    it.each([
      [503, 'Player data is unavailable right now.'],
      [500, 'Could not load your players.'],
    ])('keeps the board and offers a retry on error %i', async (status, message) => {
      const { request, settle, text, shirt, tap, panel, click, answer, storage } =
        await open(board);
      request().flush({ detail: 'x' }, { status, statusText: 'x' });
      await settle();
      tap('st');

      expect(text()).toContain(message);
      expect(shirt('st').getAttribute('aria-label')).toBe(
        'Striker: player not loaded, first choice, 1 backup',
      );
      expect(panel()).toContain('Player details not loaded.');
      expect(text()).not.toContain('no longer available');
      expect(storage.text).toBe(board);

      click('Try again');
      await answer(striker, backup, spare);
      expect(text()).not.toContain(message);
      expect(panel()).toContain('Test van Madeup');
    });
  });

  describe('formation', () => {
    it('shows the saved one', async () => {
      const { page, shirt } = await open(saved({ formation: '3-5-2' }));

      expect(page.querySelector('select')!.value).toBe('3-5-2');
      expect(shirt('lwb')).not.toBeNull();
    });

    it('changes nothing when only the list changes, and says who would move', async () => {
      const stored = saved({ slots: { gk: [2], st: [1, 3] } });
      const { answer, choose, notice, applyButton, shirt, storage, noRequest } = await open(stored);
      await answer(striker, backup, spare);
      expect(applyButton().getAttribute('aria-disabled')).toBe('true');
      expect(notice()).toBe('');

      choose('4-4-2');

      expect(storage.text).toBe(stored);
      expect(shirt('st')).not.toBeNull(); // still the 4-3-3 pitch
      expect(shirt('lst')).toBeNull();
      expect(notice()).toBe('Apply would move 2 players to Unplaced.'); // backups count
      expect(applyButton().getAttribute('aria-disabled')).toBeNull();
      noRequest();
    });

    it('says when nobody would move, and forgets a choice put back', async () => {
      const { answer, choose, apply, notice, applyButton, storage } = await open(
        saved({ slots: { gk: [2] } }),
      );
      await answer(backup);

      choose('3-5-2');
      expect(notice()).toBe('Apply would move no players to Unplaced.');

      choose('4-3-3');
      expect(notice()).toBe('');
      expect(applyButton().getAttribute('aria-disabled')).toBe('true');
      apply();
      expect(notice()).toBe('');
      expect(storage.text).toBe(saved({ slots: { gk: [2] } }));

      choose('4-4-2');
      apply();
      expect(notice()).toBe('Formation changed to 4-4-2.');
    });

    it('keeps the choice, and counts again, when a player is removed', async () => {
      const { answer, choose, notice, tap, click, page, settle } = await open(
        saved({ slots: { st: [1] } }),
      );
      await answer(striker);
      tap('st');
      choose('4-4-2');
      expect(notice()).toBe('Apply would move 1 player to Unplaced.');

      page.querySelector<HTMLButtonElement>('[data-action="remove"]')!.click();
      await settle();

      expect(page.querySelector('select')!.value).toBe('4-4-2');
      expect(notice()).toBe('Apply would move no players to Unplaced.');
    });

    it('applies it, saves it, says who moved and does not ask the API again', async () => {
      const { answer, choose, apply, applyButton, page, storage, noRequest, tap, panel } =
        await open(saved({ slots: { gk: [2], st: [1] } }));
      await answer(striker, backup);
      tap('st');

      choose('4-4-2');
      apply();

      expect(document.activeElement).toBe(applyButton());
      expect(applyButton().getAttribute('aria-disabled')).toBe('true');
      expect(JSON.parse(storage.text!).formation).toBe('4-4-2');
      expect(clean(page.querySelector('.notice'))).toBe('1 player moved to Unplaced.');
      expect(clean(page.querySelector('.unplaced'))).toContain('Test van Madeup');
      expect(panel()).toContain('Tap a shirt'); // the chosen slot has gone
      noRequest();
    });
  });

  describe('locked board', () => {
    it.each([
      ['{oops', 'cannot be read'],
      [saved({ version: 2 }), 'made by a newer version'],
    ])('explains %s and shows no pitch', async (stored, words) => {
      const { page, text, storage, noRequest } = await open(stored);

      expect(text()).toContain(words);
      expect(text()).toContain('It has not been changed.');
      expect(page.querySelector('mx-pitch')).toBeNull();
      expect(page.querySelector('select')).toBeNull();
      expect(text()).not.toContain('Delete and start');
      noRequest();
      expect(storage.text).toBe(stored);
    });

    it('does nothing until the new board is confirmed', async () => {
      const { click, text, storage } = await open('{oops');

      click('Start a new board');
      expect(text()).toContain('This cannot be undone.');
      expect(storage.text).toBe('{oops');

      click('Keep the saved board');
      expect(text()).not.toContain('This cannot be undone.');
      expect(storage.text).toBe('{oops');
    });

    it('starts an empty board after confirming', async () => {
      const { click, page, storage } = await open('{oops');

      click('Start a new board');
      click('Delete and start a new board');

      expect(storage.text).toBe(saved());
      expect(page.querySelectorAll('[data-slot]')).toHaveLength(11);
    });

    it('stays locked and says so when the new board cannot be written', async () => {
      const { click, text, storage } = await open('{oops');
      storage.full = true;

      click('Start a new board');
      click('Delete and start a new board');

      expect(text()).toContain('could not be saved, so the old one is still there');
      expect(text()).toContain('cannot be read');
      expect(storage.text).toBe('{oops');
    });
  });

  it('warns when changes are not being saved', async () => {
    const { storage, choose, apply, text } = await open();
    storage.full = true;

    choose('4-4-2');
    apply();

    expect(text()).toContain('Changes are not being saved on this device.');
  });
});
