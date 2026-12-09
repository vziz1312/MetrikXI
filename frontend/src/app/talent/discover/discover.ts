import { Component, computed, effect, inject, linkedSignal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { ScoutVerify } from '../scout-verify/scout-verify';
import { unconfirmedScout, waitingScout } from '../session-check';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';
import { cardFor, discoverModel } from './discover-model';
import { DiscoverView } from './discover-view';
import { FilterName, Query, changed, searchFrom } from './filters';

/** The Talents list at /open-talent, for scouts and admins. */
@Component({
  selector: 'mx-discover',
  imports: [ConfirmEmail, DiscoverView, MatchdayCard, ScoutVerify],
  styles: ':host { display: contents; }',
  template: `
    @if (unconfirmed()) {
      <mx-confirm-email (confirmed)="answer.reload()" />
    } @else if (waiting()) {
      <mx-scout-verify (verified)="answer.reload()" />
    } @else {
      <mx-discover-view
        [model]="model()"
        [cards]="cards()"
        [pager]="pager()"
        (choose)="choose($event)"
        (turn)="turn($event)"
      >
        <div class="mx-state-row">
          @if (answer.isLoading()) {
            <mx-matchday-card kind="loading" />
          } @else if (answer.error()) {
            <mx-matchday-card kind="error" (retry)="answer.reload()" />
          } @else {
            <mx-matchday-card kind="empty" />
          }
        </div>
      </mx-discover-view>
    }
  `,
})
export class Discover {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly address = toSignal(this.route.queryParams, { requireSync: true });
  // Changed at once on a choice, so that a second one made before the address
  // has caught up does not undo the first.
  private readonly query = linkedSignal(() => this.address() as Query);
  private readonly search = computed(() => searchFrom(this.query()));

  protected readonly answer = rxResource({
    params: () => this.search().filters,
    stream: ({ params }) => this.api.list(params),
  });

  private readonly forbidden = computed(() => {
    const error = this.answer.error();
    return !!error && talentProblem(error).kind === 'forbidden';
  });

  /** The API refused, and the reason is this scout's email address. */
  protected readonly unconfirmed = computed(
    () => this.forbidden() && unconfirmedScout(this.session.user()),
  );

  /** The API refused, and the reason is that MetrikXI has not verified this scout. */
  protected readonly waiting = computed(
    () => this.forbidden() && waitingScout(this.session.user()),
  );

  protected readonly model = computed(() => discoverModel(this.query(), this.search().ageError));

  private readonly page = computed(() => (this.answer.error() ? undefined : this.answer.value()));

  protected readonly cards = computed(() => {
    const items = this.page()?.items;
    return items?.length ? items.map(cardFor) : null;
  });

  protected readonly pager = computed(() => {
    const page = this.page();
    const number = this.search().filters.page ?? 1;
    return page && (number > 1 || page.has_next) ? { page: number, next: page.has_next } : null;
  });

  constructor() {
    // What is remembered about the person may be out of date: ask again.
    effect(() => {
      if (this.forbidden()) void this.session.refresh();
    });
  }

  protected choose([name, value]: [FilterName, string]): void {
    this.go(changed(this.query(), { [name]: value }), true);
  }

  /** Each page is its own step back. */
  protected turn(page: number): void {
    this.go(changed(this.query(), { page: page > 1 ? String(page) : '' }), false);
  }

  private go(query: Query, replaceUrl: boolean): void {
    this.query.set(query);
    void this.router.navigate([], { relativeTo: this.route, queryParams: query, replaceUrl });
  }
}
