import { Component, inject, output, signal } from '@angular/core';
import { AuthSession } from '../../auth/auth-session';
import { describeProblem } from '../../auth/problems';

/**
 * For a scout whose email address is not confirmed: they cannot search yet. Not
 * drawn in any artboard: the match-day card, with the words for this case.
 */
@Component({
  selector: 'mx-confirm-email',
  styleUrl: './confirm-email.scss',
  template: `
    <section class="card">
      <div class="label">Email not confirmed</div>
      <h1 class="title">Confirm your email.</h1>
      <p class="line">
        Open the link we sent you. Then you can search players and open their profiles.
      </p>
      <div class="actions">
        <button type="button" class="button send" [disabled]="busy()" (click)="send()">
          Send the link again
        </button>
        <button type="button" class="button button--outline done" (click)="check()">
          I’ve confirmed it
        </button>
      </div>
      <p class="line reply" role="status">{{ reply() }}</p>
    </section>
  `,
})
export class ConfirmEmail {
  private readonly session = inject(AuthSession);

  /** Ask the API again: the address may have been confirmed. */
  readonly confirmed = output<void>();

  protected readonly busy = signal(false);
  protected readonly reply = signal('');

  protected async send(): Promise<void> {
    this.busy.set(true);
    this.reply.set('');
    try {
      this.reply.set(await this.session.requestVerification());
    } catch (error) {
      this.reply.set(describeProblem(error).general);
    } finally {
      this.busy.set(false);
    }
  }

  protected async check(): Promise<void> {
    this.reply.set('');
    await this.session.refresh();
    if (this.session.user()?.email_verified === false) {
      this.reply.set('Your email is not confirmed yet.');
      return;
    }
    this.confirmed.emit();
  }
}
