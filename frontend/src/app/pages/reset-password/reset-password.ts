import { ApplicationRef, Component, ElementRef, inject, signal } from '@angular/core';
import { FormField, form, maxLength, minLength, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { focusFirstProblem } from '../../auth/focus';
import { describeProblem } from '../../auth/problems';
import { readLinkToken } from '../../auth/link-token';
import { AccountShell } from '../../shared/account-shell/account-shell';
import { LabelledField } from '../../shared/form-field/form-field';

@Component({
  selector: 'mx-reset-password',
  imports: [AccountShell, LabelledField, FormField, RouterLink],
  templateUrl: './reset-password.html',
})
export class ResetPassword {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // Held here only until the form is sent. Never shown, stored or logged.
  private readonly token = readLinkToken(inject(ActivatedRoute), this.router);

  protected readonly model = signal({ password: '' });
  protected readonly form = form(this.model, (p) => {
    required(p.password, { message: 'Choose a new password.' });
    minLength(p.password, 10, { message: 'Use at least 10 characters.' });
    maxLength(p.password, 128, { message: 'Use at most 128 characters.' });
  });

  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly general = signal('');
  protected readonly server = signal<Record<string, string>>({});
  /** The link is missing, incomplete, expired or already used: a new one is needed. */
  protected readonly needNewLink = signal(this.token === '');

  protected error(): string {
    const state = this.form.password();
    return this.server()['password'] ?? (state.touched() ? (state.errors()[0]?.message ?? '') : '');
  }

  protected clear(): void {
    this.server.set({});
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    let sent = false;
    await submit(this.form, async () => {
      sent = true;
      this.general.set('');
      this.server.set({});
      this.busy.set(true);
      try {
        await this.session.confirmReset(this.token, this.model().password);
        this.model.set({ password: '' });
        await this.router.navigate(['/login'], { queryParams: { reset: 1 }, replaceUrl: true });
      } catch (error) {
        const problems = describeProblem(error);
        // A weak password leaves the link usable. Any other 400 means it is spent.
        this.needNewLink.set(problems.linkFailed);
        this.general.set(problems.general);
        this.server.set(problems.fields);
        focusFirstProblem(this.app, this.host.nativeElement);
      } finally {
        this.busy.set(false);
      }
    });
    // Only when the checks stopped it. After a failed request the catch block has already
    // chosen where focus goes.
    if (!sent) focusFirstProblem(this.app, this.host.nativeElement);
  }
}
