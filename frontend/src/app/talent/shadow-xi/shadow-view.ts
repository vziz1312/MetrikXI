import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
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

/** The block for the card or the shortlist row that was pressed. */
export interface ShadowCard {
  player: ShadowPlayer;
  /** null for a row: a shortlist player or a suggestion. */
  slot: Slot | null;
  /** false for a suggestion: there is nothing to move or remove (D23). */
  saved: boolean;
  /** null for the goalkeeper's slot, or an unrated skill. */
  fit: number | null;
  /** "Move" was pressed: the next place pressed on the pitch gets the player. */
  moving: boolean;
  /** "Remove" was pressed for a player on the pitch: it asks first (D24). */
  confirming: boolean;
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
  /** The suggestions are not in, so an empty list does not mean there are none. */
  suggesting: boolean;
  shortlist: ShadowPlayer[];
  /** Shown only with a percentage. */
  fitCaption: string;
  card: ShadowCard | null;
  /** 50 or more saved: no one new can be saved. */
  listFull: boolean;
  /** How many left the pitch at the last change of formation. */
  moved: number;
}

/**
 * features/ShadowXI with the approved differences (design/APPROVED-DIFFERENCES.md,
 * "Shadow XI"). It shows and asks; the page will do the work.
 */
@Component({
  selector: 'mx-shadow-view',
  imports: [RouterLink],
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
  /** A shortlist row or a suggestion was pressed: the player's ID. */
  readonly pick = output<string>();
  // The buttons of the card block. It is about `view().card`.
  readonly startMove = output<void>();
  readonly stopMove = output<void>();
  readonly toShortlist = output<void>();
  /** "Remove", and again where it asks first. */
  readonly removeSaved = output<void>();
  /** "Cancel" where "Remove" asks first. */
  readonly keepSaved = output<void>();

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

  /** What the card block says about its slot: nothing for a row or a goalkeeper. */
  protected readonly cardSlot = computed(() => {
    const slot = this.view().card?.slot;
    return slot && slot !== 'GK' ? slotLabel(slot) : null;
  });

  protected readonly movedLine = computed(() => {
    const count = this.view().moved;
    return count ? `${count} ${count === 1 ? 'player' : 'players'} moved to your shortlist.` : '';
  });

  protected readonly nobodySaved = computed(
    () => !this.view().filled && !this.view().shortlist.length,
  );

  protected readonly hasFit = computed(() =>
    this.view().suggestions.some((player) => player.fit !== null),
  );
}
