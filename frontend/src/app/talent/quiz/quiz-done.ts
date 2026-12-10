import { Component, computed, input, output } from '@angular/core';
import { POSITION_NAMES, shortCode } from '../talent-labels';
import { OwnProfile, QuizAnswer } from '../talent-types';
import { CHOICES } from './quiz-model';

/**
 * After the answer is saved. No artboard draws this. It suggests positions;
 * nothing is set until the player taps one.
 */
@Component({
  selector: 'mx-quiz-done',
  styleUrl: './quiz-done.scss',
  template: `
    <div class="quiz">
      <div class="intro">
        <div class="eyebrow">Pick your side · talent</div>
        <h1 tabindex="-1">
          You picked <span>{{ choice().title.toLowerCase() }}.</span>
        </h1>
        <p>Tap the position you play. Nothing changes on your profile until you do.</p>
      </div>

      <section class="card">
        <div class="eyebrow">Positions to choose from</div>
        <div class="chips" role="group" aria-label="Positions to choose from">
          @for (code of choice().positions; track code) {
            <button
              type="button"
              class="chip"
              [attr.aria-label]="names[code]"
              [attr.aria-pressed]="profile()?.position === code"
              [disabled]="busy()"
              (click)="choose.emit(code)"
            >
              {{ shortCode(code) }}
            </button>
          }
        </div>
        @if (profile()?.position; as position) {
          <p class="hint">Your profile says: {{ names[position] }}.</p>
        }
        @if (profile()?.status === 'published') {
          <p class="hint">Your profile is public, so a new position shows at once.</p>
        }
      </section>

      @if (problem()) {
        <p class="error" role="alert">{{ problem() }}</p>
      }

      <div class="buttons">
        <button
          type="button"
          class="button button--outline"
          [disabled]="busy()"
          (click)="change.emit()"
        >
          Change answer
        </button>
        <button
          type="button"
          class="button button--outline"
          [disabled]="busy()"
          (click)="later.emit()"
        >
          Not now
        </button>
      </div>
    </div>
  `,
})
export class QuizDone {
  readonly answer = input.required<QuizAnswer>();
  readonly profile = input<OwnProfile | null>(null);
  readonly busy = input(false);
  readonly problem = input('');

  readonly choose = output<string>();
  readonly change = output<void>();
  readonly later = output<void>();

  protected readonly names = POSITION_NAMES;
  protected readonly shortCode = shortCode;
  protected readonly choice = computed(() => CHOICES.find((c) => c.id === this.answer())!);
}
