import { Component, computed, input, model } from '@angular/core';
import { SimilarPlayer } from '../../pro/pro-api';
import { CENTRE_SIZE, PLAYER_SIZE, SMALLEST_PLAYER_PX, orbitPosition } from './orbit-layout';

/**
 * The picture: the chosen player with the closest players around them.
 * It repeats the ranked list, so screen readers are told to skip it.
 */
@Component({
  selector: 'mx-orbit-stage',
  styleUrl: './orbit-stage.scss',
  template: `
    <div
      class="stage"
      aria-hidden="true"
      [style.--centre-size]="centreSize"
      [style.--player-size]="playerSize"
      [style.--player-min]="playerMin"
    >
      <div class="rings" [class.paused]="paused()">
        <span class="ring ring--inner"></span>
        <span class="ring ring--middle"></span>
        <span class="ring ring--outer"></span>
      </div>
      <div class="centre" [style.--longest-word]="longestWord()">{{ name() }}</div>
      @for (player of players(); track player.player_id) {
        <span
          class="player"
          [style.left.%]="position(player.rank).x"
          [style.top.%]="position(player.rank).y"
          [style.animation-delay.ms]="player.rank * 40"
          >{{ player.rank }}</span
        >
      }
    </div>
    <p class="caption">Closer means a higher rank. The spacing doesn't show how big the gap is.</p>
    <button type="button" class="mx-button pause" (click)="paused.set(!paused())">
      {{ paused() ? 'Play rings' : 'Pause rings' }}
    </button>
  `,
})
export class OrbitStage {
  readonly name = input.required<string>();
  readonly players = input.required<SimilarPlayer[]>();
  // Owned by the page, so a pause survives reloading the list.
  readonly paused = model(false);

  protected readonly position = orbitPosition;
  // Long words get smaller type, so they are not broken in the middle.
  protected readonly longestWord = computed(() =>
    Math.max(
      ...this.name()
        .split(/[s-]+/)
        .map((word) => word.length),
    ),
  );
  // cqw is 1% of the stage's width.
  protected readonly centreSize = `${CENTRE_SIZE}cqw`;
  protected readonly playerSize = `${PLAYER_SIZE}cqw`;
  protected readonly playerMin = `${SMALLEST_PLAYER_PX}px`;
}
