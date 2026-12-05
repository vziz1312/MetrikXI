import { Component, input, linkedSignal, output } from '@angular/core';

/** Somewhere a player can be moved to: a slot key, or UNPLACED. */
export interface Place {
  value: string;
  name: string;
}

export const UNPLACED = 'unplaced'; // no slot has this key

/**
 * The buttons for one player on the board. No drag and drop: everything is a
 * button or a list, so it works by keyboard, touch and screen reader.
 */
@Component({
  selector: 'mx-xi-actions',
  styleUrl: './xi-actions.scss',
  templateUrl: './xi-actions.html',
})
export class XiActions {
  /** Said by screen readers after each label, to tell the players apart. */
  readonly who = input.required<string>();
  readonly places = input.required<readonly Place[]>();
  /** True within a slot, where the order is the priority. */
  readonly ordered = input(false);
  readonly first = input(false);
  readonly last = input(false);

  readonly move = output<string>();
  readonly up = output<void>();
  readonly down = output<void>();
  readonly firstChoice = output<void>();
  readonly remove = output<void>();

  /** What the list says. Emptied when the places on offer change. */
  protected readonly chosen = linkedSignal(() => {
    this.places();
    return '';
  });

  // A button press moves, not a change of the list: arrow keys change a closed
  // list one step at a time, and that must not move anybody.
  protected submit(event: Event): void {
    event.preventDefault();
    if (this.chosen()) this.move.emit(this.chosen());
  }
}
