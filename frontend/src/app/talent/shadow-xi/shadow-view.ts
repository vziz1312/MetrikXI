import { Component, computed, input, output } from '@angular/core';
import { FORMATIONS, Formation, PITCHES, Slot, slotLabel } from './pitch';

export interface ShadowPlayer {
  id: string;
  initials: string;
  /** "Nour A.", as written on the pitch and the rows. */
  name: string;
  /** For screen readers. */
  fullName: string;
  /** "LB · left foot · 18 · Bizerte" */
  line: string;
}

export interface ShadowViewModel {
  formation: Formation;
  /** How many slots have a player. */
  filled: number;
  /** "19.8", or "—" for an empty pitch. Never 0. */
  averageAge: string;
  leftFooted: number;
  /** The formation's eleven, in the API's order. */
  slots: { slot: Slot; player: ShadowPlayer | null }[];
  /** The slot that "+" fills and the suggestions are for. */
  selected: Slot | null;
  suggestions: (ShadowPlayer & { fit: number | null })[];
  shortlist: ShadowPlayer[];
  /** Shown only with a percentage. */
  fitCaption: string;
}

/**
 * features/ShadowXI with the approved differences (design/APPROVED-DIFFERENCES.md,
 * "Shadow XI"). It shows and asks; the page will do the work.
 */
@Component({
  selector: 'mx-shadow-view',
  styleUrl: './shadow-view.scss',
  templateUrl: './shadow-view.html',
})
export class ShadowView {
  readonly view = input.required<ShadowViewModel>();

  readonly formation = output<Formation>();
  /** A card or an empty place on the pitch was pressed. */
  readonly slot = output<Slot>();
  /** "+" on a row: the player's ID. It goes to the selected slot. */
  readonly place = output<string>();

  protected readonly formations = FORMATIONS;
  protected readonly stripes = [0, 1, 2, 3, 4, 5, 6, 7];

  protected readonly spots = computed(() => {
    const places = PITCHES[this.view().formation];
    return this.view().slots.map(({ slot, player }) => {
      const [, left, top] = places.find(([code]) => code === slot)!;
      return { slot, player, left, top, label: slotLabel(slot) };
    });
  });

  protected readonly selectedLabel = computed(() => {
    const selected = this.view().selected;
    return selected ? slotLabel(selected) : null;
  });

  protected readonly hasFit = computed(() =>
    this.view().suggestions.some((player) => player.fit !== null),
  );
}
