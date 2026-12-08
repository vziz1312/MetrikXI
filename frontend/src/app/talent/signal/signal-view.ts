import { Component, input, output } from '@angular/core';
import { PlayArea, SignalStatus } from '../talent-types';

export interface SignalViewModel {
  choices: { id: SignalStatus; title: string; line: string }[];
  status: SignalStatus | null;
  areas: { value: PlayArea; label: string; on: boolean }[];
  month: string;
  /** A saved month that is now in the past. */
  monthNote: string;
  club: string;
  initials: string;
  name: string;
  /** "LW · 19 · Sfax" */
  line: string;
  /** The chosen card's title, or null while nothing is chosen. */
  badge: string | null;
}

/**
 * features/Signal. It shows and asks; SignalPage does the work. Back and Next
 * are not drawn, so the design build leaves them out.
 */
@Component({
  selector: 'mx-signal-view',
  styleUrl: './signal-view.scss',
  templateUrl: './signal-view.html',
})
export class SignalView {
  readonly view = input.required<SignalViewModel>();
  readonly errors = input<Record<string, string>>({});
  readonly problem = input('');
  readonly busy = input(false);
  readonly buttons = input(true);

  readonly pick = output<SignalStatus>();
  readonly toggleArea = output<PlayArea>();
  readonly month = output<string>();
  readonly club = output<string>();
  readonly leave = output<'back' | 'next'>();

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
