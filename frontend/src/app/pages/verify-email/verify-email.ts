import { ApplicationRef, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { focusMessage } from '../../auth/focus';
import { readLinkToken } from '../../auth/link-token';
import { describeProblem } from '../../auth/problems';
import { AccountShell } from '../../shared/account-shell/account-shell';

type Step = 'idle' | 'working' | 'done' | 'failed';

@Component({
  selector: 'mx-verify-email',
  imports: [AccountShell, RouterLink],
  templateUrl: './verify-email.html',
})
export class VerifyEmail {
  protected readonly session = inject(AuthSession);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly step = signal<Step>('idle');
  protected readonly problem = signal('');
  protected readonly resent = signal('');
  protected readonly busy = signal(false);

  /** Waiting for /auth/me, so the page does not offer the wrong thing for a moment. */
  protected readonly checking = computed(() => !this.session.ready());

  constructor() {
    // Read, then cleared from the address, before anything else happens.
    const token = readLinkToken(inject(ActivatedRoute), inject(Router));
    void this.session.ensureLoaded();
    if (token) {
      void this.confirm(token);
    } else if (inject(ActivatedRoute).snapshot.fragment !== null) {
      this.fail('This link is not complete. Ask for a new one.');
    }
  }

  private async confirm(token: string): Promise<void> {
    this.step.set('working');
    try {
      await this.session.confirmVerification(token);
      await this.session.ensureLoaded();
      if (this.session.signedIn()) await this.session.refresh(); // now shows as confirmed
      this.step.set('done');
      focusMessage(this.app, this.host.nativeElement, '.mx-notice[tabindex]');
    } catch (error) {
      this.fail(describeProblem(error).general);
    }
  }

  private fail(message: string): void {
    this.problem.set(message);
    this.step.set('failed');
    focusMessage(this.app, this.host.nativeElement, '.mx-notice[tabindex]');
  }

  protected async resend(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.resent.set('');
    try {
      this.resent.set(await this.session.requestVerification());
      focusMessage(this.app, this.host.nativeElement, '.mx-notice--status[tabindex]');
    } catch (error) {
      this.problem.set(describeProblem(error).general);
      this.step.set('failed');
      focusMessage(this.app, this.host.nativeElement, '.mx-notice--error[tabindex]');
    } finally {
      this.busy.set(false);
    }
  }
}
