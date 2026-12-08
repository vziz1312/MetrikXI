import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { profileModel } from '../profile-model';
import { ProfileView } from '../profile-view/profile-view';
import { TalentApi } from '../talent-api';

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
    return profile ? profileModel(profile) : null;
  });
}
