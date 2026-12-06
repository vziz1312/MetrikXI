import { ApplicationRef, Component, ElementRef, inject, signal } from '@angular/core';
import {
  FormField,
  email,
  form,
  maxLength,
  minLength,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { birthDateProblem } from '../../auth/age';
import { AuthSession } from '../../auth/auth-session';
import { focusFirstProblem } from '../../auth/focus';
import { describeProblem } from '../../auth/problems';
import { AccountShell } from '../../shared/account-shell/account-shell';
import { LabelledField } from '../../shared/form-field/form-field';

type Field = 'role' | 'display_name' | 'email' | 'password' | 'date_of_birth';

@Component({
  selector: 'mx-register',
  imports: [AccountShell, LabelledField, FormField, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // Field names match the API's, so its messages find their field.
  protected readonly model = signal({
    // Home's doors may link here with ?role=player or ?role=scout. Only a
    // preselection: the API checks the role again and never accepts "admin".
    role: this.wantedRole(),
    display_name: '',
    email: '',
    password: '',
    date_of_birth: '',
  });

  protected readonly form = form(this.model, (p) => {
    required(p.role, { message: 'Choose how you will use MetrikXI.' });
    required(p.display_name, { message: 'Enter your name.' });
    maxLength(p.display_name, 80, { message: 'Use at most 80 characters.' });
    required(p.email, { message: 'Enter your email address.' });
    email(p.email, { message: 'Enter a valid email address.' });
    required(p.password, { message: 'Choose a password.' });
    minLength(p.password, 10, { message: 'Use at least 10 characters.' });
    maxLength(p.password, 128, { message: 'Use at most 128 characters.' });
    validate(p.date_of_birth, ({ value }) => {
      const message = birthDateProblem(value(), new Date());
      return message ? { kind: 'birth', message } : undefined;
    });
  });

  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly general = signal('');
  protected readonly server = signal<Record<string, string>>({});

  private wantedRole(): '' | 'scout' | 'player' {
    const wanted = inject(ActivatedRoute).snapshot.queryParamMap.get('role');
    return wanted === 'scout' || wanted === 'player' ? wanted : '';
  }

  protected error(name: Field): string {
    const state = this.form[name]();
    return this.server()[name] ?? (state.touched() ? (state.errors()[0]?.message ?? '') : '');
  }

  protected clear(name: Field): void {
    this.server.update(({ [name]: _gone, ...rest }) => rest);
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
      const m = this.model();
      try {
        await this.session.signUp({
          email: m.email.trim(),
          password: m.password,
          role: m.role as 'scout' | 'player',
          display_name: m.display_name.trim(),
          date_of_birth: m.date_of_birth,
        });
        // Straight to Log in. The reply is the same for a new and a taken address,
        // so the page cannot say which it was.
        this.model.update((old) => ({ ...old, password: '' }));
        await this.router.navigate(['/login'], {
          queryParams: { registered: 1 },
          replaceUrl: true,
        });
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
