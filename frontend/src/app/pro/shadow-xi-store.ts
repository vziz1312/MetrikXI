import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { DEFAULT_FORMATION, FORMATIONS, FormationId, isFormationId } from './formations';

// The Shadow XI board, saved in this browser only. Pages use this service and
// never touch the storage, so accounts can later replace what is behind it.

export const STORAGE_KEY = 'metrikxi.shadowxi';
const VERSION = 1;
export const MOST_PLAYERS = 50; // also the most GET /players/batch accepts
const LARGEST_ID = 2_147_483_647; // the API refuses larger numbers

/** Player IDs and where they are. Nothing else about a player is ever kept. */
export interface Board {
  formation: FormationId;
  /** Slot key -> IDs, first choice first. A slot with nobody has no entry. */
  slots: Readonly<Record<string, readonly number[]>>;
  unplaced: readonly number[];
}

/**
 * unreadable, newer: something is saved that we cannot use. The board is locked,
 * so that it is not overwritten.
 * not-saving: the browser blocks storage or it is full. Changes live in memory.
 */
export type StorageProblem = 'unreadable' | 'newer' | 'not-saving';

export type AddResult = 'added' | 'already' | 'full' | 'locked' | 'invalid';

/** What remove() took away, for undo(). */
export interface Removed {
  playerId: number;
  slot: string | null; // null: Unplaced
  index: number;
}

/** A function, because merely reading window.localStorage can throw. */
export const SHADOW_XI_STORAGE = new InjectionToken<() => Pick<Storage, 'getItem' | 'setItem'>>(
  'Shadow XI storage',
  { providedIn: 'root', factory: () => () => window.localStorage },
);

function emptyBoard(): Board {
  return { formation: DEFAULT_FORMATION, slots: {}, unplaced: [] };
}

function everyone({ slots, unplaced }: Board): number[] {
  return [...Object.values(slots).flat(), ...unplaced];
}

function isPlayerId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= LARGEST_ID;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The saved text as a board, or why it cannot be used. Anything may be in there. */
function parse(text: string): Board | 'unreadable' | 'newer' {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return 'unreadable';
  }
  if (!isObject(data)) return 'unreadable';

  const { version, formation, slots, unplaced, ...rest } = data;
  if (typeof version === 'number' && version > VERSION) return 'newer';
  // An extra field would be lost on the next save, so it counts as unreadable.
  if (version !== VERSION || Object.keys(rest).length) return 'unreadable';
  if (!isFormationId(formation) || !isObject(slots) || !Array.isArray(unplaced)) {
    return 'unreadable';
  }

  const known = new Set(FORMATIONS[formation].map((slot) => slot.key));
  const lists = Object.entries(slots);
  if (!lists.every(([key, list]) => known.has(key) && Array.isArray(list))) return 'unreadable';

  const board = { formation, slots, unplaced } as Board;
  const ids: unknown[] = everyone(board);
  if (!ids.every(isPlayerId) || new Set(ids).size !== ids.length || ids.length > MOST_PLAYERS) {
    return 'unreadable';
  }
  return board;
}

/** Where a player is, or undefined when not on the board. */
function find(board: Board, playerId: number): Removed | undefined {
  for (const [slot, list] of [...Object.entries(board.slots), [null, board.unplaced] as const]) {
    const index = list.indexOf(playerId);
    if (index >= 0) return { playerId, slot, index };
  }
  return undefined;
}

/** A copy of the board with one slot's list (null: Unplaced) replaced. */
function withList(board: Board, slot: string | null, list: readonly number[]): Board {
  if (slot === null) return { ...board, unplaced: list };
  const slots = { ...board.slots, [slot]: list };
  if (!list.length) delete slots[slot];
  return { ...board, slots };
}

function listOf(board: Board, slot: string | null): readonly number[] {
  return slot === null ? board.unplaced : (board.slots[slot] ?? []);
}

function hasSlot(formation: FormationId, key: string | null): boolean {
  return key === null || FORMATIONS[formation].some((slot) => slot.key === key);
}

function without(board: Board, { playerId, slot }: Removed): Board {
  return withList(
    board,
    slot,
    listOf(board, slot).filter((id) => id !== playerId),
  );
}

@Injectable({ providedIn: 'root' })
export class ShadowXiStore {
  private readonly storage = inject(SHADOW_XI_STORAGE);

  private readonly current = signal<Board>(emptyBoard());
  private readonly trouble = signal<StorageProblem | null>(null);

  readonly board = this.current.asReadonly();
  readonly problem = this.trouble.asReadonly();
  readonly locked = computed(() => ['unreadable', 'newer'].includes(this.trouble() ?? ''));
  /** Everyone on the board: the slots and Unplaced. */
  readonly playerIds = computed(() => everyone(this.current()));

  /** The saved text we last read or wrote. null: nothing saved. */
  private seen: string | null = null;
  /** False while the browser refuses to let us read. Then we do not write. */
  private canRead = true;

  constructor() {
    this.refresh();

    // Another tab saved something.
    const changed = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) this.refresh();
    };
    window.addEventListener('storage', changed);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', changed));
  }

  has(playerId: number): boolean {
    return this.playerIds().includes(playerId);
  }

  /** To the end of a slot's list, or to Unplaced. */
  add(playerId: number, slot: string | null = null): AddResult {
    let result: AddResult = 'locked';
    this.change((board) => {
      if (!isPlayerId(playerId) || !hasSlot(board.formation, slot)) result = 'invalid';
      else if (find(board, playerId)) result = 'already';
      else if (everyone(board).length >= MOST_PLAYERS) result = 'full';
      else {
        result = 'added';
        return withList(board, slot, [...listOf(board, slot), playerId]);
      }
      return null;
    });
    return result;
  }

  /** To the end of another slot's list, or to Unplaced. */
  move(playerId: number, slot: string | null): boolean {
    return this.change((board) => {
      const from = find(board, playerId);
      if (!from || from.slot === slot || !hasSlot(board.formation, slot)) return null;
      const rest = without(board, from);
      return withList(rest, slot, [...listOf(rest, slot), playerId]);
    });
  }

  moveUp(playerId: number): boolean {
    return this.reorder(playerId, (index) => index - 1);
  }

  moveDown(playerId: number): boolean {
    return this.reorder(playerId, (index) => index + 1);
  }

  makeFirstChoice(playerId: number): boolean {
    return this.reorder(playerId, () => 0);
  }

  remove(playerId: number): Removed | undefined {
    let removed: Removed | undefined;
    this.change((board) => {
      removed = find(board, playerId);
      return removed ? without(board, removed) : null;
    });
    return removed;
  }

  /** Put a removed player back, in Unplaced if the slot has gone since. */
  undo({ playerId, slot, index }: Removed): boolean {
    return this.change((board) => {
      if (find(board, playerId) || everyone(board).length >= MOST_PLAYERS) return null;
      const target = hasSlot(board.formation, slot) ? slot : null;
      const list = [...listOf(board, target)];
      list.splice(index, 0, playerId);
      return withList(board, target, list);
    });
  }

  /** How many players setFormation() would move to Unplaced. Changes nothing. */
  unplacedBy(formation: FormationId): number {
    return Object.entries(this.current().slots)
      .filter(([key]) => !hasSlot(formation, key))
      .reduce((count, [, list]) => count + list.length, 0);
  }

  /**
   * Players keep a slot the new formation also has. The others go to the end of
   * Unplaced: nobody is removed. Returns how many were moved there.
   */
  setFormation(formation: FormationId): number {
    let moved = 0;
    this.change((board) => {
      if (formation === board.formation) return null;
      const slots: Record<string, readonly number[]> = {};
      const unplaced = [...board.unplaced];
      moved = 0;
      // In the old formation's order, so the result is always the same.
      for (const { key } of FORMATIONS[board.formation]) {
        const list = board.slots[key];
        if (!list) continue;
        if (hasSlot(formation, key)) slots[key] = list;
        else {
          unplaced.push(...list);
          moved += list.length;
        }
      }
      return { formation, slots, unplaced };
    });
    return moved;
  }

  /**
   * The only way saved data we cannot use is ever replaced, and it is lost.
   * Call it only after the person has confirmed.
   */
  startNewBoard(): boolean {
    this.refresh();
    if (!this.locked() || !this.canRead) return false;
    const board = emptyBoard();
    if (!this.write(board)) return false; // still locked, the old data still there
    this.current.set(board);
    this.trouble.set(null);
    return true;
  }

  private reorder(playerId: number, to: (index: number) => number): boolean {
    return this.change((board) => {
      const from = find(board, playerId);
      if (!from) return null;
      const list = [...listOf(board, from.slot)];
      const target = to(from.index);
      if (target === from.index || target < 0 || target >= list.length) return null;
      list.splice(from.index, 1);
      list.splice(target, 0, playerId);
      return withList(board, from.slot, list);
    });
  }

  /** Every edit goes through here. An edit returning null changes nothing. */
  private change(edit: (board: Board) => Board | null): boolean {
    this.refresh(); // never edit on top of something older than what is saved
    if (this.locked()) return false;
    const next = edit(this.current());
    if (!next) return false;
    this.current.set(next);
    this.trouble.set(this.canRead && this.write(next) ? null : 'not-saving');
    return true;
  }

  /** Take over what is saved, if it is not what we last saw. */
  private refresh(): void {
    let text: string | null;
    try {
      text = this.storage().getItem(STORAGE_KEY);
    } catch {
      this.canRead = false;
      // A locked board stays locked: we have not seen its data go away.
      if (!this.locked()) this.trouble.set('not-saving');
      return;
    }
    this.canRead = true;
    // Unchanged: keep the board in memory, which may hold unsaved changes.
    if (text === this.seen) return;
    this.seen = text;

    const found = text === null ? emptyBoard() : parse(text);
    const usable = typeof found !== 'string';
    this.current.set(usable ? found : emptyBoard());
    this.trouble.set(usable ? null : found);
  }

  /** False when the browser refuses, for example because storage is full. */
  private write({ formation, slots, unplaced }: Board): boolean {
    const text = JSON.stringify({ version: VERSION, formation, slots, unplaced });
    try {
      this.storage().setItem(STORAGE_KEY, text);
    } catch {
      return false;
    }
    this.seen = text;
    return true;
  }
}
