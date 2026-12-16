import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { describeProblem } from '../../auth/problems';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';

type Step = 'link' | 'confirm' | 'form' | 'sent';

/**
 * "Report profile" under someone else's profile. No artboard draws it: see
 * design/APPROVED-DIFFERENCES.md. The API decides who may report; this only
 * shows the right thing first.
 */
@Component({
  selector: 'mx-report-profile',
  imports: [ConfirmEmail],
  styleUrl: './report-profile.scss',
  template: `
    @switch (step()) {
      @case ('link') {
        <button type="button" class="open" [disabled]="busy()" (click)="open()">
          Report profile
        </button>
      }
      @case ('confirm') {
        <div class="mx-state-row">
          <mx-confirm-email
            line="Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can report a profile."
            (confirmed)="step.set('form')"
          />
        </div>
      }
      @case ('form') {
        <form class="card" novalidate (submit)="send($event)">
          <h2>Report this profile</h2>
          <p class="line">The player is not told who reported.</p>
          <label for="report-note">What is wrong?</label>
          <textarea
            #box
            id="report-note"
            rows="4"
            maxlength="300"
            [attr.aria-describedby]="error() ? 'report-error' : null"
            [attr.aria-invalid]="error() ? true : null"
            [value]="note()"
            (input)="note.set(box.value)"
          ></textarea>
          @if (error()) {
            <p class="error" id="report-error" role="alert">{{ error() }}</p>
          }
          <div class="buttons">
            <button type="submit" class="button" [disabled]="busy()">Send report</button>
            <button type="button" class="button button--outline" (click)="cancel()">Cancel</button>
          </div>
        </form>
      }
      @case ('sent') {
        <p class="card sent" role="status">Report sent. MetrikXI will review this profile.</p>
      }
    }
  `,
})
export class ReportProfile {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  readonly publicId = input.required<string>();

  protected readonly step = signal<Step>('link');
  protected readonly note = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected async open(): Promise<void> {
    this.busy.set(true);
    await this.session.ensureLoaded();
    this.busy.set(false);
    const user = this.session.user();
    if (!user) {
      const returnUrl = this.router.url.split('#')[0];
      await this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }
    this.step.set(user.email_verified ? 'form' : 'confirm');
  }

  protected cancel(): void {
    this.note.set('');
    this.error.set('');
    this.step.set('link');
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    if (!this.note().trim()) {
      this.error.set('Say what is wrong.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.api.report(this.publicId(), this.note()).subscribe({
      next: () => {
        this.busy.set(false);
        this.step.set('sent');
      },
      error: (error: unknown) => this.failed(error),
    });
  }

  // 401 is not handled here: the interceptor sends an ended session to Log in.
  private failed(error: unknown): void {
    this.busy.set(false);
    const { kind } = talentProblem(error);
    if (kind === 'forbidden') {
      this.step.set('confirm'); // the API says the email is not confirmed
    } else if (kind === 'not-found') {
      this.error.set('This profile is no longer available.');
    } else {
      const problems = describeProblem(error);
      this.error.set(problems.fields['note'] ?? problems.general);
    }
  }
}
