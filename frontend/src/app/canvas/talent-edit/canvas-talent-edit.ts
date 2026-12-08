// core/TalentEdit with the artboard's own words, for the design build only.
// Every person and number here is invented, as in the artboard.
import { Component, signal } from '@angular/core';
import { Draft, draftFrom } from '../../talent/profile-editor/editor-draft';
import { EditorView, StepLink } from '../../talent/profile-editor/editor-view';

@Component({
  selector: 'mx-canvas-talent-edit',
  imports: [EditorView],
  // The artboard's frame is at least this tall (less the header).
  styles:
    ':host { display: block; min-height: 1071px; } :host ::ng-deep mx-editor-view { display: flex; flex-direction: column; gap: 28px; }',
  template: ` <mx-editor-view step="position" [steps]="steps" [percent]="45" [(draft)]="draft" /> `,
})
export class CanvasTalentEdit {
  // Six steps as drawn: the real editor has no Signal step yet.
  protected readonly steps: StepLink[] = [
    'Basics',
    'Position',
    'Skills',
    'Highlights',
    'Signal',
    'Review',
  ].map((label) => ({ key: label.toLowerCase(), label, done: label === 'Basics' }));

  protected readonly draft = signal<Draft>({
    ...draftFrom(null),
    position: 'LW',
    second: 'RW',
    strong_foot: 'left',
    height_cm: '176',
    current_club: 'AS Sfax U21',
  });
}
