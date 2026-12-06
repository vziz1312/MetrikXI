import { ApplicationRef, Component, ElementRef, inject, signal } from '@angular/core';
import { FormField, email, form, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { focusFirstProblem, focusMessage } from '../../auth/focus';
import { describeProblem } from '../../auth/problems';
import { AccountShell } from '../../shared/account-shell/account-shell';
import { LabelledField } from '../../shared/form-field/form-field';

@Component({
  selector: 'mx-forgot-password',
  imports: [AccountShell, LabelledField, FormField, RouterLink],
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private readonly session = inject(AuthSession);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly model = signal({ email: '' });
  protected readonly form = form(this.model, (p) => {
    required(p.email, { message: 'Enter your email address.' });
    email(p.email, { message: 'Enter a valid email address.' });
  });

  protected readonly busy = signal(false);
  protected readonly general = signal('');
  protected readonly server = signal<Record<string, string>>({});
  /** The API's answer. It is the same whether or not the address has an account. */
  protected readonly sent = signal('');

  protected error(): string {
    const state = this.form.email();
    return this.server()['email'] ?? (state.touched() ? (state.errors()[0]?.message ?? '') : '');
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
        this.sent.set(await this.session.requestReset(this.model().email.trim()));
        focusMessage(this.app, this.host.nativeElement, '.mx-notice--status');
      } catch (error) {
        const problems = describeProblem(error);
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
