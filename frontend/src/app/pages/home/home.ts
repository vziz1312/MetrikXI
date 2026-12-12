import { Component, booleanAttribute, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';

/**
 * core/Home. Some sentences are not the drawn ones and some pieces are hidden
 * until their features exist: see design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly session = inject(AuthSession);

  /** Set by the design build only: draw the hidden pieces, to compare with the artboard. */
  readonly drawn = input(false, { transform: booleanAttribute });

  /** Who the buttons are for. null until the API has answered, so nothing swaps places. */
  protected readonly viewer = computed(() => {
    if (!this.session.ready()) return null;
    const user = this.session.user();
    if (!user) return 'visitor';
    return user.role === 'player' ? 'player' : 'member';
  });

  protected readonly steps = [
    {
      title: 'Build your profile',
      line: 'Position, foot, skills and highlight links, all in one place.',
    },
    { title: 'Go live', line: 'Scouts filter by what they need and your profile shows up.' },
    { title: 'Get the call', line: 'Accept a request, then choose what to share.' },
  ];

  // Hidden for now. Each card comes back when its feature works.
  protected readonly features = [
    { tag: 'Share', title: 'Trial card', line: 'A story image with a QR code to your profile.' },
    {
      tag: 'Weekly',
      title: 'Matchday challenge',
      line: 'One drill, one clip, a fair shot for everyone.',
    },
    { tag: 'Trust', title: 'Coach’s word', line: 'Your coach vouches for you in one minute.' },
    { tag: 'Status', title: 'Your signal', line: 'Tell scouts if you are open to trials.' },
  ];

  constructor() {
    void this.session.ensureLoaded();
  }
}
