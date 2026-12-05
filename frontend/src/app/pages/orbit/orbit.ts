import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NO_RECENT_MATCH_TAG, clubOf, listing } from '../../pro/format';
import { LastSearch } from '../../pro/last-search';
import {
  CLUB_MATCHES_CUTOFF,
  ComparedPlayer,
  LISTED_SEASON,
  SimilarPlayers,
  label,
} from '../../pro/pro-api';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';
import { HeadToHead } from './head-to-head';
import { OrbitStage } from './orbit-stage';

const LARGEST_ID = 2_147_483_647; // the API refuses larger numbers

/** Orbit: the players whose numbers are closest to one player's. */
@Component({
  selector: 'mx-orbit',
  imports: [EmptyState, ErrorState, HeadToHead, LoadingState, OrbitStage, RouterLink],
  styleUrl: './orbit.scss',
  templateUrl: './orbit.html',
})
export class Orbit {
  // From the address: ":id" and "?active=true". Anyone can type anything there.
  readonly id = input.required<string>();
  readonly active = input<unknown>();

  protected readonly cutoff = CLUB_MATCHES_CUTOFF;
  protected readonly label = label;
  protected readonly clubOf = clubOf;
  protected readonly listing = listing;
  protected readonly gapTag = NO_RECENT_MATCH_TAG;
  protected readonly season = LISTED_SEASON;
  protected readonly lastSearch = inject(LastSearch).params;

  protected readonly ringsPaused = signal(false);
  protected readonly activeOnly = computed(() => this.active() === 'true');
  private readonly validId = computed(() => {
    const id = this.id();
    return /^[0-9]+$/.test(id) && Number(id) >= 1 && Number(id) <= LARGEST_ID ? Number(id) : null;
  });

  // Asks again when the ID or the toggle changes. undefined means: send nothing.
  protected readonly similar = httpResource<SimilarPlayers>(() => {
    const id = this.validId();
    return id === null
      ? undefined
      : {
          url: `/api/players/${id}/similar`,
          params: { active_only: this.activeOnly() },
          timeout: 10_000,
        };
  });

  protected readonly result = computed(() =>
    this.similar.hasValue() ? this.similar.value() : undefined,
  );

  // The chosen player stays on screen while the toggle reloads the list,
  // but is forgotten as soon as the address names someone else.
  protected readonly chosen = linkedSignal<
    { id: string; player: ComparedPlayer | undefined },
    ComparedPlayer | undefined
  >({
    source: () => ({ id: this.id(), player: this.result()?.player }),
    computation: ({ id, player }, previous) =>
      player ?? (previous?.source.id === id ? previous.value : undefined),
  });

  // Rank 1 is selected whenever a new list arrives; clicking changes it.
  protected readonly selectedId = linkedSignal(() => this.result()?.items[0]?.player_id);
  protected readonly selected = computed(() =>
    this.result()?.items.find((player) => player.player_id === this.selectedId()),
  );

  private readonly error = computed(() => {
    const error = this.similar.error();
    return error instanceof HttpErrorResponse ? error : undefined;
  });
  /** The API's reason for not comparing this player (422), or ''. */
  protected readonly refusal = computed(() => {
    const error = this.error();
    const detail: unknown = error?.error?.detail;
    return error?.status === 422 && typeof detail === 'string' ? detail : '';
  });
  protected readonly notFound = computed(() => {
    const status = this.error()?.status;
    // A 422 without a sentence means the API could not read the address.
    return this.validId() === null || status === 404 || (status === 422 && !this.refusal());
  });
  protected readonly errorMessage = computed(() =>
    this.error()?.status === 503
      ? 'The player database is not available.'
      : 'Could not load similar players.',
  );

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    const title = inject(Title);
    effect(() => {
      const name = this.chosen()?.name;
      if (this.notFound()) title.setTitle('Player not found · MetrikXI');
      else title.setTitle(name ? `Orbit: ${name} · MetrikXI` : 'Orbit · MetrikXI');
    });
  }

  /** Three decimals: close players often look the same with two. */
  protected rate(value: number): string {
    return value.toFixed(3);
  }

  protected setActiveOnly(activeOnly: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { active: activeOnly ? 'true' : null }, // null leaves it out
    });
  }

  protected showInactive(): void {
    // The button disappears while loading, so keep keyboard focus nearby.
    this.page().nativeElement.focus({ preventScroll: true });
    this.setActiveOnly(false);
  }

  protected retry(): void {
    this.page().nativeElement.focus({ preventScroll: true });
    this.similar.reload();
  }
}
