import { Component, ElementRef, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthSession } from '../../auth/auth-session';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { TalentApi } from '../talent-api';
import { completeness } from '../talent-labels';
import { talentProblem } from '../talent-problem';
import { OwnProfile } from '../talent-types';
import { Draft, STEPS, StepKey, clipChange, draftFrom, isDone, patchFor } from './editor-draft';
import { EditorView, Gates } from './editor-view';

const NEEDED = 'Needed before you can publish.';
const FAILED = 'That did not work. Try again in a moment.';

/**
 * The editor at /open-talent/profile/edit. Leaving a step saves what changed on
 * it; if the API refuses, the step stays open with the reason by the field.
 */
@Component({
  selector: 'mx-profile-editor',
  imports: [EditorView, MatchdayCard],
  styles: ':host { display: contents; }',
  template: `
    @if (state() === 'loading') {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (state() === 'error') {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="load()" />
      </div>
    } @else {
      <mx-editor-view
        [step]="step()"
        [steps]="steps()"
        [percent]="percent()"
        [(draft)]="draft"
        [profile]="profile()"
        [errors]="errors()"
        [problem]="problem()"
        [gates]="gates()"
        [busy]="busy()"
        [justPublished]="justPublished()"
        [emailSent]="emailSent()"
        (leave)="leave($event)"
        (publish)="publish()"
        (unpublish)="unpublish()"
        (publicLink)="setPublicLink($event)"
        (resend)="resend()"
      />
    }
  `,
})
export class ProfileEditor {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** ?step= in the address. */
  readonly stepParam = input<string | undefined>(undefined, { alias: 'step' });
  protected readonly step = computed<StepKey>(
    () => STEPS.find(([key]) => key === this.stepParam())?.[0] ?? 'basics',
  );

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly profile = signal<OwnProfile | null>(null);
  protected readonly draft = signal<Draft>(draftFrom(null));
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly gates = signal<Gates>({});
  protected readonly justPublished = signal(false);
  protected readonly emailSent = signal('');
  private readonly refused = signal<Record<string, string>>({});

  /** What the API refused, and the fields it still wants before publishing. */
  protected readonly errors = computed(() => {
    const wanted = this.gates().missing?.fields ?? [];
    const still = this.profile()?.missing ?? wanted;
    const needed = wanted.filter((field) => still.includes(field)).map((field) => [field, NEEDED]);
    return { ...Object.fromEntries(needed), ...this.refused() };
  });

  protected readonly steps = computed(() =>
    STEPS.map(([key, label]) => ({ key, label, done: isDone(key, this.draft(), this.profile()) })),
  );
  protected readonly percent = computed(() => completeness(this.profile()));

  constructor() {
    this.load();
    effect(() => {
      if (this.step() === 'signal') {
        void this.router.navigate(['/open-talent/profile/signal'], { replaceUrl: true });
      }
    });
  }

  protected load(): void {
    this.state.set('loading');
    this.api.mine().subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.draft.set(draftFrom(profile));
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected async leave(target: StepKey | 'back' | 'next' | 'quiz'): Promise<void> {
    if (this.busy()) return;
    const from = this.step();
    if (!(await this.attempt(() => this.save(from)))) return;

    const at = STEPS.findIndex(([key]) => key === from);
    const to =
      target === 'back' ? STEPS[at - 1]?.[0] : target === 'next' ? STEPS[at + 1]?.[0] : target;
    if (to === undefined) {
      await this.router.navigate(['/open-talent/profile']);
      return;
    }
    this.justPublished.set(false);
    if (to === 'quiz') {
      await this.router.navigate(['/open-talent/profile/quiz']);
      return;
    }
    if (to === 'signal') {
      await this.router.navigate(['/open-talent/profile/signal']);
      return;
    }
    await this.router.navigate([], { queryParams: { step: to } });
    // Keyboard and screen reader users start again at the new step's heading.
    setTimeout(() => this.host.nativeElement.querySelector('h1')?.focus());
  }

  protected publish(): Promise<boolean> {
    return this.attempt(async () => {
      this.profile.set(await firstValueFrom(this.api.publish()));
      this.justPublished.set(true);
    });
  }

  protected unpublish(): Promise<boolean> {
    return this.attempt(async () => {
      this.profile.set(await firstValueFrom(this.api.unpublish()));
      this.justPublished.set(false);
    });
  }

  protected setPublicLink(on: boolean): Promise<boolean> {
    return this.attempt(async () => {
      this.profile.set(await firstValueFrom(this.api.save({ public_link: on })));
    });
  }

  protected async resend(): Promise<void> {
    try {
      this.emailSent.set(await this.session.requestVerification());
    } catch (error) {
      this.show(error);
    }
  }

  /** Runs one action. False if the API refused, with the reason on screen. */
  private async attempt(action: () => Promise<void>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.refused.set({});
    this.problem.set('');
    this.gates.update(({ missing }) => ({ missing }));
    try {
      await action();
      return true;
    } catch (error) {
      this.show(error);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async save(step: StepKey): Promise<void> {
    if (step === 'highlights') return this.saveClips();
    const patch = patchFor(step, this.draft(), this.profile());
    if (!Object.keys(patch).length) return;
    const saved = await firstValueFrom(this.api.save(patch));
    this.profile.set(saved);
    // Take back what the API made of it (spaces tidied), for the boxes just saved.
    const fresh = draftFrom(saved);
    const sent = Object.keys(patch).map((key) => (key === 'secondary_positions' ? 'second' : key));
    this.draft.update((draft) => ({
      ...draft,
      ...Object.fromEntries(sent.map((key) => [key, fresh[key as keyof Draft]])),
    }));
  }

  private async saveClips(): Promise<void> {
    const change = clipChange(this.draft(), this.profile());
    if (!change) return;
    // Clips belong to a profile: an empty change starts one.
    let profile = this.profile() ?? (await firstValueFrom(this.api.save({})));
    this.profile.set(profile);
    try {
      const clips = await firstValueFrom(this.api.saveClips(change.urls));
      profile = profile && { ...profile, clips };
    } catch (error) {
      const found = talentProblem(error);
      if (found.kind !== 'invalid') throw error;
      // The API counts the links it was sent; show each reason by its own box.
      this.refused.set(
        Object.fromEntries(
          found.items.map((item) => [
            item.index === undefined ? 'urls' : `clip${change.slots[item.index]}`,
            item.message,
          ]),
        ),
      );
      throw new Refused();
    }
    this.profile.set(profile);
    this.draft.update((draft) => ({ ...draft, clips: draftFrom(profile).clips }));
  }

  private show(error: unknown): void {
    if (error instanceof Refused) return;
    const found = talentProblem(error);
    if (found.kind === 'invalid') {
      const fields: Record<string, string> = {};
      for (const item of found.items) {
        if (item.code === 'email_not_verified') {
          this.gates.update((gates) => ({ ...gates, email: item.message }));
        } else if (item.code === 'not_adult') {
          this.gates.update((gates) => ({ ...gates, age: item.message }));
        } else if (item.code === 'missing_fields') {
          const missing = { message: item.message, fields: item.fields ?? [] };
          this.gates.update((gates) => ({ ...gates, missing }));
        } else {
          fields[item.field] = item.message;
        }
      }
      this.refused.set(fields);
    } else if (found.kind === 'limited') {
      const minutes = Math.ceil((found.retryAfterSeconds ?? 0) / 60);
      this.problem.set(
        minutes
          ? `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
          : 'Too many attempts. Try again later.',
      );
    } else if (found.kind === 'conflict') {
      this.problem.set(found.items[0]?.message || FAILED);
    } else {
      this.problem.set(FAILED);
    }
  }
}

/** The reasons are already on screen. */
class Refused extends Error {}
