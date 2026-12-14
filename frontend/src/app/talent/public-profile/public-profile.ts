import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from '../../pages/not-found/not-found';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { profileModel } from '../profile-model';
import { ProfileView } from '../profile-view/profile-view';
import { ReportProfile } from '../report-profile/report-profile';
import { ScoutVerify } from '../scout-verify/scout-verify';
import { ShadowSave } from '../shadow-xi/shadow-save';
import { ShadowSaves } from '../shadow-xi/shadow-saves';
import { ShadowSavesNote } from '../shadow-xi/shadow-saves-note';
import {
  canDiscover,
  canRequest,
  checkSession,
  unconfirmedScout,
  waitingScout,
} from '../session-check';
import { TalentApi } from '../talent-api';
import { talentProblem } from '../talent-problem';

/**
 * One published profile as someone other than its owner sees it, from the list or
 * from a shared link. The view's `actions` holds "Request contact" (verified scouts,
 * and not for "Not right now"), "Save to Shadow XI" (verified scouts and admins) and
 * the way to Talent twins. "Report profile" goes below.
 */
@Component({
  selector: 'mx-public-profile',
  imports: [
    ConfirmEmail,
    MatchdayCard,
    NotFound,
    ProfileView,
    ReportProfile,
    RouterLink,
    ScoutVerify,
    ShadowSave,
    ShadowSavesNote,
  ],
  styleUrl: './public-profile.scss',
  template: `
    @if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else if (view(); as model) {
      <mx-profile-view [view]="model">
        @if (requestable()) {
          <a actions class="request mx-pill-link" [routerLink]="['/open-talent', id(), 'request']"
            >Request contact</a
          >
        }
        @if (savable(); as player) {
          <mx-shadow-save actions [playerId]="player.id" [name]="player.name" />
        }
        <!-- On its own: a block projects into "actions" only with one element. -->
        @if (savable()) {
          <mx-shadow-saves-note actions />
        }
        @if (twins()) {
          <a actions class="twins mx-pill-link" [routerLink]="['/open-talent', id(), 'twins']"
            >Talent twins</a
          >
        }
        <mx-report-profile below [publicId]="id()" />
      </mx-profile-view>
    } @else if (problem() === 'not-found') {
      <!-- The same for every 404 (hidden, missing, unpublished), so it tells nothing about
           the profile. A scout held back for either reason gets a card, never "not found". -->
      @if (unconfirmed()) {
        <mx-confirm-email (confirmed)="answer.reload()" />
      } @else if (waiting()) {
        <mx-scout-verify (verified)="answer.reload()" />
      } @else {
        <mx-not-found />
      }
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
})
export class PublicProfile {
  private readonly api = inject(TalentApi);
  private readonly session = inject(AuthSession);

  readonly id = input.required<string>(); // from the address

  protected readonly answer = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.profile(params),
  });

  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? talentProblem(error).kind : null;
  });

  protected readonly view = computed(() => {
    if (this.answer.error()) return null;
    const profile = this.answer.value();
    return profile ? profileModel(profile) : null;
  });

  /** Hidden for "Not right now": the badge says so, and the API would refuse. */
  protected readonly requestable = computed(
    () => canRequest(this.session.user()) && this.answer.value()?.signal.status !== 'not',
  );

  /** The way to Talent twins: for those who may search, and never for a goalkeeper. */
  protected readonly twins = computed(
    () => canDiscover(this.session.user()) && this.answer.value()?.position !== 'GK',
  );

  /** Who can be saved here: nobody, for anyone who may not save. */
  protected readonly savable = computed(
    () => {
      if (!canDiscover(this.session.user()) || !this.answer.hasValue()) return null;
      const profile = this.answer.value();
      return profile ? { id: profile.public_id, name: profile.display_name } : null;
    },
    { equal: (a, b) => a?.id === b?.id && a?.name === b?.name },
  );

  protected readonly unconfirmed = computed(() => unconfirmedScout(this.session.user()));
  protected readonly waiting = computed(() => waitingScout(this.session.user()));

  constructor() {
    const title = inject(Title);
    const router = inject(Router);
    const saves = inject(ShadowSaves);
    // Read once for each profile shown, and only for those who can save.
    effect(() => {
      const player = this.savable();
      this.session.user();
      if (player) untracked(() => saves.open(player.id, false));
    });
    effect(() => {
      if (this.problem() !== 'not-found') return;
      title.setTitle('Page not found · MetrikXI');
      void checkSession(this.session, router);
    });
  }
}
