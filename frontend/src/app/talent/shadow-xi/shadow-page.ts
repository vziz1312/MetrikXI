import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AuthSession } from '../../auth/auth-session';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { ScoutVerify } from '../scout-verify/scout-verify';
import { unconfirmedScout, waitingScout } from '../session-check';
import { talentProblem } from '../talent-problem';
import { ShadowApi } from './shadow-api';
import { squadModel } from './shadow-model';
import { ShadowView, ShadowViewModel } from './shadow-view';

/**
 * /scout/shadow-xi, for verified scouts and admins. The API is the lock: what is
 * held back here only spares a call that would be refused.
 */
@Component({
  selector: 'mx-shadow-page',
  imports: [ConfirmEmail, MatchdayCard, ScoutVerify, ShadowView],
  template: `
    @if (gate() === 'confirm-email') {
      <mx-confirm-email (confirmed)="held.set(null)" />
    } @else if (gate() === 'verify') {
      <mx-scout-verify (verified)="held.set(null)" />
    } @else if (view(); as model) {
      <mx-shadow-view [view]="model" />
    } @else if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
  // The view's blocks sit straight in the page's own <main>.
  styles: ':host { display: contents; }',
})
export class ShadowPage {
  private readonly api = inject(ShadowApi);
  private readonly session = inject(AuthSession);

  /** Set when the API holds the scout back although the session said otherwise. */
  protected readonly held = signal<'confirm-email' | 'verify' | null>(null);
  protected readonly gate = computed(() => {
    const user = this.session.user();
    if (unconfirmedScout(user)) return 'confirm-email';
    return this.held() ?? (waitingScout(user) ? 'verify' : null);
  });

  protected readonly answer = rxResource({
    params: () => (this.gate() ? undefined : true),
    stream: () => this.api.squad(),
  });

  /** null until the squad arrives, and if it cannot be read. */
  protected readonly view = computed<ShadowViewModel | null>(() => {
    if (!this.answer.hasValue()) return null;
    return {
      ...squadModel(this.answer.value()),
      selected: null,
      suggestions: [],
      card: null,
      moved: 0,
    };
  });

  constructor() {
    effect(() => {
      const error = this.answer.error();
      if (error) untracked(() => this.holdBack(error));
    });
  }

  /** A 403 says why: the card for that reason takes the page. */
  private holdBack(error: unknown): void {
    const problem = talentProblem(error);
    if (problem.kind !== 'forbidden') return;
    if (problem.code === 'email_not_verified') this.held.set('confirm-email');
    else if (problem.code === 'scout_not_verified') this.held.set('verify');
    else return;
    // What is remembered about the person is out of date: ask again.
    void this.session.refresh();
  }
}
