import { Component, input, output } from '@angular/core';

/** Shown when something failed. The page decides what "Try again" does. */
@Component({
  selector: 'mx-error-state',
  styleUrl: './error-state.scss',
  host: { role: 'alert' },
  template: `
    <p class="message">{{ message() }}</p>
    <button type="button" class="mx-button mx-button--primary" (click)="retry.emit()">
      Try again
    </button>
  `,
})
export class ErrorState {
  readonly message = input.required<string>();
  readonly retry = output<void>();
}
