import { Component, input } from '@angular/core';

/** Shown while something is on its way. */
@Component({
  selector: 'mx-loading-state',
  styleUrl: './loading-state.scss',
  host: { role: 'status' },
  template: `<span class="ball" aria-hidden="true"></span> {{ message() }}`,
})
export class LoadingState {
  readonly message = input('Loading…');
}
