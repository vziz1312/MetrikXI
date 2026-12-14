// features/Main-TalentTwins with the artboard's own words, for the design build
// only. Every person and number here is invented, as in the artboard. The ages
// under 18 and the "Coach endorsed" and "Crossing" chips are drawn, and never
// come from the API.
import { Component } from '@angular/core';
import { SaveState, ShadowSaves } from '../../talent/shadow-xi/shadow-saves';
import { summaryOf } from '../../talent/twins/twins-model';
import { TwinRow, TwinsView, TwinsViewModel } from '../../talent/twins/twins-view';

const row = (
  initials: string,
  name: string,
  line: string,
  tags: string[],
  similarity: number,
): TwinRow => ({ id: initials, initials, name, line, tags, compared: '', similarity });

const VIEW: TwinsViewModel = {
  player: {
    initials: 'AT',
    name: 'Amine Trabelsi',
    line: 'Left winger · left foot · 19 · Sfax',
    skills: [
      { label: 'PACE', value: 86 },
      { label: 'DRIBBLING', value: 88 },
      { label: 'PASSING', value: 74 },
      { label: 'FINISHING', value: 71 },
      { label: 'PHYSICAL', value: 63 },
    ],
    chips: [
      { label: 'Open to trials', main: true },
      { label: 'Coach endorsed', main: false },
      { label: '2 clips', main: false },
    ],
  },
  summary: summaryOf(4, 94),
  filters: { same_region: false, age_near: false, has_clip: false },
  rows: [
    row('ZH', 'Ziad H.', 'LW · left foot · 17 · Tunis', ['Pace', 'Dribbling', 'Left foot'], 94),
    row('KD', 'Karim D.', 'LW · left foot · 19 · Gabès', ['Dribbling', 'Passing'], 89),
    row('RS', 'Rami S.', 'RW · both feet · 16 · Kairouan', ['Pace', 'Finishing'], 85),
    row('NA', 'Nour A.', 'LWB · left foot · 18 · Bizerte', ['Pace', 'Crossing'], 81),
  ],
  message: '',
  capped: '',
};

// The Save buttons as drawn: no one saved, and nothing is read or sent.
const UNSAVED: SaveState = {
  saved: false,
  asking: false,
  busy: false,
  blocked: false,
  problem: '',
};
const DRAWN_SAVES: Pick<ShadowSaves, 'state' | 'readProblem' | 'press'> = {
  state: () => UNSAVED,
  readProblem: (() => '') as ShadowSaves['readProblem'],
  press: () => undefined,
};

@Component({
  selector: 'mx-canvas-twins',
  imports: [TwinsView],
  providers: [{ provide: ShadowSaves, useValue: DRAWN_SAVES }],
  // The artboard's frame is at least this tall (less the header and main's padding).
  styles: ':host { display: flex; flex-direction: column; gap: 28px; min-height: 971px; }',
  template: '<mx-twins-view [view]="view" drawn />',
})
export class CanvasTwins {
  protected readonly view = VIEW;
}
