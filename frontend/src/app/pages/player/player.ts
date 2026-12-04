import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, effect, inject, input, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { LastSearch } from '../../pro/last-search';
import {
  CLUB_MATCHES_CUTOFF,
  PlayerProfile,
  SIMILAR_MIN_APPEARANCES,
  SIMILAR_POSITIONS,
  label,
} from '../../pro/pro-api';
import { ErrorState } from '../../shared/error-state/error-state';
import { LoadingState } from '../../shared/loading-state/loading-state';

const LARGEST_ID = 2_147_483_647; // the API refuses larger numbers

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC', // "2024-08-17" must not become the 16th west of London
});

/** A missing number is "Unknown", never 0. */
function count(value: number | null): string {
  return value === null ? 'Unknown' : value.toLocaleString('en-GB');
}

function rate(value: number | null): string {
  return value === null ? 'Unknown' : value.toFixed(2);
}

function day(value: string | null): string {
  return value ? DATE.format(new Date(value)) : 'Unknown';
}

/** One Pro database player and their club-match numbers. */
@Component({
  selector: 'mx-player',
  imports: [ErrorState, LoadingState, RouterLink],
  styleUrl: './player.scss',
  templateUrl: './player.html',
})
export class Player {
  // The ":id" part of the address. Anyone can type anything there.
  readonly id = input.required<string>();

  protected readonly cutoff = CLUB_MATCHES_CUTOFF;
  protected readonly minimum = SIMILAR_MIN_APPEARANCES;
  protected readonly label = label;
  protected readonly lastSearch = inject(LastSearch).params;
  protected readonly count = count;
  protected readonly rate = rate;
  protected readonly day = day;

  private readonly validId = computed(() => {
    const id = this.id();
    return /^[0-9]+$/.test(id) && Number(id) >= 1 && Number(id) <= LARGEST_ID ? Number(id) : null;
  });

  // Returning undefined means: send nothing.
  protected readonly profile = httpResource<PlayerProfile>(() => {
    const id = this.validId();
    return id === null ? undefined : { url: `/api/players/${id}`, timeout: 10_000 };
  });

  protected readonly player = computed(() =>
    this.profile.hasValue() ? this.profile.value() : undefined,
  );

  private readonly errorStatus = computed(() => {
    const error = this.profile.error();
    return error instanceof HttpErrorResponse ? error.status : undefined;
  });
  protected readonly notFound = computed(
    () => this.validId() === null || this.errorStatus() === 404,
  );
  protected readonly errorMessage = computed(() =>
    this.errorStatus() === 503
      ? 'The player database is not available.'
      : 'Could not load this player.',
  );

  protected readonly goalkeeper = computed(() => this.player()?.position === 'Goalkeeper');

  /** The name in two parts, so the surname can have its own colour. */
  protected readonly headline = computed(() => {
    const { name, last_name } = this.player()!;
    return last_name && name.endsWith(` ${last_name}`)
      ? { first: name.slice(0, -last_name.length - 1), last: last_name }
      : { first: '', last: name };
  });

  protected readonly shirtName = computed(() => this.player()!.last_name ?? this.player()!.name);

  /** Why Orbit cannot compare this player, or '' when it can. */
  protected readonly noOrbit = computed(() => {
    const player = this.player();
    if (!player) return '';
    if (this.goalkeeper()) return 'Orbit does not cover goalkeepers.';
    if (!SIMILAR_POSITIONS.includes(player.position ?? '')) {
      return 'Orbit needs a known position.';
    }
    const appearances = player.statistics.appearances ?? 0;
    return appearances < SIMILAR_MIN_APPEARANCES
      ? `Orbit needs at least ${SIMILAR_MIN_APPEARANCES} club appearances.`
      : '';
  });

  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  constructor() {
    // Put the player's name in the browser tab.
    const title = inject(Title);
    effect(() => {
      const name = this.player()?.name;
      if (name) title.setTitle(`${name} · MetrikXI`);
      else if (this.notFound()) title.setTitle('Player not found · MetrikXI');
    });
  }

  protected retry(): void {
    // The button disappears while loading, so keep keyboard focus nearby.
    this.page().nativeElement.focus({ preventScroll: true });
    this.profile.reload();
  }
}
