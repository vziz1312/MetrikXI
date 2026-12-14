import { Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from '../../pages/not-found/not-found';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { ScoutVerify } from '../scout-verify/scout-verify';
import { canDiscover, checkSession, unconfirmedScout, waitingScout } from '../session-check';
import { ShadowSaves } from '../shadow-xi/shadow-saves';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';
import { TwinFilters } from '../talent-types';
import { twinsModel } from './twins-model';
import { FilterChip, TwinsView } from './twins-view';

// How each chip is written in the address, so that Back keeps the choice.
const IN_ADDRESS: Record<FilterChip, [name: string, value: string]> = {
  same_region: ['region', 'same'],
  age_near: ['age', 'near'],
  has_clip: ['clip', 'yes'],
};

/** Talent twins at /open-talent/:id/twins, for scouts and admins. */
@Component({
  selector: 'mx-twins',
  imports: [ConfirmEmail, MatchdayCard, NotFound, ScoutVerify, TwinsView],
  styles: ':host { display: contents; }',
  template: `
    @if (unconfirmed()) {
      <mx-confirm-email (confirmed)="reload()" />
    } @else if (waiting()) {
      <mx-scout-verify (verified)="reload()" />
    } @else if (player.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (view(); as model) {
      <mx-twins-view
        [view]="model"
        [loading]="twins.isLoading()"
        [failed]="!!twins.error()"
        (toggle)="toggle($event)"
        (retry)="twins.reload()"
      />
    } @else if (problem() === 'not-found') {
      <!-- The same for every 404 (hidden, missing, unpublished), so it tells nothing. -->
      <mx-not-found />
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="reload()" />
      </div>
    }
  `,
})
export class TwinsPage {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly id = input.required<string>(); // from the address

  private readonly address = toSignal(this.route.queryParams, { requireSync: true });
  // Changed at once on a choice, so that a second one made before the address
  // has caught up does not undo the first.
  private readonly query = linkedSignal(() => this.address() as Record<string, unknown>);
  private readonly filters = computed<TwinFilters>(
    () => {
      const on = ([name, value]: [string, string]) => this.query()[name] === value;
      return {
        same_region: on(IN_ADDRESS.same_region),
        age_near: on(IN_ADDRESS.age_near),
        has_clip: on(IN_ADDRESS.has_clip),
      };
    },
    // The same chips are the same request.
    {
      equal: (a, b) =>
        a.same_region === b.same_region && a.age_near === b.age_near && a.has_clip === b.has_clip,
    },
  );

  protected readonly player = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.profile(params),
  });

  protected readonly twins = rxResource({
    params: () => ({ id: this.id(), filters: this.filters() }),
    stream: ({ params }) => this.api.twins(params.id, params.filters),
  });

  protected readonly problem = computed(() => {
    const error = this.player.error() ?? this.twins.error();
    return error ? talentProblem(error).kind : null;
  });

  // The API may show the player to this scout and still refuse the twins, so
  // the twins' own answer is asked.
  private readonly forbidden = computed(() => {
    const error = this.twins.error();
    return !!error && talentProblem(error).kind === 'forbidden';
  });
  protected readonly unconfirmed = computed(
    () => this.forbidden() && unconfirmedScout(this.session.user()),
  );
  protected readonly waiting = computed(
    () => this.forbidden() && waitingScout(this.session.user()),
  );

  protected readonly view = computed(() => {
    if (this.player.error()) return null;
    const profile = this.player.value();
    if (!profile) return null;
    const answer = this.twins.error() ? undefined : this.twins.value();
    return twinsModel(profile, answer, this.filters());
  });

  /** The player whose twins are listed, for someone who can save them. */
  private readonly savingFor = computed(() => {
    if (!canDiscover(this.session.user()) || !this.player.hasValue()) return null;
    return this.player.value()?.public_id ?? null;
  });

  constructor() {
    const title = inject(Title);
    const saves = inject(ShadowSaves);
    // One reading for the whole list, and none at all coming from this profile.
    effect(() => {
      const player = this.savingFor();
      this.session.user();
      if (player) untracked(() => saves.open(player, true));
    });
    effect(() => {
      const error = this.player.error();
      if (!error || talentProblem(error).kind !== 'not-found') return;
      title.setTitle('Page not found · MetrikXI');
      void checkSession(this.session, this.router);
    });
    // What is remembered about the person may be out of date: ask again.
    effect(() => {
      if (this.forbidden()) void this.session.refresh();
    });
  }

  protected reload(): void {
    this.player.reload();
    this.twins.reload();
  }

  protected toggle(chip: FilterChip): void {
    const [name, value] = IN_ADDRESS[chip];
    const { [name]: _, ...rest } = this.query();
    const query = this.filters()[chip] ? rest : { ...rest, [name]: value };
    this.query.set(query);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: query,
      replaceUrl: true,
    });
  }
}
