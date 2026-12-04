import { Component, input } from '@angular/core';

/** Shown when there is nothing to list yet. Extra content goes inside the tags. */
@Component({
  selector: 'mx-empty-state',
  styleUrl: './empty-state.scss',
  template: `
    <p class="message">{{ message() }}</p>
    <ng-content />
  `,
})
export class EmptyState {
  readonly message = input.required<string>();
}
