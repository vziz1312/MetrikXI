// features/ShadowXI with the artboard's own words, for the design build only.
// Every person and number here is invented, as in the artboard. The ages under
// 18 are drawn, and never come from the API. ?state= shows the states the
// artboard does not draw (canvas-shadow-states.ts).
import { Component, computed, input } from '@angular/core';
import { Slot } from '../../talent/shadow-xi/pitch';
import { ShadowPlayer, ShadowView, ShadowViewModel } from '../../talent/shadow-xi/shadow-view';
import { STATES } from './canvas-shadow-states';

const player = (initials: string, name: string, line = ''): ShadowPlayer => ({
  id: initials,
  initials,
  name,
  fullName: name,
  line,
});

const placed = (slot: Slot, initials: string, name: string) => ({
  slot,
  player: player(initials, name),
});

const VIEW: ShadowViewModel = {
  formation: '4-3-3',
  filled: 9,
  averageAge: '19.8',
  leftFooted: 3,
  slots: [
    placed('GK', 'MK', 'Malek K.'),
    { slot: 'LB', player: null },
    placed('LCB', 'YG', 'Youssef G.'),
    placed('RCB', 'SB', 'Skander B.'),
    placed('RB', 'HZ', 'Hamza Z.'),
    placed('LCM', 'RM', 'Rayen M.'),
    placed('CM', 'OT', 'Omar T.'),
    placed('RCM', 'FB', 'Fedi B.'),
    placed('LW', 'AT', 'Amine T.'),
    { slot: 'ST', player: null },
    placed('RW', 'WS', 'Wael S.'),
  ],
  selected: 'LB',
  suggestions: [
    { ...player('NA', 'Nour A.', 'LB · left foot · 18 · Bizerte'), fit: 91 },
    { ...player('IB', 'Iheb B.', 'LB · left foot · 20 · Monastir'), fit: 86 },
  ],
  shortlist: [
    player('KD', 'Karim D.', 'ST · 19 · Gabès'),
    player('ZH', 'Ziad H.', 'ST · 17 · Tunis'),
    player('AM', 'Aziz M.', 'CM · 21 · Sousse'),
  ],
  fitCaption: '% is the average of three self-rated skills for this position.',
  suggesting: false,
  card: null,
  listFull: false,
  moved: 0,
  busy: null,
  problem: null,
  suggestProblem: '',
};

@Component({
  selector: 'mx-canvas-shadow-xi',
  imports: [ShadowView],
  // The artboard's frame is at least this tall (less the header and main's padding).
  styles: ':host { display: flex; flex-direction: column; gap: 28px; min-height: 1161px; }',
  template: '<mx-shadow-view [view]="view()" />',
})
export class CanvasShadowXi {
  readonly state = input<string>();

  protected readonly view = computed(() => STATES[this.state() ?? ''] ?? VIEW);
}
