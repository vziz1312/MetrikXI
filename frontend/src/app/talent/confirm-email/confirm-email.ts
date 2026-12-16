import { Component, inject, input, output, signal } from '@angular/core';
import { AuthSession } from '../../auth/auth-session';
import { describeProblem } from '../../auth/problems';

/**
 * For someone whose email address is not confirmed: a scout cannot search yet, and
 * nobody can report a profile. Not drawn in any artboard: the match-day card, with
 * the words for this case (`line` says what confirming opens).
 */
@Component({
  selector: 'mx-confirm-email',
  styleUrl: './confirm-email.scss',
  template: `
    <section class="card">
      <div class="label">Email not confirmed</div>
      <h1 class="title">Confirm your email.</h1>
      <p class="line">{{ line() }}</p>
      <div class="actions">
        <button type="button" class="button send" [disabled]="busy()" (click)="send()">
          Ask for a new link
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

  readonly line = input('Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Searching also needs MetrikXI to verify you.');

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
