import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  ElementRef,
  Signal,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChildren,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CLUB_MATCHES_SCOPE,
  NO_RECENT_MATCH_TAG,
  clubOf,
  listing,
  longestPart,
} from '../../pro/format';
import { LastSearch } from '../../pro/last-search';
import { PlayerProfile, label } from '../../pro/pro-api';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';
import { Comparison } from './comparison';
import { PlayerPicker } from './player-picker';

const LARGEST_ID = 2_147_483_647; // the API refuses larger numbers

/** What the address says: nobody (undefined), something unusable (null) or an ID. */
function playerId(value: unknown): number | null | undefined {
  if (value === undefined || value === '') return undefined;
  // A repeated ?a=1&a=2 arrives as an array.
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) return null;
  const id = Number(value);
  return id >= 1 && id <= LARGEST_ID ? id : null;
}

/** One side of the Face-off: loads its player and says what to show. */
function createSlot(
  number: 1 | 2,
  id: Signal<number | null | undefined>,
  duplicate: Signal<boolean>,
) {
  // Returning undefined means: send nothing.
  const profile = httpResource<PlayerProfile>(() => {
    const wanted = id();
    return !wanted || duplicate() ? undefined : { url: `/api/players/${wanted}`, timeout: 10_000 };
  });

  const player = computed(() => (profile.hasValue() ? profile.value() : undefined));
  const errorStatus = computed(() => {
    const error = profile.error();
    return error instanceof HttpErrorResponse ? error.status : undefined;
  });

  const state = computed(() => {
    if (id() === undefined) return 'empty';
    if (duplicate()) return 'duplicate';
    if (id() === null || errorStatus() === 404) return 'not-found';
    if (profile.error()) return 'error';
    return player() ? 'player' : 'loading';
  });

  /** Nobody usable on this side, so it offers a search. */
  const searchable = computed(() => ['empty', 'duplicate', 'not-found'].includes(state()));

  const errorMessage = computed(() =>
    errorStatus() === 503
      ? 'Player data is unavailable right now.'
      : `Could not load player ${number}.`,
  );

  const reload = () => profile.reload();
  return { number, id, state, searchable, player, errorMessage, reload };
}

/** Face-off: two Pro database players, chosen by "?a=" and "?b=". */
@Component({
  selector: 'mx-face-off',
  imports: [Comparison, ErrorState, LoadingState, PlayerPicker, RouterLink],
  styleUrl: './face-off.scss',
  templateUrl: './face-off.html',
})
export class FaceOff {
  // From the address. Anyone can type anything there.
  readonly a = input<unknown>();
  readonly b = input<unknown>();

  protected readonly scope = CLUB_MATCHES_SCOPE;
  protected readonly label = label;
  protected readonly longestPart = longestPart;
  protected readonly listing = listing;
  protected readonly clubOf = clubOf;
  protected readonly gapTag = NO_RECENT_MATCH_TAG;
  protected readonly lastSearch = inject(LastSearch).params;

  private readonly first = computed(() => playerId(this.a()));
  private readonly second = computed(() => playerId(this.b()));
  // Compared as numbers, so "7" and "007" are the same player.
  private readonly same = computed(() => !!this.first() && this.first() === this.second());

  protected readonly slots = [
    createSlot(
      1,
      this.first,
      computed(() => false),
    ),
    createSlot(2, this.second, this.same),
  ];

  /** For each side, the other side's player_id, which cannot be chosen again. */
  protected readonly taken = [this.second, this.first].map((other) =>
    computed(() => {
      const id = other();
      return id ? [id] : [];
    }),
  );

  /** The two surnames, or full names when they share one. Undefined until both load. */
  protected readonly versus = computed(() => {
    const [one, two] = this.slots.map((slot) => slot.player());
    if (!one || !two) return undefined;
    const short = [one.last_name ?? one.name, two.last_name ?? two.name];
    const [first, second] = short[0] === short[1] ? [one.name, two.name] : short;
    return { first, second, names: [one.name, two.name], players: [one, two] };
  });

  /** The side whose search should take focus when it appears. */
  protected readonly searchWanted = signal<number | null>(null);

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly headings = viewChildren<ElementRef<HTMLElement>>('heading');

  constructor() {
    const title = inject(Title);
    effect(() => {
      const versus = this.versus();
      title.setTitle(
        versus ? `Face-off: ${versus.first} v ${versus.second} · MetrikXI` : 'Face-off · MetrikXI',
      );
    });
  }

  protected shirtName(player: PlayerProfile): string {
    return player.last_name ?? player.name;
  }

  protected pick(index: number, id: number): void {
    // The result button is about to disappear: go to this side's heading.
    this.headings()[index].nativeElement.focus();
    this.choose(index, id);
  }

  protected change(index: number): void {
    this.searchWanted.set(index);
    this.choose(index, null);
  }

  protected retry(index: number): void {
    // The button disappears while loading, so keep keyboard focus nearby.
    this.headings()[index].nativeElement.focus({ preventScroll: true });
    this.slots[index].reload();
  }

  /** Write one side to the address. null empties it. */
  private choose(index: number, id: number | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [index === 0 ? 'a' : 'b']: id },
      queryParamsHandling: 'merge', // keep the other side
      scroll: 'manual', // stay here instead of jumping to the top
    });
  }
}
