import { Component, ElementRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';
import { OwnProfile, ProfilePatch, QuizAnswer } from '../talent-types';
import { QuizDone } from './quiz-done';
import { QuizView } from './quiz-view';

const FAILED = 'That did not work. Try again in a moment.';

/**
 * The page at /open-talent/profile/quiz. The answer is private to the player.
 * Saving it changes nothing on the profile: only tapping a position does.
 */
@Component({
  selector: 'mx-quiz-page',
  imports: [MatchdayCard, QuizDone, QuizView],
  styles: ':host { display: contents; }',
  template: `
    @if (state() === 'loading') {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (state() === 'error') {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="load()" />
      </div>
    } @else if (!asking() && saved(); as answer) {
      <mx-quiz-done
        [answer]="answer"
        [profile]="profile()"
        [busy]="busy()"
        [problem]="problem()"
        (choose)="choose($event)"
        (change)="change()"
        (later)="toPosition()"
      />
    } @else {
      <mx-quiz-view
        [picked]="picked()"
        [busy]="busy()"
        [problem]="problem()"
        (pick)="picked.set($event)"
        (back)="toProfile()"
        (skip)="toPosition()"
        (save)="save()"
      />
    }
  `,
})
export class QuizPage {
  private readonly api = inject(TalentApi);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly profile = signal<OwnProfile | null>(null);
  protected readonly saved = signal<QuizAnswer | null>(null);
  protected readonly picked = signal<QuizAnswer | null>(null);
  /** The question is open again, to change a saved answer. */
  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  constructor() {
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    forkJoin({ profile: this.api.mine(), answers: this.api.quiz() }).subscribe({
      next: ({ profile, answers }) => {
        this.profile.set(profile);
        this.saved.set(answers.alive ?? null);
        this.picked.set(answers.alive ?? null);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected save(): Promise<void> {
    const answer = this.picked();
    if (!answer) return Promise.resolve();
    return this.attempt(async () => {
      const answers = await firstValueFrom(this.api.saveQuiz({ alive: answer }));
      this.saved.set(answers.alive ?? null);
      this.asking.set(false);
      this.focusHeading();
    });
  }

  protected choose(code: string): Promise<void> {
    return this.attempt(async () => {
      const profile = this.profile();
      if (profile?.position !== code) {
        const changes: ProfilePatch = { position: code };
        const others = profile?.secondary_positions ?? [];
        // The new main position cannot also be one of the others.
        if (others.includes(code)) {
          changes.secondary_positions = others.filter((other) => other !== code);
        }
        // With no profile yet, this starts a draft.
        this.profile.set(await firstValueFrom(this.api.save(changes)));
      }
      await this.toPosition();
    });
  }

  protected change(): void {
    this.problem.set('');
    this.picked.set(this.saved());
    this.asking.set(true);
    this.focusHeading();
  }

  protected async toProfile(): Promise<void> {
    await this.router.navigate(['/open-talent/profile']);
  }

  protected async toPosition(): Promise<void> {
    await this.router.navigate(['/open-talent/profile/edit'], {
      queryParams: { step: 'position' },
    });
  }

  // Keyboard and screen reader users start again at the new heading.
  private focusHeading(): void {
    setTimeout(() => this.host.nativeElement.querySelector('h1')?.focus());
  }

  private async attempt(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      await action();
    } catch (error) {
      const found = talentProblem(error);
      this.problem.set(
        found.kind === 'limited'
          ? 'Too many attempts. Try again later.'
          : found.kind === 'invalid'
            ? found.items[0]?.message || FAILED
            : FAILED,
      );
    } finally {
      this.busy.set(false);
    }
  }
}
