import { Component, input } from '@angular/core';

/** Stands in for every page that is not built yet. */
@Component({
  selector: 'mx-placeholder',
  template: `
    <section class="mx-page">
      @if (group()) {
        <p class="mx-eyebrow">{{ group() }}</p>
      }
      <h1>{{ heading() }}</h1>
      <p>{{ intro() }}</p>
      @if (group()) {
        <p>This page is not built yet.</p>
      }
    </section>
  `,
})
export class Placeholder {
  readonly heading = input.required<string>();
  readonly intro = input.required<string>();
  readonly group = input('');
}
