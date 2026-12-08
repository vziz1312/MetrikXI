import { Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from '../../pages/not-found/not-found';
import { Placeholder } from '../../pages/placeholder/placeholder';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { checkSession } from '../session-check';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';

/**
 * A page about one profile that is not built yet (Talent twins). It asks for the
 * profile and shows the match-day state; the page itself comes in a later step.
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
    } @else {
      <div class="mx-legacy">
        <mx-placeholder [heading]="heading()" [intro]="intro()" group="Open talent" />
      </div>
    }
  `,
})
export class TalentGate {
  private readonly api = inject(TalentApi);

  readonly id = input.required<string>(); // from the address
  readonly heading = input.required<string>();
  readonly intro = input.required<string>();

  protected readonly answer = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.profile(params),
  });

  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? talentProblem(error).kind : null;
  });

  constructor() {
    const title = inject(Title);
    const session = inject(AuthSession);
    const router = inject(Router);
    effect(() => {
      if (this.problem() !== 'not-found') return;
      title.setTitle('Page not found · MetrikXI');
      void checkSession(session, router);
    });
  }
}
