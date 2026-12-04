import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiStatus } from '../../shared/api-status/api-status';

@Component({
  selector: 'mx-home',
  imports: [ApiStatus, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly paused = signal(false);

  protected readonly calls = [
    'Find the creator',
    'Spot the finisher',
    'Run the face-off',
    'Build your shadow XI',
    'Get discovered',
  ];

  protected togglePause(): void {
    this.paused.update((paused) => !paused);
  }
}
