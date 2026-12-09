import { Component, inject, output, signal } from '@angular/core';
import { AuthSession } from '../../auth/auth-session';
import { VERIFICATION_ADDRESS } from '../../site-config';

const SUBJECT = 'Scout verification';
const BODY = [
  'Hello MetrikXI,',
  '',
  'Please verify my scout account.',
  '',
  'My name:',
  'The club, academy or agency I work for:',
  'My role there:',
  'A public page that shows it (a club staff page, a licence):',
  'The email address I signed up with:',
].join('\n');

/** The link that opens a ready-made email. Empty until the owner has set the address. */
export function askLink(address: string): string | null {
  if (!address.trim()) return null;
  return (
    `mailto:${address.trim()}` +
    `?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`
  );
}

/**
 * For a scout whose email is confirmed but whom MetrikXI has not verified yet: they
 * cannot search. Drawn by core/ScoutVerify: the headline, the lead and the Status
 * card. The drawn form is left out (nothing receives it) and so is the review time
 * ("under a day"): see design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-scout-verify',
  styleUrl: './scout-verify.scss',
  template: `
    <div class="layout">
      <section class="card main">
        <div class="label">Scout account</div>
        <h1 class="title">Waiting for <span class="coral">verification.</span></h1>
        <p class="lead">
          MetrikXI checks each scout by hand before they can search players and open their
          profiles. There is no set time for it.
        </p>

        <h2 class="ask">Ask to be verified</h2>
        @if (link; as href) {
          <p class="line">
            Email us your name, the club, academy or agency you work for, your role there and a
            public page that shows it. Write from the address you signed up with.
          </p>
          <div class="actions">
            <a class="button" [href]="href">Email MetrikXI</a>
            <button type="button" class="button button--outline" (click)="check()">
              Check again
            </button>
          </div>
        } @else {
          <p class="line">Requests for verification are not open yet.</p>
          <div class="actions">
            <button type="button" class="button button--outline" (click)="check()">
              Check again
            </button>
          </div>
        }
        <p class="line reply" role="status">{{ reply() }}</p>
      </section>

      <section class="card status">
        <h2 class="status__title">Status</h2>
        <ol class="steps">
          <li class="step">
            <span class="mark mark--done" aria-hidden="true">✓</span>
            <span><span class="step__name">Account created</span><span class="step__note">Done</span></span>
          </li>
          <li class="step">
            <span class="mark mark--done" aria-hidden="true">✓</span>
            <span><span class="step__name">Email confirmed</span><span class="step__note">Done</span></span>
          </li>
          <li class="step">
            <span class="mark mark--now" aria-hidden="true">3</span>
            <span><span class="step__name">Review by MetrikXI</span><span class="step__note">Waiting</span></span>
          </li>
        </ol>
      </section>
    </div>
  `,
})
export class ScoutVerify {
  private readonly session = inject(AuthSession);

  /** Ask the API again: the scout may have been verified since. */
  readonly verified = output<void>();

  protected readonly link = askLink(VERIFICATION_ADDRESS);
  protected readonly reply = signal('');

  protected async check(): Promise<void> {
    this.reply.set('');
    await this.session.refresh();
    if (this.session.user()?.scout_verified === false) {
      this.reply.set('You are not verified yet.');
      return;
    }
    this.verified.emit();
  }
}
