import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { LastSearch } from '../../pro/last-search';
import { CLUB_MATCHES_CUTOFF, FEET, POSITIONS, PlayerList, label } from '../../pro/pro-api';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';

const PAGE_SIZE = 10;
const LAST_PAGE = 10_000; // the API refuses higher page numbers
const TYPING_PAUSE_MS = 300;

/** The name to search for, or '' when the API would refuse it as too short or long. */
function searchTerm(typed: unknown): string {
  if (typeof typed !== 'string') return '';
  // Array.from counts characters the way the API does.
  const characters = Array.from(typed.replaceAll('\0', '').trim()).slice(0, 100);
  return characters.length < 2 ? '' : characters.join('').trim();
}

function oneOf(allowed: string[], value: unknown): string {
  return typeof value === 'string' && allowed.includes(value) ? value : '';
}

/** Scout: search and filter the Pro database. The URL holds the whole search. */
@Component({
  selector: 'mx-scout',
  imports: [EmptyState, ErrorState, LoadingState, RouterLink],
  styleUrl: './scout.scss',
  templateUrl: './scout.html',
})
export class Scout {
  // Filled from the URL, e.g. ?position=Attack&page=2. Anyone can edit a URL,
  // so nothing here is trusted until it has been checked below.
  readonly name = input<unknown>();
  readonly position = input<unknown>();
  readonly foot = input<unknown>();
  readonly inactive = input<unknown>();
  readonly page = input<unknown>();

  protected readonly positions = POSITIONS;
  protected readonly feet = FEET;
  protected readonly cutoff = CLUB_MATCHES_CUTOFF;
  protected readonly label = label;

  protected readonly term = computed(() => searchTerm(this.name()));
  protected readonly chosenPosition = computed(() => oneOf(POSITIONS, this.position()));
  protected readonly chosenFoot = computed(() => oneOf(FEET, this.foot()));
  protected readonly showInactive = computed(() => this.inactive() === 'true');
  protected readonly pageNumber = computed(() => {
    const page = Number(this.page());
    return Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : 1;
  });
  protected readonly filtered = computed(
    () => !!(this.term() || this.chosenPosition() || this.chosenFoot() || this.showInactive()),
  );

  // What is in the search box. It follows the URL (Back button, "Clear filters")
  // but keeps what you typed while that still means the same search.
  protected readonly typed = linkedSignal<string, string>({
    source: this.term,
    computation: (term, previous) =>
      previous && searchTerm(previous.value) === term ? previous.value : term,
  });

  // Runs again by itself whenever one of the signals it reads changes.
  protected readonly players = httpResource<PlayerList>(() => {
    const params: Record<string, string | number | boolean> = {
      active_only: !this.showInactive(),
      page: this.pageNumber(),
      page_size: PAGE_SIZE,
    };
    if (this.term()) params['name'] = this.term();
    if (this.chosenPosition()) params['position'] = this.chosenPosition();
    if (this.chosenFoot()) params['foot'] = this.chosenFoot();
    return { url: '/api/players', params, timeout: 10_000 };
  });

  protected readonly result = computed(() =>
    this.players.hasValue() ? this.players.value() : undefined,
  );
  protected readonly pages = computed(() =>
    Math.min(LAST_PAGE, Math.ceil((this.result()?.total ?? 0) / PAGE_SIZE)),
  );
  protected readonly summary = computed(() => {
    const total = this.result()?.total;
    if (total === undefined) return '';
    return `${total.toLocaleString('en-GB')} ${total === 1 ? 'player' : 'players'}, sorted by name`;
  });
  protected readonly errorMessage = computed(() => {
    const error = this.players.error();
    return error instanceof HttpErrorResponse && error.status === 503
      ? 'The player database is not available.'
      : 'Could not load players.';
  });

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly status = viewChild.required<ElementRef<HTMLElement>>('status');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Remember the checked search, never the raw address, for "Back to Scout".
    const lastSearch = inject(LastSearch);
    effect(() => {
      const params: Params = {};
      if (this.term()) params['name'] = this.term();
      if (this.chosenPosition()) params['position'] = this.chosenPosition();
      if (this.chosenFoot()) params['foot'] = this.chosenFoot();
      if (this.showInactive()) params['inactive'] = 'true';
      if (this.pageNumber() > 1) params['page'] = this.pageNumber();
      lastSearch.params.set(params);
    });

    // Leaving the page must not let a pending search pull you back.
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected type(value: string): void {
    this.typed.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.searchNow(), TYPING_PAUSE_MS);
  }

  protected searchNow(): void {
    clearTimeout(this.timer);
    // The same search again must not send you back to page 1.
    if (searchTerm(this.typed()) !== this.term()) {
      // replaceUrl: Back should not step through every pause in your typing.
      this.show({}, true);
    }
  }

  protected setFilter(key: 'position' | 'foot', value: string): void {
    this.show({ [key]: value || null });
  }

  protected setInactive(show: boolean): void {
    this.show({ inactive: show ? 'true' : null });
  }

  protected goTo(page: number): void {
    // The pager is replaced while loading, so keep keyboard focus nearby.
    this.status().nativeElement.focus({ preventScroll: true });
    this.show({ page: page > 1 ? page : null });
  }

  protected clear(): void {
    this.typed.set('');
    this.status().nativeElement.focus({ preventScroll: true });
    this.show({ name: null, position: null, foot: null, inactive: null });
  }

  protected retry(): void {
    this.status().nativeElement.focus({ preventScroll: true });
    this.players.reload();
  }

  /** Write the search to the URL. Any change starts again at page 1. */
  private show(changes: Params, replaceUrl = false): void {
    clearTimeout(this.timer);
    const queryParams: Params = {
      name: searchTerm(this.typed()) || null, // null leaves it out of the URL
      position: this.chosenPosition() || null,
      foot: this.chosenFoot() || null,
      inactive: this.showInactive() ? 'true' : null,
      page: null,
      ...changes,
    };
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl });
  }
}
