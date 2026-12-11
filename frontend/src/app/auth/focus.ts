import { ApplicationRef } from '@angular/core';

/**
 * After a failed submit, move keyboard and screen reader users to the first thing
 * that needs attention: a field marked invalid, otherwise the error message.
 * The view is brought up to date first, so the message exists when we look.
 */
export function focusFirstProblem(app: ApplicationRef, host: HTMLElement): void {
  app.tick();
  host
    .querySelector<HTMLElement>(
      '[aria-invalid="true"], .mx-notice--error[tabindex], .notice--error[tabindex]',
    )
    ?.focus();
}

/** Moves focus to a message that has just appeared (it needs tabindex="-1"). */
export function focusMessage(app: ApplicationRef, host: HTMLElement, selector: string): void {
  app.tick();
  host.querySelector<HTMLElement>(selector)?.focus();
}
