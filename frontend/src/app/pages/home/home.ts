import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';

@Component({
  selector: 'mx-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly session = inject(AuthSession);
  protected readonly paused = signal(false);

  /** Whether the person signed in plays. Players get My profile, everyone else Talents. */
  protected readonly isPlayer = computed(() => this.session.user()?.role === 'player');

  protected readonly calls = [
    'Find the creator',
    'Spot the finisher',
    'Run the face-off',
    'Build your shadow XI',
    'Get discovered',
  ];

  constructor() {
    // Home waits for the answer before drawing its entry points, so a signed-in
    // person never sees the sign-up doors flash by.
    void this.session.ensureLoaded();
  }

  protected togglePause(): void {
    this.paused.update((paused) => !paused);
  }
}
