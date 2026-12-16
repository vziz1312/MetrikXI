import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from '../../pages/not-found/not-found';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../../talent/confirm-email/confirm-email';
import { ScoutVerify } from '../../talent/scout-verify/scout-verify';
import { checkSession, unconfirmedScout, waitingScout } from '../../talent/session-check';
import { TalentApi } from '../../talent/talent-api';
import { footLabel, initials, shortCode } from '../../talent/talent-labels';
import { talentProblem } from '../../talent/talent-problem';
import { RequestApi } from '../request-api';
import { NO_REASON, requestFailure } from '../request-problem';
import { RequestReason } from '../request-types';
import { NO_ERRORS, RequestPlayer, RequestView, SendErrors } from './request-view';

/** The API's own sentence for an empty message: said here so that no try is used up. */
const NO_NOTE = 'Write a message.';

/**
 * /open-talent/:id/request, for verified scouts. The API is the lock: what is held
 * back here only spares a try that would be refused.
 */
@Component({
  selector: 'mx-request-page',
  imports: [ConfirmEmail, MatchdayCard, NotFound, RequestView, ScoutVerify],
  template: `
    @if (gate() === 'confirm-email') {
      <mx-confirm-email
        line="Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request."
        (confirmed)="held.set(null)"
      />
    } @else if (gate() === 'verify') {
      <mx-scout-verify (verified)="held.set(null)" />
    } @else if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (player(); as who) {
      <mx-request-view
        [player]="who"
        [(reason)]="reason"
        [(note)]="note"
        [errors]="errors()"
        [busy]="busy()"
        [sent]="sent()"
        (send)="send()"
      />
    } @else if (problem() === 'not-found') {
      <mx-not-found />
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
  // The cards and the view sit straight in the page's own <main>.
  styles: ':host { display: contents; }',
})
export class RequestPage {
  private readonly profiles = inject(TalentApi);
  private readonly api = inject(RequestApi);
  private readonly session = inject(AuthSession);

  readonly id = input.required<string>(); // from the address

  /** Set when the API holds the scout back although the session said otherwise. */
  protected readonly held = signal<'confirm-email' | 'verify' | null>(null);
  protected readonly gate = computed(() => {
    const user = this.session.user();
    if (unconfirmedScout(user)) return 'confirm-email';
    return this.held() ?? (waitingScout(user) ? 'verify' : null);
  });

  protected readonly answer = rxResource({
    params: () => (this.gate() ? undefined : this.id()),
    stream: ({ params }) => this.profiles.profile(params),
  });

  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? talentProblem(error).kind : null;
  });

  protected readonly player = computed<RequestPlayer | null>(() => {
    if (this.answer.error()) return null;
    const profile = this.answer.value();
    if (!profile) return null;
    const foot = footLabel(profile.strong_foot).toLowerCase();
    return {
      initials: initials(profile.display_name),
      name: profile.display_name,
      meta: [shortCode(profile.position), foot, profile.age, profile.city].join(' · '),
    };
  });

  protected readonly reason = signal<RequestReason | null>(null);
  protected readonly note = signal('');
  protected readonly errors = signal<SendErrors>(NO_ERRORS);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);

  constructor() {
    const title = inject(Title);
    const router = inject(Router);
    effect(() => {
      if (this.problem() !== 'not-found') return;
      title.setTitle('Page not found · MetrikXI');
      void checkSession(this.session, router);
    });
  }

  protected send(): void {
    if (this.busy()) return;
    const reason = this.reason();
    const note = this.note();
    if (!reason || !note.trim()) {
      this.errors.set({
        ...NO_ERRORS,
        reason: reason ? '' : NO_REASON,
        note: note.trim() ? '' : NO_NOTE,
      });
      return;
    }
    this.busy.set(true);
    this.errors.set(NO_ERRORS);
    this.api.send(this.id(), reason, note).subscribe({
      next: () => {
        this.busy.set(false);
        this.sent.set(true);
      },
      error: (error: unknown) => this.failed(error),
    });
  }

  private failed(error: unknown): void {
    this.busy.set(false);
    const failure = requestFailure(error, 'send');
    if (failure.gate) {
      this.held.set(failure.gate);
      void this.session.refresh();
      return;
    }
    this.errors.set({
      reason: failure.fields['reason'] ?? '',
      note: failure.fields['note'] ?? '',
      general: failure.general,
      open: failure.open,
    });
  }
}
