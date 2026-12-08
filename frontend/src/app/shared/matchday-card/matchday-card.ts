import { Component, booleanAttribute, computed, input, output } from '@angular/core';

/**
 * The match-day states of features/Offside. Some sentences are not the drawn
 * ones, and "error" is not drawn at all: see design/APPROVED-DIFFERENCES.md.
 */
export const MATCHDAY = {
  loading: {
    label: 'Loading',
    title: 'Half-time…',
    line: 'Grabbing it from the dressing room.',
  },
  verification: {
    label: 'Verification',
    title: 'VAR check.',
    line: 'We are reviewing your account.',
  },
  empty: {
    label: 'Empty search',
    title: 'Empty pitch.',
    line: 'No one fits yet. Widen the age or the area.',
  },
  published: {
    label: 'Profile published',
    title: 'Goal!',
    line: 'Your profile is live. Scouts can now find you.',
  },
  banned: {
    label: 'Account banned',
    title: 'Red card.',
    line: 'This account broke the rules and is off the pitch.',
  },
  ended: {
    label: 'Session ended',
    title: 'Final whistle.',
    line: 'You were logged out to keep your account safe. Log in to play on.',
  },
  error: {
    label: 'Error',
    title: 'Injury break.',
    line: 'We could not load this page. Try again in a moment.',
  },
} as const;

export type Matchday = keyof typeof MATCHDAY;

@Component({
  selector: 'mx-matchday-card',
  styleUrl: './matchday-card.scss',
  template: `
    <section class="card" [attr.role]="role()">
      <div class="label">{{ state().label }}</div>
      @if (heading()) {
        <h1 class="title">{{ state().title }}</h1>
      } @else {
        <div class="title" [class.title--coral]="kind() === 'published'">{{ state().title }}</div>
      }
      <p class="line">{{ state().line }}</p>
      @if (kind() === 'error') {
        <button type="button" class="retry" (click)="retry.emit()">Try again</button>
      }
    </section>
  `,
})
export class MatchdayCard {
  readonly kind = input.required<Matchday>();
  /** When the card is all there is on the page, its title is the page's heading. */
  readonly heading = input(false, { transform: booleanAttribute });
  /** "Try again", on the error card only. */
  readonly retry = output<void>();

  protected readonly state = computed(() => MATCHDAY[this.kind()]);
  /** Screen readers are told about the states that appear by themselves. */
  protected readonly role = computed(() => {
    if (this.kind() === 'error') return 'alert';
    return this.kind() === 'loading' ? 'status' : null;
  });
}
