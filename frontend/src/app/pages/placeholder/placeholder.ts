import { Component, input } from '@angular/core';
import { EmptyState } from '../../shared/empty-state/empty-state';

/** Stands in for every page that is not built yet. */
@Component({
  selector: 'mx-placeholder',
  imports: [EmptyState],
  template: `
    <section class="mx-page">
      <p class="mx-eyebrow">{{ group() }}</p>
      <h1>{{ heading() }}</h1>
      <p>{{ intro() }}</p>
      <mx-empty-state message="This page is not built yet." />
    </section>
  `,
})
export class Placeholder {
  readonly heading = input.required<string>();
  readonly intro = input.required<string>();
  readonly group = input.required<string>();
}
