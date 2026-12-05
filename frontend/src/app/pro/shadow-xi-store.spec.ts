import { TestBed } from '@angular/core/testing';
import { FORMATIONS, FORMATION_IDS } from './formations';
import { MOST_PLAYERS, SHADOW_XI_STORAGE, STORAGE_KEY, ShadowXiStore } from './shadow-xi-store';

// Every player ID here is invented.

/** Stands in for localStorage, and can be told to refuse. */
class FakeStorage {
  text: string | null;
  blocked = false; // reading and writing throw
  full = false; // writing throws
  writes = 0;

  constructor(text: string | null = null) {
    this.text = text;
  }

  getItem(key: string): string | null {
    expect(key).toBe(STORAGE_KEY);
    if (this.blocked) throw new DOMException('no', 'SecurityError');
    return this.text;
  }

  setItem(key: string, value: string): void {
    expect(key).toBe(STORAGE_KEY);
    if (this.blocked || this.full) throw new DOMException('no', 'QuotaExceededError');
    this.writes++;
    this.text = value;
  }

  saved() {
    return JSON.parse(this.text!);
  }
}

function open(storage = new FakeStorage()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: SHADOW_XI_STORAGE, useValue: () => storage }],
  });
  return { store: TestBed.inject(ShadowXiStore), storage };
}

const saved = (changes: object = {}) =>
  JSON.stringify({ version: 1, formation: '4-3-3', slots: {}, unplaced: [], ...changes });

describe('ShadowXiStore', () => {
  it('starts empty and writes nothing until something changes', () => {
    const { store, storage } = open();

    expect(store.board()).toEqual({ formation: '4-3-3', slots: {}, unplaced: [] });
    expect(store.problem()).toBeNull();
    expect(storage.writes).toBe(0);
  });

  it('saves only version, formation, IDs, slots and order', () => {
    const { store, storage } = open();
    store.add(1, 'st');
    store.add(2, 'st');
    store.add(3);

    expect(storage.saved()).toEqual({
      version: 1,
      formation: '4-3-3',
      slots: { st: [1, 2] },
      unplaced: [3],
    });
  });

  it('reads the board back', () => {
    const first = open();
    first.store.setFormation('3-5-2');
    first.store.add(1, 'cb');
    first.store.add(2);

    const { store } = open(first.storage);

    expect(store.board()).toEqual({ formation: '3-5-2', slots: { cb: [1] }, unplaced: [2] });
    expect(store.problem()).toBeNull();
  });

  it('keeps each player once', () => {
    const { store } = open();

    expect(store.add(1, 'st')).toBe('added');
    expect(store.add(1)).toBe('already');
    expect(store.playerIds()).toEqual([1]);
    expect(store.has(1)).toBe(true);
    expect(store.has(2)).toBe(false);
  });

  it('refuses a bad ID or a slot the formation does not have', () => {
    const { store, storage } = open();

    for (const id of [0, -1, 1.5, NaN, 2_147_483_648]) expect(store.add(id)).toBe('invalid');
    expect(store.add(1, 'lst')).toBe('invalid'); // not in 4-3-3
    expect(storage.writes).toBe(0);
  });

  it(`holds ${MOST_PLAYERS} players and no more`, () => {
    const { store } = open();
    for (let id = 1; id <= MOST_PLAYERS; id++) expect(store.add(id)).toBe('added');

    expect(store.add(999)).toBe('full');
    expect(store.playerIds()).toHaveLength(MOST_PLAYERS);
  });

  it('moves a player to another slot, to Unplaced and back', () => {
    const { store } = open();
    store.add(1, 'st');
    store.add(2, 'lw');

    expect(store.move(1, 'lw')).toBe(true);
    expect(store.board().slots).toEqual({ lw: [2, 1] }); // the empty slot is gone

    expect(store.move(2, null)).toBe(true);
    expect(store.board().unplaced).toEqual([2]);

    expect(store.move(1, 'lw')).toBe(false); // already there
    expect(store.move(1, 'lst')).toBe(false); // no such slot
    expect(store.move(99, 'st')).toBe(false); // not on the board
  });

  it('changes the order within a slot', () => {
    const { store } = open();
    for (const id of [1, 2, 3]) store.add(id, 'st');
    const order = () => store.board().slots['st'];

    store.moveUp(3);
    expect(order()).toEqual([1, 3, 2]);
    store.moveDown(1);
    expect(order()).toEqual([3, 1, 2]);
    store.makeFirstChoice(2);
    expect(order()).toEqual([2, 3, 1]);

    expect(store.moveUp(2)).toBe(false); // already first
    expect(store.moveDown(1)).toBe(false); // already last
    expect(store.makeFirstChoice(99)).toBe(false);
    expect(order()).toEqual([2, 3, 1]);
  });

  it('removes a player and puts them back where they were', () => {
    const { store, storage } = open();
    for (const id of [1, 2, 3]) store.add(id, 'st');

    const removed = store.remove(2)!;
    expect(storage.saved().slots).toEqual({ st: [1, 3] });

    expect(store.undo(removed)).toBe(true);
    expect(storage.saved().slots).toEqual({ st: [1, 2, 3] });
    expect(store.undo(removed)).toBe(false); // already back
    expect(store.remove(99)).toBeUndefined();
  });

  it('undoes into Unplaced when the slot has gone', () => {
    const { store } = open();
    store.add(1, 'st');
    const removed = store.remove(1)!;
    store.setFormation('4-4-2');

    store.undo(removed);

    expect(store.board().unplaced).toEqual([1]);
    expect(store.board().slots).toEqual({});
  });

  describe('formation changes', () => {
    it('keeps shared slots and moves the rest to Unplaced, in order', () => {
      const { store, storage } = open();
      store.add(9);
      store.add(1, 'gk');
      store.add(2, 'st');
      store.add(3, 'st');
      store.add(4, 'dm');

      const before = store.board();
      expect(store.unplacedBy('4-4-2')).toBe(3);
      expect(store.board()).toBe(before); // asking changes nothing

      expect(store.setFormation('4-4-2')).toBe(3);

      expect(store.board()).toEqual({
        formation: '4-4-2',
        slots: { gk: [1] },
        unplaced: [9, 4, 2, 3],
      });
      expect(storage.saved().unplaced).toEqual([9, 4, 2, 3]);
    });

    it.each(FORMATION_IDS)('loses nobody going from %s to any other', (from) => {
      for (const to of FORMATION_IDS) {
        const { store } = open();
        store.setFormation(from);
        // A first choice and a backup in all 11 slots.
        FORMATIONS[from].forEach(({ key }, i) => {
          store.add(i * 2 + 1, key);
          store.add(i * 2 + 2, key);
        });
        const before = [...store.playerIds()].sort((a, b) => a - b);

        store.setFormation(to);

        expect([...store.playerIds()].sort((a, b) => a - b)).toEqual(before);
        const keys = FORMATIONS[to].map((slot) => slot.key);
        for (const key of Object.keys(store.board().slots)) expect(keys).toContain(key);
        // And what was saved can be read again.
        expect(store.problem()).toBeNull();
      }
    });

    it('does nothing for the formation already chosen', () => {
      const { store, storage } = open();

      expect(store.setFormation('4-3-3')).toBe(0);
      expect(storage.writes).toBe(0);
    });
  });

  describe('saved data it cannot use', () => {
    it.each([
      ['not JSON', '{oops'],
      ['an empty text', ''],
      ['not an object', '[1, 2]'],
      ['null', 'null'],
      ['no version', JSON.stringify({ formation: '4-3-3', slots: {}, unplaced: [] })],
      ['a text version', saved({ version: '1' })],
      ['an older number', saved({ version: 0 })],
      ['an unknown formation', saved({ formation: '5-5-0' })],
      ['a slot not in the formation', saved({ slots: { lst: [1] } })],
      ['a slot that is not a list', saved({ slots: { st: 1 } })],
      ['Unplaced that is not a list', saved({ unplaced: {} })],
      ['a bad ID', saved({ unplaced: ['1'] })],
      ['a player twice', saved({ slots: { st: [1] }, unplaced: [1] })],
      ['too many players', saved({ unplaced: Array.from({ length: 51 }, (_, i) => i + 1) })],
      ['an extra field', saved({ notes: 'x' })],
    ])('leaves %s exactly as it was', (_, text) => {
      const { store, storage } = open(new FakeStorage(text));

      expect(store.problem()).toBe('unreadable');
      expect(store.locked()).toBe(true);
      expect(store.playerIds()).toEqual([]);
      expect(store.add(7)).toBe('locked');
      expect(store.setFormation('4-4-2')).toBe(0);
      expect(store.remove(1)).toBeUndefined();
      expect(storage.text).toBe(text);
      expect(storage.writes).toBe(0);
    });

    it('leaves a newer version exactly as it was', () => {
      const text = JSON.stringify({ version: 2, boards: [] });
      const { store, storage } = open(new FakeStorage(text));

      expect(store.problem()).toBe('newer');
      expect(store.add(7)).toBe('locked');
      expect(storage.text).toBe(text);
    });

    it('does not overwrite newer data that another tab saved meanwhile', () => {
      const { store, storage } = open();
      store.add(1);
      storage.text = saved({ version: 2 });

      expect(store.add(2)).toBe('locked');
      expect(store.problem()).toBe('newer');
      expect(storage.text).toBe(saved({ version: 2 }));
    });

    it('stays locked if the browser then blocks storage', () => {
      const { store, storage } = open(new FakeStorage('{oops'));
      storage.blocked = true;
      expect(store.add(1)).toBe('locked');

      storage.blocked = false;
      expect(store.add(1)).toBe('locked');
      expect(storage.text).toBe('{oops');
    });

    it('replaces it only when a new board is asked for', () => {
      const { store, storage } = open(new FakeStorage('{oops'));

      expect(store.startNewBoard()).toBe(true);

      expect(store.problem()).toBeNull();
      expect(storage.saved()).toEqual(JSON.parse(saved()));
      expect(store.add(1)).toBe('added');
    });

    it('stays locked if the new board cannot be written', () => {
      const { store, storage } = open(new FakeStorage('{oops'));
      storage.full = true;

      expect(store.startNewBoard()).toBe(false);
      expect(store.problem()).toBe('unreadable');
      expect(storage.text).toBe('{oops');
    });

    it('never replaces a good board with a new one', () => {
      const text = saved({ unplaced: [1] });
      const { store, storage } = open(new FakeStorage(text));

      expect(store.startNewBoard()).toBe(false);
      expect(storage.text).toBe(text);
    });
  });

  describe('blocked or full storage', () => {
    it('works in memory and says so when storage is blocked', () => {
      const storage = new FakeStorage();
      storage.blocked = true;
      const { store } = open(storage);

      expect(store.problem()).toBe('not-saving');
      expect(store.locked()).toBe(false);
      expect(store.add(1, 'st')).toBe('added');
      expect(store.add(2)).toBe('added');
      expect(store.playerIds()).toEqual([1, 2]);
      expect(store.problem()).toBe('not-saving');
    });

    it('survives a browser where even reaching localStorage throws', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: SHADOW_XI_STORAGE,
            useValue: () => {
              throw new DOMException('no', 'SecurityError');
            },
          },
        ],
      });
      const store = TestBed.inject(ShadowXiStore);

      expect(store.add(1)).toBe('added');
      expect(store.problem()).toBe('not-saving');
    });

    it('keeps every change while full, and saves them all once there is room', () => {
      const { store, storage } = open();
      store.add(1);
      storage.full = true;

      store.add(2);
      store.add(3);
      expect(store.problem()).toBe('not-saving');
      expect(store.playerIds()).toEqual([1, 2, 3]);
      expect(storage.saved().unplaced).toEqual([1]);

      storage.full = false;
      store.add(4);
      expect(store.problem()).toBeNull();
      expect(storage.saved().unplaced).toEqual([1, 2, 3, 4]);
    });
  });

  describe('two tabs', () => {
    const announce = (key: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key }));

    it('takes over what the other tab saved', () => {
      const { store, storage } = open();
      storage.text = saved({ unplaced: [5] });

      announce(STORAGE_KEY);

      expect(store.playerIds()).toEqual([5]);
    });

    it('edits on top of the saved board even before it hears of it', () => {
      const { store, storage } = open();
      store.add(1);
      storage.text = saved({ unplaced: [1, 5] });

      store.add(2);

      expect(storage.saved().unplaced).toEqual([1, 5, 2]);
    });

    it('empties when browser data is cleared, and ignores other keys', () => {
      const { store, storage } = open();
      store.add(1);

      storage.text = null;
      announce('something-else');
      expect(store.playerIds()).toEqual([1]);

      announce(null);
      expect(store.playerIds()).toEqual([]);
    });
  });

  it('uses localStorage when nothing else is provided', () => {
    TestBed.resetTestingModule();
    expect(TestBed.inject(SHADOW_XI_STORAGE)()).toBe(window.localStorage);
  });
});
