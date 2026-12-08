import { Component } from '@angular/core';
import { NotFound } from '../../pages/not-found/not-found';
import { Matchday, MatchdayCard } from '../../shared/matchday-card/matchday-card';

/**
 * The whole of features/Offside: the page, then the strip that shows the six
 * match-day states side by side. The strip is a drawing of the states, not part
 * of the real not-found page, so only the design build opens this.
 */
@Component({
  selector: 'mx-canvas-offside',
  imports: [MatchdayCard, NotFound],
  styleUrl: './canvas-offside.scss',
  template: `
    <mx-not-found [search]="true" />
    <div class="heading">
      <h2>Match-day states</h2>
      <span>The same football voice on every screen</span>
    </div>
    <div class="mx-state-row">
      @for (kind of states; track kind) {
        <mx-matchday-card [kind]="kind" />
      }
    </div>
  `,
})
export class CanvasOffside {
  protected readonly states: Matchday[] = [
    'loading',
    'verification',
    'empty',
    'published',
    'banned',
    'ended',
  ];
}
