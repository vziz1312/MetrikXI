import { Component, input, output } from '@angular/core';
import { Slot } from '../../pro/formations';

/** What one shirt on the pitch shows. The page works it out. */
export interface Shirt {
  slot: Slot;
  name: string; // under the shirt: a short name, or what is there instead
  backups: number;
  flagged: boolean; // the first choice has a data warning
  filled: boolean;
  label: string; // all of it in words, for screen readers
}

/** The 11 shirts. Buttons in the order of the formation: goalkeeper first. */
@Component({
  selector: 'mx-pitch',
  styleUrl: './pitch.scss',
  templateUrl: './pitch.html',
})
export class Pitch {
  readonly shirts = input.required<Shirt[]>();
  readonly selected = input<string | null>(null);

  readonly choose = output<string>();
}
