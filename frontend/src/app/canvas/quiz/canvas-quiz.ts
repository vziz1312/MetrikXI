// features/Quiz as drawn, for the design build only: question 2 of 5 and the
// artboard's button. ?pick= is the picked card, 0 to 3, as in its script.
import { Component, computed, input } from '@angular/core';
import { CHOICES } from '../../talent/quiz/quiz-model';
import { QuizView } from '../../talent/quiz/quiz-view';

@Component({
  selector: 'mx-canvas-quiz',
  imports: [QuizView],
  // The artboard's frame is at least this tall (less the header and main's padding).
  styles: ':host { display: flex; flex-direction: column; gap: 28px; min-height: 921px; }',
  template: `<mx-quiz-view
    [picked]="picked()"
    [progress]="{ current: 2, total: 5 }"
    saveLabel="Next question"
  />`,
})
export class CanvasQuiz {
  readonly pick = input<string>();

  protected readonly picked = computed(() => CHOICES[Number(this.pick() ?? 1)].id);
}
