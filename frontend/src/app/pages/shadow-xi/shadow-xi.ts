import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  ElementRef,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NO_RECENT_MATCH_TAG, listing } from '../../pro/format';
import {
  FORMATIONS,
  FORMATION_IDS,
  Slot,
  isFormationId,
  listedPositionNote,
} from '../../pro/formations';
import { PlayerBatch, PlayerSummary } from '../../pro/pro-api';
import { ShadowXiStore } from '../../pro/shadow-xi-store';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';
import { Pitch, Shirt } from './pitch';
import { Entry, XiEntry } from './xi-entry';

const SCOUT_LINKS: Record<Slot['group'], string> = {
  Goalkeeper: 'Scout goalkeepers',
  Defender: 'Scout defenders',
  Midfield: 'Scout midfielders',
  Attack: 'Scout attackers',
};

/**
 * The name without its first word, to fit under a shirt: "Test van Madeup" ->
 * "van Madeup". The full name is in the panel and in the button's label.
 */
function shortName(name: string): string {
  const space = name.indexOf(' ');
  return space < 0 ? name : name.slice(space + 1);
}

/** Shadow XI: the board saved in this browser. */
@Component({
  selector: 'mx-shadow-xi',
  imports: [EmptyState, ErrorState, LoadingState, Pitch, RouterLink, XiEntry],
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
  protected readonly count = computed(() => this.store.playerIds().length);

  // Sorted, so that moving a player does not ask the API again.
  private readonly ids = computed(() => [...this.store.playerIds()].sort((a, b) => a - b), {
    equal: (a, b) => a.join() === b.join(),
  });

  // undefined means: send nothing.
  protected readonly players = httpResource<PlayerBatch>(() => {
    const ids = this.ids();
    return ids.length ? { url: '/api/players/batch', params: { ids }, timeout: 10_000 } : undefined;
  });

  private readonly found = computed(() => {
    if (!this.players.hasValue()) return undefined;
    return new Map(this.players.value().items.map((player) => [player.player_id, player]));
  });

  protected readonly errorMessage = computed(() => {
    const error = this.players.error();
    return error instanceof HttpErrorResponse && error.status === 503
      ? 'The player database is not available.'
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
      return {
        id,
        entry,
        order: index === 0 ? 'First choice' : `Backup ${index}`,
        note: typeof entry === 'string' ? '' : listedPositionNote(slot, entry),
      };
    });
  });

  protected readonly unplaced = computed(() =>
    this.board().unplaced.map((id) => ({ id, entry: this.entry(id) })),
  );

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

  protected setFormation(value: string): void {
    if (!isFormationId(value)) return;
    const moved = this.store.setFormation(value);
    this.notice.set(
      moved ? `${moved} ${moved === 1 ? 'player' : 'players'} moved to Unplaced.` : '',
    );
  }

  protected choose(key: string): void {
    this.chosenKey.set(key);
    // On a phone the panel is below the pitch. "nearest" does nothing if it shows.
    this.panel()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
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

  private entry(id: number): Entry {
    if (this.players.error()) return 'not-loaded';
    const found = this.found();
    if (!found) return 'loading';
    return found.get(id) ?? 'unavailable';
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
      name: shortName(entry.name),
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
