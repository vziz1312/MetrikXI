import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { TalentApi } from '../talent-api';
import { initials, shortCode } from '../talent-labels';
import { talentProblem } from '../talent-problem';
import { OwnProfile, PlayArea, SignalStatus } from '../talent-types';
import {
  STATUS_LABELS,
  areaChoices,
  monthPassed,
  monthText,
  monthValue,
  ownRegion,
  statusChoices,
} from './signal-model';
import { SignalView, SignalViewModel } from './signal-view';

const NOT_A_MONTH = 'Enter a month like January 2027.';
const FAILED = 'That did not work. Try again in a moment.';

interface Draft {
  status: SignalStatus | null;
  areas: PlayArea[];
  month: string;
  club: string;
}

function draftFrom(profile: OwnProfile | null): Draft {
  const saved = profile?.signal;
  const month = saved?.available_from ?? null;
  return {
    status: saved?.status ?? null,
    areas: ownRegion(saved?.play_areas ?? [], profile?.country ?? null),
    // A passed month opens as an empty box: the API would refuse it on any save.
    month: monthPassed(month) ? '' : monthText(month),
    club: profile?.current_club ?? '',
  };
}

const signalPart = (draft: Draft) =>
  JSON.stringify([draft.status, [...draft.areas].sort(), draft.month.trim()]);

/**
 * The page at /open-talent/profile/signal, step 5 of the editor. Back and Next
 * save what changed; if the API refuses, the page stays with the reason.
 */
@Component({
  selector: 'mx-signal-page',
  imports: [MatchdayCard, SignalView],
  styles: ':host { display: contents; }',
  template: `
    @if (state() === 'loading') {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (state() === 'error') {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="load()" />
      </div>
    } @else {
      <mx-signal-view
        [view]="view()"
        [errors]="errors()"
        [problem]="problem()"
        [busy]="busy()"
        (pick)="set({ status: $event })"
        (toggleArea)="toggle($event)"
        (month)="set({ month: $event })"
        (club)="set({ club: $event })"
        (leave)="leave($event)"
      />
    }
  `,
})
export class SignalPage {
  private readonly api = inject(TalentApi);
  private readonly router = inject(Router);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly profile = signal<OwnProfile | null>(null);
  private readonly draft = signal<Draft>(draftFrom(null));
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly problem = signal('');
  protected readonly busy = signal(false);

  protected readonly view = computed<SignalViewModel>(() => {
    const profile = this.profile();
    const draft = this.draft();
    const place = { city: profile?.city ?? null, country: profile?.country ?? null };
    const saved = profile?.signal.available_from ?? null;
    return {
      choices: statusChoices(place.country),
      status: draft.status,
      areas: areaChoices(place).map((area) => ({ ...area, on: draft.areas.includes(area.value) })),
      month: draft.month,
      monthNote: monthPassed(saved)
        ? `${monthText(saved)} has passed. Choose a new month or leave it empty.`
        : '',
      club: draft.club,
      initials: initials(profile?.display_name ?? null),
      name: profile?.display_name ?? 'No name.',
      line: [profile?.position && shortCode(profile.position), profile?.age, profile?.city]
        .filter(Boolean)
        .join(' · '),
      badge: draft.status && STATUS_LABELS[draft.status],
    };
  });

  constructor() {
    this.load();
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

  protected set(change: Partial<Draft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected toggle(area: PlayArea): void {
    const areas = this.draft().areas;
    this.set({
      areas: areas.includes(area) ? areas.filter((other) => other !== area) : [...areas, area],
    });
  }

  protected async leave(to: 'back' | 'next'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.errors.set({});
    this.problem.set('');
    try {
      if (!(await this.save())) return;
      const step = to === 'back' ? 'highlights' : 'review';
      await this.router.navigate(['/open-talent/profile/edit'], { queryParams: { step } });
    } catch (error) {
      this.show(error);
    } finally {
      this.busy.set(false);
    }
  }

  /** False if a box holds something that cannot be sent. */
  private async save(): Promise<boolean> {
    const draft = this.draft();
    const before = draftFrom(this.profile());
    const club = draft.club.trim();
    const clubChanged = club !== before.club;
    const signalChanged = signalPart(draft) !== signalPart(before);
    if (!clubChanged && !signalChanged) return true;

    const month = monthValue(draft.month);
    if (signalChanged && month === undefined) {
      this.errors.set({ available_from: NOT_A_MONTH });
      return false;
    }
    // The club is a profile field. A signal belongs to a profile, so an empty
    // change starts one.
    if (clubChanged || !this.profile()) {
      const changes = clubChanged ? { current_club: club || null } : {};
      this.profile.set(await firstValueFrom(this.api.save(changes)));
    }
    if (signalChanged) {
      const saved = await firstValueFrom(
        this.api.saveSignal({
          status: draft.status,
          play_areas: draft.areas,
          available_from: month ?? null,
        }),
      );
      this.profile.update((profile) => profile && { ...profile, signal: saved });
    }
    return true;
  }

  private show(error: unknown): void {
    const found = talentProblem(error);
    if (found.kind === 'invalid') {
      this.errors.set(Object.fromEntries(found.items.map((item) => [item.field, item.message])));
    } else if (found.kind === 'limited') {
      this.problem.set('Too many attempts. Try again later.');
    } else {
      this.problem.set(FAILED);
    }
  }
}
