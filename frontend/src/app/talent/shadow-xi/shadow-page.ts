import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthSession } from '../../auth/auth-session';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ConfirmEmail } from '../confirm-email/confirm-email';
import { ScoutVerify } from '../scout-verify/scout-verify';
import { unconfirmedScout, waitingScout } from '../session-check';
import { talentProblem } from '../talent-problem';
import { Formation, Slot } from './pitch';
import { ShadowApi } from './shadow-api';
import { squadModel, suggestionRows } from './shadow-model';
import { ShadowXi } from './shadow-types';
import { ShadowView, ShadowViewModel } from './shadow-view';

/**
 * /scout/shadow-xi, for verified scouts and admins. The API is the lock: what is
 * held back here only spares a call that would be refused.
 */
@Component({
  selector: 'mx-shadow-page',
  imports: [ConfirmEmail, MatchdayCard, ScoutVerify, ShadowView],
  template: `
    @if (gate() === 'confirm-email') {
      <mx-confirm-email (confirmed)="held.set(null)" />
    } @else if (gate() === 'verify') {
      <mx-scout-verify (verified)="held.set(null)" />
    } @else if (view(); as model) {
      <mx-shadow-view
        [view]="model"
        (formation)="changeFormation($event)"
        (slot)="choose($event)"
        (place)="place($event)"
        (pick)="look($event)"
      />
    } @else if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
  // The view's blocks sit straight in the page's own <main>.
  styles: ':host { display: contents; }',
})
export class ShadowPage {
  private readonly api = inject(ShadowApi);
  private readonly session = inject(AuthSession);

  /** Set when the API holds the scout back although the session said otherwise. */
  protected readonly held = signal<'confirm-email' | 'verify' | null>(null);
  protected readonly gate = computed(() => {
    const user = this.session.user();
    if (unconfirmedScout(user)) return 'confirm-email';
    return this.held() ?? (waitingScout(user) ? 'verify' : null);
  });

  protected readonly answer = rxResource({
    params: () => (this.gate() ? undefined : true),
    stream: () => this.api.squad(),
  });

  /** null until the squad arrives, and if it cannot be read. */
  private readonly squad = computed(() =>
    this.answer.hasValue() ? squadModel(this.answer.value()) : null,
  );

  /** The slot last pressed. null is the first empty one. */
  private readonly picked = signal<Slot | null>(null);
  /** With nothing picked and no empty slot, none is selected (D9). */
  private readonly selected = computed(() => {
    const slots = this.squad()?.slots ?? [];
    const picked = this.picked();
    if (slots.some(({ slot }) => slot === picked)) return picked;
    return slots.find(({ player }) => !player)?.slot ?? null;
  });

  // Asked again for another slot, and after every reading of the squad: who was
  // just saved is no longer suggested.
  private readonly suggested = rxResource({
    params: () => {
      const slot = this.selected();
      return slot && this.answer.hasValue() ? { slot, squad: this.answer.value() } : undefined;
    },
    stream: ({ params }) => this.api.suggestions(params.slot),
  });
  private readonly suggestions = computed(() =>
    this.suggested.hasValue() ? suggestionRows(this.suggested.value()) : [],
  );

  /** The suggestion that was pressed. Its block goes when it is no longer listed. */
  private readonly looked = signal<string | null>(null);
  /** How many left the pitch at the last change of formation. */
  private readonly moved = signal(0);
  /** One change at a time: what is pressed meanwhile does nothing. */
  private busy = false;

  protected readonly view = computed<ShadowViewModel | null>(() => {
    const squad = this.squad();
    if (!squad) return null;
    const suggestions = this.suggestions();
    const looked = suggestions.find((player) => player.id === this.looked());
    return {
      ...squad,
      selected: this.selected(),
      suggestions,
      suggesting: !this.suggested.hasValue(),
      card: looked ? { player: looked, slot: null, fit: null, moving: false, saved: false } : null,
      moved: this.moved(),
    };
  });

  constructor() {
    effect(() => {
      const error = this.answer.error() ?? this.suggested.error();
      if (error) untracked(() => this.holdBack(error));
    });
  }

  protected choose(slot: Slot): void {
    this.picked.set(slot);
    this.looked.set(null);
    this.moved.set(0);
  }

  /** A row was pressed. Only a suggestion has a block so far. */
  protected look(playerId: string): void {
    this.looked.set(playerId);
  }

  protected place(playerId: string): void {
    const slot = this.selected();
    if (!slot) return;
    // Then on to the next empty slot, so that a second "+" replaces no one.
    void this.change(
      () => this.api.place(slot, playerId),
      () => this.picked.set(null),
    );
  }

  protected changeFormation(formation: Formation): void {
    const squad = this.squad();
    if (!squad || squad.formation === formation) return;
    const onPitch = squad.slots.flatMap(({ player }) => (player ? [player.id] : []));
    void this.change(
      () => this.api.setFormation(formation),
      (now) => {
        this.picked.set(null);
        this.moved.set(now.shortlist.filter((p) => onPitch.includes(p.public_id)).length);
      },
    );
  }

  /**
   * A change answers with no body, so the squad is read again, whether the change
   * was made or refused: the page shows what is saved now.
   */
  private async change(
    send: () => Observable<unknown>,
    done: (now: ShadowXi) => void,
  ): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.looked.set(null);
    this.moved.set(0);
    try {
      let made = true;
      try {
        await firstValueFrom(send());
      } catch (error) {
        const { kind } = talentProblem(error);
        // Signed out: the interceptor goes to Log in. Held back: the card says why.
        if (kind === 'signed-out' || kind === 'forbidden') return this.holdBack(error);
        made = false;
      }
      const now = await firstValueFrom(this.api.squad());
      this.answer.value.set(now);
      if (made) done(now);
    } catch {
      this.answer.reload(); // what is on screen may be out of date
    } finally {
      this.busy = false;
    }
  }

  /** A 403 says why: the card for that reason takes the page. */
  private holdBack(error: unknown): void {
    const problem = talentProblem(error);
    if (problem.kind !== 'forbidden') return;
    if (problem.code === 'email_not_verified') this.held.set('confirm-email');
    else if (problem.code === 'scout_not_verified') this.held.set('verify');
    else return;
    // What is remembered about the person is out of date: ask again.
    void this.session.refresh();
  }
}
