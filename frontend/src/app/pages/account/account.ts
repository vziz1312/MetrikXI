import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Component, ElementRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { describeProblem } from '../../auth/problems';

type Step = 'closed' | 'confirm' | 'deleted';

/**
 * /account: the "Danger zone" card of core/Settings, and nothing else of it. The
 * password step and what comes after are not drawn: see
 * design/APPROVED-DIFFERENCES.md. The API decides who may delete.
 */
@Component({
  selector: 'mx-account',
  imports: [RouterLink],
  styleUrl: './account.scss',
  template: `
    <section class="card">
      @if (step() === 'deleted') {
        <h1 tabindex="-1">Your account was deleted.</h1>
        <a class="home" routerLink="/">Go to the home page</a>
      } @else {
        <h1>Danger zone</h1>
        <p class="line">
          Delete removes your account and profile for good, at once. This cannot be undone. Backup
          copies made earlier may still hold your data.
        </p>
        @if (step() === 'closed') {
          <div class="buttons">
            <button type="button" class="button button--danger" (click)="open()">
              Delete account
            </button>
          </div>
        } @else {
          <form novalidate (submit)="remove($event)">
            <label for="delete-password">Type your password to confirm</label>
            <input
              #box
              id="delete-password"
              type="password"
              autocomplete="current-password"
              [attr.aria-describedby]="wrong() ? 'delete-wrong' : null"
              [attr.aria-invalid]="wrong() ? true : null"
              [value]="password()"
              (input)="type(box.value)"
            />
            @if (wrong()) {
              <p class="error" id="delete-wrong" role="alert">{{ wrong() }}</p>
            }
            @if (general()) {
              <p class="error" role="alert">{{ general() }}</p>
            }
            <div class="buttons">
              <button type="submit" class="button" [disabled]="busy()">
                {{ busy() ? 'Working…' : 'Delete my account' }}
              </button>
              <button
                type="button"
                class="button button--outline"
                [disabled]="busy()"
                (click)="cancel()"
              >
                Cancel
              </button>
            </div>
          </form>
        }
      }
    </section>
  `,
})
export class AccountPage {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly step = signal<Step>('closed');
  // The password lives here and nowhere else, and is emptied after every try.
  protected readonly password = signal('');
  /** About the password itself, under its box. */
  protected readonly wrong = signal('');
  /** About anything else. */
  protected readonly general = signal('');
  protected readonly busy = signal(false);

  protected open(): void {
    this.step.set('confirm');
    this.focus('input');
  }

  protected cancel(): void {
    this.password.set('');
    this.wrong.set('');
    this.general.set('');
    this.step.set('closed');
    this.focus('.button--danger');
  }

  protected type(value: string): void {
    this.password.set(value);
    this.wrong.set('');
  }

  protected async remove(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    this.general.set('');
    if (!this.password()) {
      this.wrong.set('Type your password.');
      this.focus('input');
      return;
    }
    this.wrong.set('');
    this.busy.set(true);
    try {
      await this.session.deleteAccount(this.password());
      this.password.set('');
      this.step.set('deleted');
      this.focus('h1');
    } catch (error) {
      this.password.set('');
      await this.failed(error);
    } finally {
      this.busy.set(false);
    }
  }

  private async failed(error: unknown): Promise<void> {
    const status = error instanceof HttpErrorResponse ? error.status : -1;
    // The interceptor leaves /auth calls to their pages: here a 401 is an ended session.
    if (status === 401) {
      this.session.forget();
      await this.router.navigate(['/login'], {
        queryParams: { returnUrl: '/account', expired: 1 },
      });
      return;
    }
    if (status === 429) {
      this.general.set(waitMessage(error as HttpErrorResponse));
    } else if (status === 409) {
      this.general.set(
        'Something changed while we were deleting, so nothing was deleted. Reload the page and try again.',
      );
    } else if (status === 403) {
      this.general.set('This account cannot be deleted here.');
    } else {
      const problems = describeProblem(error);
      this.wrong.set(problems.fields['password'] ?? '');
      this.general.set(problems.general);
    }
    this.focus('input');
  }

  /** Draws the change first, so that what is to be focused is there. */
  private focus(selector: string): void {
    this.app.tick();
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }
}

function waitMessage(error: HttpErrorResponse): string {
  const seconds = Number(error.headers.get('Retry-After'));
  if (!(seconds > 0)) return 'Too many wrong passwords. Try again later.';
  const minutes = Math.ceil(seconds / 60);
  const wait = minutes <= 1 ? 'a minute' : `${minutes} minutes`;
  return `Too many wrong passwords. Try again in about ${wait}.`;
}
