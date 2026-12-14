import { Component, computed, inject, input } from '@angular/core';
import { LIST_FULL } from './shadow-problem';
import { ShadowSaves } from './shadow-saves';

/**
 * What is said once, not on every Save button: that the squad could not be read,
 * so there are no buttons, and, over a list of players, that it is full.
 */
@Component({
  selector: 'mx-shadow-saves-note',
  styleUrl: './shadow-save.scss',
  template: `
    @if (saves.readProblem(); as problem) {
      <div class="save">
        <p class="error" role="alert">{{ problem }}</p>
        <button
          type="button"
          class="button retry"
          aria-label="Try again: Shadow XI"
          (click)="saves.retry()"
        >
          Try again
        </button>
      </div>
    } @else if (blocked()) {
      <p class="words" role="status">{{ full }}</p>
    }
  `,
})
export class ShadowSavesNote {
  /** The players of a list. Left empty where the one button says it itself. */
  readonly players = input<string[]>([]);

  protected readonly saves = inject(ShadowSaves);
  protected readonly full = LIST_FULL;
  protected readonly blocked = computed(() =>
    this.players().some((id) => this.saves.state(id)?.blocked),
  );
}
