import { Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from '../../pages/not-found/not-found';
import { Placeholder } from '../../pages/placeholder/placeholder';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';
import { TalentPage, TalentProfile } from '../talent-types';

/**
 * The Open talent pages that read other people's profiles. With an ID in the
 * address it asks for that profile, without one for the list. It shows the
 * match-day state while that goes on; the page itself comes in a later step.
 */
@Component({
  selector: 'mx-talent-gate',
  imports: [MatchdayCard, NotFound, Placeholder],
  styles: ':host { display: contents; }',
  template: `
    @if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (problem() === 'not-found') {
      <mx-not-found />
    } @else if (problem()) {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    } @else if (empty()) {
      <div class="mx-state-row"><mx-matchday-card kind="empty" heading /></div>
    } @else {
      <div class="mx-legacy">
        <mx-placeholder [heading]="heading()" [intro]="intro()" group="Open talent" />
      </div>
    }
  `,
})
export class TalentGate {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  readonly id = input<string>(); // from the address
  readonly heading = input.required<string>();
  readonly intro = input.required<string>();

  protected readonly answer = rxResource({
    params: () => ({ id: this.id() }),
    stream: ({ params }): Observable<TalentProfile | TalentPage> =>
      params.id ? this.api.profile(params.id) : this.api.list(),
  });

  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? talentProblem(error).kind : null;
  });

  protected readonly empty = computed(() => {
    if (this.id() || this.answer.error()) return false;
    const page = this.answer.value() as TalentPage | undefined;
    return page?.items.length === 0;
  });

  constructor() {
    const title = inject(Title);
    effect(() => {
      if (this.problem() !== 'not-found') return;
      title.setTitle('Page not found · MetrikXI');
      void this.checkSession();
    });
  }

  // A profile is also open to visitors, so an ended session is not answered with
  // 401 but with "not found". Ask who is signed in, so it is not mistaken for that.
  private async checkSession(): Promise<void> {
    if (!this.session.signedIn()) return;
    const returnUrl = this.router.url.split('#')[0];
    if ((await this.session.refresh()) && !this.session.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: { returnUrl, expired: 1 } });
    }
  }
}
