import {
  ApplicationRef,
  Component,
  ElementRef,
  OnInit,
  inject,
  input,
  signal,
} from '@angular/core';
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
import { TOO_YOUNG, isoBirthDate, typedBirthDateProblem } from '../../auth/age';
import { AuthSession } from '../../auth/auth-session';
import { shapeBirthDate } from '../../auth/date-typing';
import { focusFirstProblem } from '../../auth/focus';
import { describeProblem } from '../../auth/problems';
import { PRIVACY_VERSION } from '../privacy/privacy-notice';

type Field = 'role' | 'display_name' | 'email' | 'password' | 'date_of_birth' | 'agreed';
type Side = '' | 'player' | 'scout';

/**
 * The API refuses a notice version it does not know (the page is older than the API).
 * No box on this page holds that answer, so it is said above the button, in plain words.
 */
export const OLD_PAGE =
  'The privacy notice has changed since this page opened. Reload the page, then try again.';

/** ?role= in the address. "talent" is the artboard's word for a player; Home uses "player". */
const SIDES: Record<string, Side> = { talent: 'player', player: 'player', scout: 'scout' };

/**
 * core/SignUp. What differs from the drawing is listed in
 * design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-register',
  imports: [FormField, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register implements OnInit {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Set by the design build only: the artboard's own words in the boxes, to compare. */
  readonly drawn = input<{ email: string; password: string; date_of_birth: string }>();

  // Field names match the API's, so its messages find their field. The date is
  // held as typed, DD/MM/YYYY. "agreed" stays here: only its version is sent.
  protected readonly model = signal({
    // Only a preselection: the API checks the role again and never accepts "admin".
    role: this.wantedSide(),
    display_name: '',
    email: '',
    password: '',
    date_of_birth: '',
    agreed: false,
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
      const message = typedBirthDateProblem(value(), new Date());
      return message ? { kind: 'birth', message } : undefined;
    });
    validate(p.agreed, ({ value }) =>
      value() ? undefined : { kind: 'agreed', message: 'Tick the box to create your account.' },
    );
  });

  protected readonly tooYoung = TOO_YOUNG;
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly general = signal('');
  protected readonly server = signal<Record<string, string>>({});

  private wantedSide(): Side {
    const wanted = inject(ActivatedRoute).snapshot.queryParamMap.get('role') ?? '';
    return Object.hasOwn(SIDES, wanted) ? SIDES[wanted] : '';
  }

  ngOnInit(): void {
    const drawn = this.drawn();
    if (drawn) this.model.update((model) => ({ ...model, ...drawn }));
  }

  protected pick(side: Side): void {
    this.model.update((model) => ({ ...model, role: side }));
    this.clear('role');
  }

  /** What the date box held after the last edit: needed to tell what the next one did. */
  private birthShown = '';

  protected onBirthInput(event: Event): void {
    const box = event.target as HTMLInputElement;
    const kind = (event as InputEvent).inputType;
    const { value, caret } = shapeBirthDate(
      this.birthShown,
      box.value,
      box.selectionStart ?? box.value.length,
      kind,
    );
    if (value !== box.value) {
      box.value = value;
      box.setSelectionRange(caret, caret);
    }
    this.birthShown = value;
    this.model.update((model) => ({ ...model, date_of_birth: value }));
    this.clear('date_of_birth');
  }

  protected error(name: Field): string {
    const state = this.form[name]();
    const server = name === 'agreed' ? undefined : this.server()[name];
    return server ?? (state.touched() ? (state.errors()[0]?.message ?? '') : '');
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
          date_of_birth: isoBirthDate(m.date_of_birth),
          consent_version: PRIVACY_VERSION,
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
        const { consent_version: old, ...fields } = problems.fields;
        this.general.set(old ? OLD_PAGE : problems.general);
        this.server.set(fields);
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
