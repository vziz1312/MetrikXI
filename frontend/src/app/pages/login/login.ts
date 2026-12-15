import {
  ApplicationRef,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormField, email, form, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { focusFirstProblem } from '../../auth/focus';
import { describeProblem } from '../../auth/problems';
import { AuthSession } from '../../auth/auth-session';
import { safeReturnUrl } from '../../auth/return-url';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';

/**
 * core/LogIn. What differs from the drawing is listed in
 * design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-login',
  imports: [FormField, MatchdayCard, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login implements OnInit {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });

  // The password lives here and nowhere else: not in the address, not in the
  // router state, never printed. It is emptied after a failed attempt.
  protected readonly model = signal({ email: '', password: '' });
  protected readonly form = form(this.model, (p) => {
    required(p.email, { message: 'Enter your email address.' });
    email(p.email, { message: 'Enter a valid email address.' });
    required(p.password, { message: 'Enter your password.' });
  });

  /** Set by the design build only: the artboard's own words in the boxes, to compare. */
  readonly drawn = input<{ email: string; password: string }>();

  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly general = signal('');
  protected readonly server = signal<Record<string, string>>({});

  /** The session ended while the person was signed in: "Final whistle." */
  protected readonly ended = computed(() => this.query().has('expired'));

  // Why else the person is here, from the address. Only these two wordings exist.
  protected readonly notice = computed(() => {
    const query = this.query();
    if (query.has('registered')) {
      return 'Your request was received. You can log in now. Email is not switched on yet, so no confirmation link was sent.';
    }
    if (query.has('reset')) return 'Password changed. Log in with your new password.';
    return '';
  });

  ngOnInit(): void {
    const drawn = this.drawn();
    if (drawn) this.model.set({ ...drawn });
  }

  protected error(name: 'email' | 'password'): string {
    const state = this.form[name]();
    return this.server()[name] ?? (state.touched() ? (state.errors()[0]?.message ?? '') : '');
  }

  protected clear(name: string): void {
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
      const { email, password } = this.model();
      try {
        await this.session.logIn(email.trim(), password);
        await this.router.navigateByUrl(safeReturnUrl(this.query().get('returnUrl')), {
          replaceUrl: true,
        });
      } catch (error) {
        const problems = describeProblem(error);
        this.general.set(problems.general);
        this.server.set(problems.fields);
        // Empty the password and the 'touched' marks with it, or the empty field would
        // be reported as missing on top of the real message.
        this.form().reset({ email, password: '' });
        if (Object.keys(problems.fields).length) {
          focusFirstProblem(this.app, this.host.nativeElement);
        } else {
          // The alert announces the message. Focus goes to the emptied password field, ready
          // for another try. (Moving it to the alert would blur the field and flag it as missing.)
          this.app.tick();
          this.host.nativeElement.querySelector<HTMLElement>('#login-password')?.focus();
        }
      } finally {
        this.busy.set(false);
      }
    });
    // Only when the checks stopped it. After a failed request the catch block has already
    // chosen where focus goes.
    if (!sent) focusFirstProblem(this.app, this.host.nativeElement);
  }
}
