import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NO_RECENT_MATCH_TAG, listing } from '../../pro/format';
import {
  FORMATIONS,
  FORMATION_IDS,
  FormationId,
  Slot,
  isFormationId,
  listedPositionNote,
} from '../../pro/formations';
import { BatchPlayer, PlayerBatch, PlayerSummary } from '../../pro/pro-api';
import { MOST_PLAYERS, Removed, ShadowXiStore } from '../../pro/shadow-xi-store';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';
import { PlayerPicker } from '../face-off/player-picker';
import { Pitch, Shirt } from './pitch';
import { Place, UNPLACED, XiActions } from './xi-actions';
import { Entry, XiEntry } from './xi-entry';

const SCOUT_LINKS: Record<Slot['group'], string> = {
  Goalkeeper: 'Scout goalkeepers',
  Defender: 'Scout defenders',
  Midfield: 'Scout midfielders',
  Attack: 'Scout attackers',
};

function players(count: number): string {
  return `${count} ${count === 1 ? 'player' : 'players'}`;
}

function orderIn(index: number): string {
  return index === 0 ? 'First choice' : `Backup ${index}`;
}

/** What to call a player in a button's label, known by name or not. */
function who(entry: Entry, place: string): string {
  if (typeof entry !== 'string') return entry.name;
  return `${entry === 'unavailable' ? 'unavailable player' : 'player'}, ${place}`;
}

/** Shadow XI: the board saved in this browser. */
@Component({
  selector: 'mx-shadow-xi',
  imports: [
    EmptyState,
    ErrorState,
    LoadingState,
    Pitch,
    PlayerPicker,
    RouterLink,
    XiActions,
    XiEntry,
  ],
  styleUrl: './shadow-xi.scss',
  templateUrl: './shadow-xi.html',
})
export class ShadowXi {
  private readonly store = inject(ShadowXiStore);

  protected readonly formations = FORMATION_IDS;
  protected readonly scoutLinks = SCOUT_LINKS;
  protected readonly board = this.store.board;
  protected readonly problem = this.store.problem;
  protected readonly locked = this.store.locked;
  protected readonly playerIds = this.store.playerIds;
  protected readonly count = computed(() => this.playerIds().length);
  protected readonly most = MOST_PLAYERS;
  protected readonly full = computed(() => this.count() >= MOST_PLAYERS);

  // Sorted, so that moving a player does not ask the API again.
  private readonly ids = computed(() => [...this.store.playerIds()].sort((a, b) => a - b), {
    equal: (a, b) => a.join() === b.join(),
  });

  // undefined means: send nothing.
  protected readonly players = httpResource<PlayerBatch>(() => {
    const ids = this.ids();
    return ids.length ? { url: '/api/players/batch', params: { ids }, timeout: 10_000 } : undefined;
  });

  private readonly answer = computed(() =>
    this.players.hasValue() ? this.players.value() : undefined,
  );

  /**
   * Every answer so far; null: not returned. Kept while the API is asked again
   * after an add or remove, so that the board does not blank out each time.
   */
  private readonly known = linkedSignal<
    PlayerBatch | undefined,
    ReadonlyMap<number, BatchPlayer | null>
  >({
    source: this.answer,
    computation: (answer, previous) => {
      const known = new Map(previous?.value);
      if (answer) {
        const items = new Map(answer.items.map((player) => [player.player_id, player]));
        for (const id of untracked(this.ids)) known.set(id, items.get(id) ?? null);
      }
      return known;
    },
  });

  /** True while somebody on the board has not been answered for yet. */
  protected readonly waiting = computed(() => this.ids().some((id) => !this.known().has(id)));

  protected readonly errorMessage = computed(() => {
    const error = this.players.error();
    return error instanceof HttpErrorResponse && error.status === 503
      ? 'Player data is unavailable right now.'
      : 'Could not load your players.';
  });

  private readonly slots = computed(() => FORMATIONS[this.board().formation]);

  protected readonly shirts = computed(() => this.slots().map((slot) => this.shirt(slot)));

  protected readonly anyFlagged = computed(() => this.shirts().some((shirt) => shirt.flagged));

  private readonly chosenKey = signal<string | null>(null);
  /** undefined when nothing is chosen, or the formation no longer has the slot. */
  protected readonly slot = computed(() =>
    this.slots().find((slot) => slot.key === this.chosenKey()),
  );

  protected readonly targets = computed(() => {
    const slot = this.slot();
    if (!slot) return [];
    return (this.board().slots[slot.key] ?? []).map((id, index) => {
      const entry = this.entry(id);
      const order = orderIn(index);
      return {
        id,
        entry,
        order,
        who: who(entry, order.toLowerCase()),
        note: typeof entry === 'string' ? '' : listedPositionNote(slot, entry),
      };
    });
  });

  protected readonly unplaced = computed(() =>
    this.board().unplaced.map((id, index) => {
      const entry = this.entry(id);
      return { id, entry, who: who(entry, `unplaced ${index + 1}`) };
    }),
  );

  /** Where a player in the open slot can go. */
  protected readonly slotPlaces = computed<Place[]>(() => [
    ...this.unplacedPlaces().filter((place) => place.value !== this.slot()?.key),
    { value: UNPLACED, name: 'Unplaced' },
  ]);

  /** Where an unplaced player can go. */
  protected readonly unplacedPlaces = computed<Place[]>(() =>
    this.slots().map(({ key, name }) => ({ value: key, name })),
  );

  /** What the last action on a player did, for screen readers. */
  protected readonly said = signal('');
  /** The last removal, while it can still be undone. */
  protected readonly removed = signal<(Removed & { who: string; from: string }) | null>(null);

  private readonly formation = computed(() => this.board().formation);
  /** What the list says. Back to the board's formation when that changes. */
  protected readonly chosenFormation = linkedSignal<FormationId>(() => this.formation());
  /** True when there is something for Apply to do. */
  protected readonly pending = computed(() => this.chosenFormation() !== this.formation());
  /** What Apply would do, said before it is pressed. */
  protected readonly preview = computed(() => {
    if (!this.pending()) return '';
    const moving = this.store.unplacedBy(this.chosenFormation());
    return moving
      ? `Apply would move ${players(moving)} to Unplaced.`
      : 'Apply would move no players to Unplaced.';
  });
  /** What the last formation change did. */
  protected readonly notice = signal('');

  // Both reset when the state of the saved data changes.
  /** True while we ask whether to delete the saved board. */
  protected readonly confirming = linkedSignal(() => {
    this.problem();
    return false;
  });
  protected readonly startFailed = linkedSignal(() => {
    this.problem();
    return false;
  });

  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly injector = inject(Injector);

  /** Only remembers the choice. Nothing on the board changes. */
  protected pickFormation(value: string): void {
    if (!isFormationId(value)) return;
    this.chosenFormation.set(value);
    this.notice.set(''); // it was about an earlier change
  }

  protected applyFormation(event: Event): void {
    event.preventDefault();
    if (!this.pending()) return;
    const formation = this.chosenFormation();
    const moved = this.store.setFormation(formation);
    // Refused: the saved board has become unusable, and the page says so.
    if (this.locked()) return;
    this.notice.set(
      moved ? `${players(moved)} moved to Unplaced.` : `Formation changed to ${formation}.`,
    );
  }

  protected choose(key: string): void {
    this.chosenKey.set(key);
    // On a phone the panel is below the pitch. "nearest" does nothing if it shows.
    this.panel()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
  }

  /** A search result was chosen for the open slot. */
  protected add(playerId: number, slot: Slot): void {
    const result = this.store.add(playerId, slot.key);
    if (result === 'added') {
      this.say(`Added to ${slot.name}. ${this.count()} on your board.`);
      // A full board takes the search away, and with it the focused button.
      if (this.full()) this.focus('#slot-title');
    } else if (result === 'full') {
      this.say('Your board is full.');
    }
  }

  protected moveTo(playerId: number, who: string, value: string): void {
    const from = this.store.board().unplaced.includes(playerId) ? '#unplaced-title' : '#slot-title';
    const slot = value === UNPLACED ? null : value;
    if (!this.store.move(playerId, slot)) return;
    this.say(`Moved ${who} to ${this.placeName(slot)}.`);
    // The player has left this list. Stay with the list.
    this.focus(from);
  }

  protected reorder(playerId: number, who: string, action: 'up' | 'down' | 'first'): void {
    const done = {
      up: () => this.store.moveUp(playerId),
      down: () => this.store.moveDown(playerId),
      first: () => this.store.makeFirstChoice(playerId),
    }[action]();
    if (!done) return;
    const target = this.targets().find((player) => player.id === playerId);
    this.say(`${who} is now ${target?.order.toLowerCase()}.`);
    // Moving the row can drop focus, so put it back on the same button.
    this.focus(`[data-player="${playerId}"] [data-action="${action}"]`);
  }

  protected remove(playerId: number, who: string): void {
    const removed = this.store.remove(playerId);
    if (!removed) return;
    const from = this.placeName(removed.slot);
    this.removed.set({ ...removed, who, from });
    this.say(`Removed ${who} from ${from}.`);
    this.focus('[data-undo]');
  }

  protected undo(): void {
    const removed = this.removed();
    if (!removed) return;
    const { playerId, who } = removed;
    if (this.store.undo(removed)) {
      const board = this.store.board();
      const slot = Object.keys(board.slots).find((key) => board.slots[key].includes(playerId));
      this.say(`${who} is back in ${this.placeName(slot ?? null)}.`);
    } else if (!this.store.has(playerId)) {
      this.say(`Your board is full, so ${who} could not be put back.`);
      return; // keep the offer: make room and try again
    }
    this.removed.set(null);
    // Their Remove button, or the list's heading when they are not on screen.
    this.focus(
      `[data-player="${playerId}"] [data-action="remove"]`,
      removed.slot === null ? '#unplaced-title' : '#slot-title',
    );
  }

  protected retry(): void {
    // The button disappears while loading, so keep keyboard focus nearby.
    this.focusPage();
    this.players.reload();
  }

  protected ask(): void {
    this.startFailed.set(false);
    this.confirming.set(true);
    this.focusPage();
  }

  protected keep(): void {
    this.confirming.set(false);
    this.focusPage();
  }

  /** Only reachable from the confirmation. */
  protected startNewBoard(): void {
    this.focusPage();
    // false and still locked: the new board could not be written.
    const failed = !this.store.startNewBoard() && this.locked();
    this.confirming.set(false);
    this.startFailed.set(failed);
  }

  private focusPage(): void {
    this.page().nativeElement.focus({ preventScroll: true });
  }

  /** Announce it. A message can start with "unavailable player". */
  private say(message: string): void {
    this.said.set(message[0].toUpperCase() + message.slice(1));
  }

  private placeName(key: string | null): string {
    return this.slots().find((slot) => slot.key === key)?.name ?? 'Unplaced';
  }

  /** Focus the first of these that is on screen, once the change is drawn. */
  private focus(...selectors: string[]): void {
    afterNextRender(
      () => {
        const root = this.page().nativeElement;
        const found = selectors.map((s) => root.querySelector<HTMLElement>(s)).find(Boolean);
        (found ?? root).focus();
      },
      { injector: this.injector },
    );
  }

  private entry(id: number): Entry {
    const known = this.known().get(id);
    if (known !== undefined) return known ?? 'unavailable';
    return this.players.error() ? 'not-loaded' : 'loading';
  }

  private shirt(slot: Slot): Shirt {
    const ids = this.board().slots[slot.key] ?? [];
    const backups = Math.max(0, ids.length - 1);
    const shirt = { slot, backups, flagged: false, filled: ids.length > 0 };
    if (!ids.length) return { ...shirt, name: 'Empty', label: `${slot.name}: empty` };

    const entry = this.entry(ids[0]);
    const more = backups ? `, ${backups} ${backups === 1 ? 'backup' : 'backups'}` : '';
    if (typeof entry === 'string') {
      // The short words must fit under a shirt on a 320px phone.
      const [name, words] = {
        loading: ['Loading…', 'loading'],
        'not-loaded': ['No data', 'player not loaded'],
        unavailable: ['N/A', 'player no longer available'],
      }[entry];
      return { ...shirt, name, label: `${slot.name}: ${words}, first choice${more}` };
    }

    const warnings = this.warnings(entry);
    return {
      ...shirt,
      name: entry.last_name ?? entry.name,
      flagged: warnings.length > 0,
      label: [`${slot.name}: ${entry.name}, first choice${more}`, ...warnings].join('. '),
    };
  }

  private warnings(player: PlayerSummary): string[] {
    const warnings = [];
    if (!player.has_recent_match) warnings.push(NO_RECENT_MATCH_TAG);
    if (!player.active) warnings.push(listing(player));
    return warnings;
  }
}
