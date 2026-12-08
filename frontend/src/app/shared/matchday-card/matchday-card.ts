import { Component, computed, input } from '@angular/core';

/**
 * The match-day states of features/Offside, in the artboard's words. Step 10
 * puts them on screen and compares them with the artboard. Some lines name
 * features that do not exist yet: those states are not to be shown before then.
 */
export const MATCHDAY = {
  loading: {
    label: 'Loading',
    title: 'Half-time…',
    line: 'Grabbing your profile from the dressing room.',
  },
  verification: {
    label: 'Verification',
    title: 'VAR check.',
    line: 'We are reviewing your coach endorsement. Usually under a day.',
  },
  empty: {
    label: 'Empty search',
    title: 'Empty pitch.',
    line: 'No one fits yet. Widen the age or the area, or save this as a radar.',
  },
  published: {
    label: 'Profile published',
    title: 'Goal!',
    line: 'Your profile is live. Share your trial card to get the first views.',
  },
  banned: {
    label: 'Account banned',
    title: 'Red card.',
    line: 'This account broke the rules on fake profiles and is off the pitch.',
  },
  ended: {
    label: 'Session ended',
    title: 'Final whistle.',
    line: 'You were logged out to keep your account safe. Log in to play on.',
  },
} as const;

export type Matchday = keyof typeof MATCHDAY;

@Component({
  selector: 'mx-matchday-card',
  styleUrl: './matchday-card.scss',
  template: `
    <section class="card">
      <div class="label">{{ state().label }}</div>
      <div class="title" [class.title--coral]="kind() === 'published'">{{ state().title }}</div>
      <p class="line">{{ state().line }}</p>
    </section>
  `,
})
export class MatchdayCard {
  readonly kind = input.required<Matchday>();
  protected readonly state = computed(() => MATCHDAY[this.kind()]);
}
