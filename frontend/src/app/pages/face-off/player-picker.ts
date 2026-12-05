import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NO_RECENT_MATCH_TAG, clubOf, listing, searchTerm } from '../../pro/format';
import { LISTED_SEASON, PlayerList, PlayerSummary, label } from '../../pro/pro-api';
import { ErrorState } from '../../shared/error-state/error-state';

const RESULTS = 8;
const TYPING_PAUSE_MS = 300;

/** A name search that offers players. The page owns the choice. */
@Component({
  selector: 'mx-player-picker',
  imports: [ErrorState],
  styleUrl: './player-picker.scss',
  templateUrl: './player-picker.html',
})
export class PlayerPicker {
  /** Who is being searched for, for the labels: "player 1". */
  readonly who = input.required<string>();
  /** player_ids that cannot be chosen, and the words that say why. */
  readonly taken = input<readonly number[]>([]);
  readonly takenTag = input('Already chosen');
  /** True when this search appeared because "Change" was pressed. */
  readonly takeFocus = input(false);

  readonly pick = output<number>();
  readonly focused = output<void>();

  protected readonly label = label;
  protected readonly clubOf = clubOf;
  protected readonly listing = listing;
  protected readonly gapTag = NO_RECENT_MATCH_TAG;
  protected readonly season = LISTED_SEASON;
  protected readonly typed = signal(''); // what is in the box now
  private readonly term = signal(''); // what was last searched for
  protected readonly inactive = signal(false);

  /** True while the box says something we have not searched for yet. */
  private readonly pending = computed(() => searchTerm(this.typed()) !== this.term());

  // A new term or tick box cancels the request before it, so an old answer
  // that arrives late is never shown.
  private readonly found = httpResource<PlayerList>(() => {
    const name = this.term();
    return name
      ? {
          url: '/api/players',
          params: { name, active_only: !this.inactive(), page_size: RESULTS },
          timeout: 10_000,
        }
      : undefined;
  });

  /** Only ever the answer to what is in the box. */
  protected readonly result = computed(() =>
    !this.pending() && this.found.hasValue() ? this.found.value() : undefined,
  );
  protected readonly failed = computed(() => !this.pending() && !!this.found.error());
  protected readonly errorMessage = computed(() => {
    const error = this.found.error();
    return error instanceof HttpErrorResponse && error.status === 503
      ? 'The player database is not available.'
      : 'Could not search for players.';
  });

  protected readonly status = computed(() => {
    if (!searchTerm(this.typed())) {
      return this.typed().trim() ? 'Type at least 2 letters.' : '';
    }
    if (this.pending() || this.found.isLoading()) return 'Searching…';
    const result = this.result();
    if (!result) return '';
    const total = result.total.toLocaleString('en-GB');
    if (result.total === 0) return 'No players match.';
    if (result.total > result.items.length) {
      return `Showing ${result.items.length} of ${total}. Type more to narrow.`;
    }
    return `${total} ${result.total === 1 ? 'player' : 'players'} found.`;
  });

  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => {
      if (!this.takeFocus()) return;
      this.box().nativeElement.focus();
      this.focused.emit();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected type(value: string): void {
    this.typed.set(value);
    clearTimeout(this.timer);
    // Too short to search: drop the old search at once.
    if (!searchTerm(value)) this.term.set('');
    else this.timer = setTimeout(() => this.searchNow(), TYPING_PAUSE_MS);
  }

  protected searchNow(): void {
    clearTimeout(this.timer);
    this.term.set(searchTerm(this.typed()));
  }

  protected choose(player: PlayerSummary): void {
    if (!this.taken().includes(player.player_id)) this.pick.emit(player.player_id);
  }

  protected retry(): void {
    // The button disappears while loading, so keep keyboard focus nearby.
    this.box().nativeElement.focus();
    this.found.reload();
  }
}
