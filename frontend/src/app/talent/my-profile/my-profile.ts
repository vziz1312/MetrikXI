import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { COUNTRIES } from '../countries';
import { ProfileView, ProfileViewModel } from '../profile-view/profile-view';
import { TalentApi } from '../talent-api';
import { POSITION_NAMES, SKILLS, footLabel, initials, nameLines, safeClip } from '../talent-labels';
import { OwnProfile } from '../talent-types';

/**
 * The signed-in player's own profile, drawn as core/TalentProfile. It reads
 * /talents/me only: that works for a draft and with the public link off.
 */
@Component({
  selector: 'mx-my-profile',
  imports: [MatchdayCard, ProfileView, RouterLink],
  styleUrl: './my-profile.scss',
  template: `
    @if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (answer.error()) {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    } @else if (view(); as model) {
      <mx-profile-view [view]="model">
        <a actions class="button mx-pill-link" routerLink="/open-talent/profile/edit"
          >Edit profile</a
        >
      </mx-profile-view>
    } @else {
      <section class="none">
        <div class="eyebrow">Talent · self-reported</div>
        <h1>No profile <span>yet.</span></h1>
        <p>Build it in a few steps. Only you can see it until you publish.</p>
        <a class="button mx-pill-link" routerLink="/open-talent/profile/edit">Build your profile</a>
      </section>
    }
  `,
})
export class MyProfile {
  private readonly api = inject(TalentApi);

  protected readonly answer = rxResource({ stream: () => this.api.mine() });

  protected readonly view = computed(() => {
    if (this.answer.error()) return null;
    const profile = this.answer.value();
    return profile ? viewOf(profile) : null;
  });
}

export function viewOf(profile: OwnProfile): ProfileViewModel {
  const country = COUNTRIES.find(([code]) => code === profile.country)?.[1];
  const clips = profile.clips.map(safeClip).filter((clip) => clip !== null);
  return {
    eyebrow: 'Talent · self-reported',
    initials: initials(profile.display_name),
    name: profile.display_name ? nameLines(profile.display_name) : { first: '', last: 'No name.' },
    position: profile.position ? POSITION_NAMES[profile.position] : null,
    facts: [
      profile.strong_foot ? footLabel(profile.strong_foot) : null,
      String(profile.age),
      profile.height_cm ? `${profile.height_cm} cm` : null,
      // The artboard draws one place. The country is used only when there is no city.
      profile.city ?? country ?? null,
      profile.current_club,
    ].filter((fact) => fact !== null),
    badges: [
      ...(profile.status === 'draft' ? ['Draft: only you can see this'] : []),
      ...(profile.signal.open_to_trials ? ['Open to trials'] : []),
    ],
    clips: clips.map((clip, index) => ({
      url: clip.url,
      label: `${index ? `Clip ${index + 1}` : 'Main highlight clip'}, opens ${clip.site} in a new tab`,
    })),
    skills: SKILLS.map((skill) => ({
      label: skill.toUpperCase(),
      value: profile[skill],
    })),
    skillsNote: 'Self-rated',
  };
}
