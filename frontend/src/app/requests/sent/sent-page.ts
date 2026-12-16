import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AuthSession } from '../../auth/auth-session';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../../talent/confirm-email/confirm-email';
import { ScoutVerify } from '../../talent/scout-verify/scout-verify';
import { unconfirmedScout, waitingScout } from '../../talent/session-check';
import { RequestApi } from '../request-api';
import { requestFailure } from '../request-problem';
import { SentItem } from '../request-types';
import { SentView } from './sent-view';

/**
 * /scout/requests, for verified scouts. The API is the lock: what is held back
 * here only spares a call that would be refused.
 */
@Component({
  selector: 'mx-sent-page',
  imports: [ConfirmEmail, MatchdayCard, ScoutVerify, SentView],
  template: `
    @if (gate() === 'confirm-email') {
      <mx-confirm-email
        line="Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request."
        (confirmed)="held.set(null)"
      />
    } @else if (gate() === 'verify') {
      <mx-scout-verify (verified)="held.set(null)" />
    } @else if (items(); as found) {
      <mx-sent-view
        [items]="found"
        [notice]="notice()"
        (gone)="readAgain($event)"
        (held)="holdBack($event)"
      />
    } @else if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
  // The card sits straight in the page's own <main>.
  styles: ':host { display: contents; }',
})
export class SentPage {
  private readonly api = inject(RequestApi);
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
    stream: () => this.api.sent(),
  });
  /** null until the list arrives, and if it cannot be read. */
  protected readonly items = computed<SentItem[] | null>(() =>
    this.answer.hasValue() ? this.answer.value() : null,
  );

  protected readonly notice = signal('');

  constructor() {
    effect(() => {
      const error = this.answer.error();
      if (!error) return;
      const { gate } = requestFailure(error, 'sent');
      if (gate) untracked(() => this.holdBack(gate));
    });
  }

  protected holdBack(gate: 'confirm-email' | 'verify'): void {
    this.held.set(gate);
    void this.session.refresh();
  }

  protected readAgain(sentence: string): void {
    this.notice.set(sentence);
    this.answer.reload();
  }
}
