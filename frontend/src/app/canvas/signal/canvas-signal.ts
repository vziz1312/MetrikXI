// features/Signal with the artboard's own words, for the design build only. The
// person is invented, as in the artboard. ?pick= shows its other two states.
import { Component, computed, input } from '@angular/core';
import { areaChoices, statusChoices, STATUS_LABELS } from '../../talent/signal/signal-model';
import { SignalView, SignalViewModel } from '../../talent/signal/signal-view';
import { SignalStatus } from '../../talent/talent-types';

@Component({
  selector: 'mx-canvas-signal',
  imports: [SignalView],
  // The artboard's frame is at least this tall (less the header and main's padding).
  styles: ':host { display: flex; flex-direction: column; gap: 28px; min-height: 901px; }',
  template: '<mx-signal-view [view]="view()" [buttons]="false" />',
})
export class CanvasSignal {
  readonly pick = input<SignalStatus>();

  protected readonly view = computed<SignalViewModel>(() => {
    const status = this.pick() ?? 'trials';
    return {
      choices: statusChoices('TN'),
      status,
      areas: areaChoices({ city: 'Sfax', country: 'TN' }).map((area) => ({
        ...area,
        on: area.value === 'city' || area.value === 'country',
      })),
      month: 'January 2027',
      monthNote: '',
      club: 'AS Sfax U21',
      initials: 'AT',
      name: 'Amine Trabelsi',
      line: 'LW · 19 · Sfax',
      badge: STATUS_LABELS[status],
    };
  });
}
