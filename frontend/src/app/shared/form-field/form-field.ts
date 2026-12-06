import { Component, input } from '@angular/core';

/**
 * A label, the input the page puts inside, and a note under it: the error if
 * there is one, otherwise the hint. The page gives its input the same `id` and
 * `aria-describedby="<id>-note"` and sets `aria-invalid`.
 */
@Component({
  selector: 'mx-form-field',
  styleUrl: './form-field.scss',
  template: `
    <label class="label" [attr.for]="inputId()">{{ label() }}</label>
    <ng-content />
    @if (error()) {
      <p class="note note--error" [id]="inputId() + '-note'">{{ error() }}</p>
    } @else if (hint()) {
      <p class="note" [id]="inputId() + '-note'">{{ hint() }}</p>
    }
  `,
})
export class LabelledField {
  readonly label = input.required<string>();
  readonly inputId = input.required<string>();
  readonly hint = input('');
  readonly error = input('');
}
