import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MOST_PLAYERS, ShadowXiStore } from '../../pro/shadow-xi-store';

/**
 * "Add to Shadow XI" for one Pro database player. It always adds to Unplaced:
 * the slot is chosen on the Shadow XI page, never guessed here. Do not put it
 * inside a link.
 */
@Component({
  selector: 'mx-add-to-xi',
  imports: [RouterLink],
  styleUrl: './add-to-xi.scss',
  templateUrl: './add-to-xi.html',
})
export class AddToXi {
  readonly playerId = input.required<number>();
  /** Said by screen readers, to tell the buttons in a list apart. */
  readonly name = input.required<string>();

  private readonly store = inject(ShadowXiStore);
  private readonly injector = inject(Injector);
  private readonly link = viewChild<ElementRef<HTMLElement>>('link');

  protected readonly most = MOST_PLAYERS;

  protected readonly state = computed(() => {
    if (this.store.locked()) return 'locked';
    if (this.store.playerIds().includes(this.playerId())) return 'on';
    return this.store.playerIds().length >= MOST_PLAYERS ? 'full' : 'add';
  });

  /** On the board in memory, but the browser would not store it. Said in the
   * link itself, so that a row does not grow. */
  protected readonly unsaved = computed(
    () => this.state() === 'on' && this.store.problem() === 'not-saving',
  );

  /** What pressing the button did. Forgotten when the player changes. */
  protected readonly said = linkedSignal(() => {
    this.playerId();
    return '';
  });

  protected add(): void {
    const result = this.store.add(this.playerId());
    this.said.set(
      {
        added: `Added ${this.name()} to your Shadow XI, in Unplaced.`,
        already: `${this.name()} is already on your Shadow XI.`,
        full: 'Your Shadow XI is full.',
        locked: 'Your Shadow XI is locked.',
        invalid: `${this.name()} could not be added.`,
      }[result],
    );
    // The button has turned into a link: keep keyboard focus on it.
    afterNextRender(() => this.link()?.nativeElement.focus(), { injector: this.injector });
  }
}
