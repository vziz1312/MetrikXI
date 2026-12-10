import { Component, input, output } from '@angular/core';
import { QuizAnswer } from '../talent-types';
import { CHOICES } from './quiz-model';

/**
 * features/Quiz. It shows and asks; QuizPage does the work. The artboard draws
 * question 2 of 5. There is only one question, so the real page passes no
 * progress and has its own word on the last button.
 */
@Component({
  selector: 'mx-quiz-view',
  styleUrl: './quiz-view.scss',
  templateUrl: './quiz-view.html',
})
export class QuizView {
  readonly picked = input.required<QuizAnswer | null>();
  readonly progress = input<{ current: number; total: number } | null>(null);
  readonly saveLabel = input('Save answer');
  readonly busy = input(false);
  readonly problem = input('');

  readonly pick = output<QuizAnswer>();
  readonly back = output<void>();
  readonly skip = output<void>();
  readonly save = output<void>();

  protected readonly choices = CHOICES;

  /** One bar for each question; the first `current` are filled. */
  protected bars(total: number): number[] {
    return Array.from({ length: total }, (_, index) => index);
  }
}
