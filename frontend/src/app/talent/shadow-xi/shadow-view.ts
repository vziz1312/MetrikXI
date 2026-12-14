import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FORMATIONS, Formation, PITCHES, Slot, slotLabel, spokenSlot } from './pitch';
import { LIST_FULL, ShadowProblem } from './shadow-problem';

/** Where the panel goes below the pitch (D21), as in the styles. */
const PHONE = '(max-width: 600px)';
const onPhone = () => !!window.matchMedia?.(PHONE).matches;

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
  /** The control whose change is saving: 'add:<id>', 'slot:<slot>', 'remove'… */
  busy: string | null;
  problem: ShadowProblem | null;
  /** Why the suggestions could not be read. Empty when they could. */
  suggestProblem: string;
}

/**
 * features/ShadowXI with the approved differences (design/APPROVED-DIFFERENCES.md,
 * "Shadow XI"). It shows and asks; the page will do the work.
 */
@Component({
  selector: 'mx-shadow-view',
  imports: [NgTemplateOutlet, RouterLink],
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
  readonly retrySuggestions = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected readonly formations = FORMATIONS;
  protected readonly listFullSentence = LIST_FULL;
  protected readonly stripes = [0, 1, 2, 3, 4, 5, 6, 7];

  protected readonly spots = computed(() => {
    const places = PITCHES[this.view().formation];
    return this.view().slots.map(({ slot, player }) => {
      const [, left, top] = places.find(([code]) => code === slot)!;
      return { slot, player, left, top, label: slotLabel(slot), spoken: spokenSlot(slot) };
    });
  });

  protected readonly selectedLabel = computed(() => {
    const selected = this.view().selected;
    return selected ? slotLabel(selected) : null;
  });

  protected readonly selectedSpoken = computed(() => {
    const selected = this.view().selected;
    return selected ? spokenSlot(selected) : null;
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

  /** Where the sentence goes: by what was pressed, or the nearest thing left of it. */
  protected readonly problemPlace = computed(() => {
    const { problem, card, suggestions, shortlist, selected } = this.view();
    if (!problem) return null;
    if (problem.at === 'formation' || problem.at === 'panel') return problem.at;
    if (problem.at === 'card') return card ? 'card' : 'panel';
    const rows = problem.at === 'shortlist' ? shortlist : suggestions;
    if (rows.some((player) => player.id === problem.id)) return `row:${problem.id}`;
    const headed = problem.at === 'shortlist' ? shortlist.length > 0 : !!selected;
    return headed ? problem.at : 'panel';
  });

  private readonly alerted = computed(
    () => `${this.problemPlace()} ${this.view().problem?.text} ${this.view().suggestProblem}`,
  );

  constructor() {
    // A new sentence is brought into sight.
    effect(() => {
      this.alerted();
      this.later(() =>
        this.host.querySelector('[role="alert"]')?.scrollIntoView?.({ block: 'nearest' }),
      );
    });
    // Saving can take away what was pressed: the keyboard goes on from the panel.
    let saving = false;
    effect(() => {
      const now = !!this.view().busy;
      if (saving && !now) {
        this.later(() => {
          if (document.activeElement === document.body) this.focus('.panel', true);
        });
      }
      saving = now;
    });
  }

  protected is(control: string): boolean {
    return this.view().busy === control;
  }

  protected pressSlot(slot: Slot, taken: boolean, event: MouseEvent): void {
    const moving = this.view().card?.moving;
    this.slot.emit(slot);
    // On a phone the panel is out of sight. With the keyboard (no click count),
    // a player's actions are a long way from the pitch.
    if (!moving && (onPhone() || (taken && event.detail === 0))) this.showPanel();
  }

  /** A row's block opens at the top of the panel, which may be far above it. */
  protected pressRow(id: string): void {
    this.pick.emit(id);
    this.showPanel();
  }

  protected pressMove(): void {
    this.startMove.emit();
    this.later(() => {
      this.focus('[data-cancel]', true);
      if (onPhone()) this.host.querySelector('.pitch')?.scrollIntoView?.({ block: 'start' });
    });
  }

  protected pressCancel(): void {
    this.stopMove.emit();
    this.later(() => this.focus('[data-move]'));
  }

  protected pressRemove(): void {
    const card = this.view().card;
    const asks = card?.slot && !card.confirming;
    this.removeSaved.emit();
    // The question starts on the safe answer.
    if (asks) this.later(() => this.focus('[data-keep]'));
  }

  protected pressKeep(): void {
    this.keepSaved.emit();
    this.later(() => this.focus('[data-remove]'));
  }

  protected pressRetry(): void {
    this.retrySuggestions.emit();
    this.later(() => this.focus('.panel', true));
  }

  private showPanel(): void {
    this.later(() => {
      // The block if one is open. (One selector for both would find the panel first.)
      const target =
        this.host.querySelector<HTMLElement>('.chosen') ??
        this.host.querySelector<HTMLElement>('.panel');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: onPhone() ? 'start' : 'nearest' });
    });
  }

  private focus(selector: string, preventScroll = false): void {
    this.host.querySelector<HTMLElement>(selector)?.focus({ preventScroll });
  }

  /** After the page has drawn what the press changed. */
  private later(act: () => void): void {
    afterNextRender(act, { injector: this.injector });
  }
}
