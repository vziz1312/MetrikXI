import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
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
import { ShadowSaves } from './shadow-saves';
import { ShadowProblem, problemSentence } from './shadow-problem';
import { ShadowXi } from './shadow-types';
import { ShadowCard, ShadowView, ShadowViewModel } from './shadow-view';

/** The list a pressed card or row is in. Its block goes when the player leaves it. */
interface Opened {
  id: string;
  from: 'pitch' | 'shortlist' | 'suggestions';
}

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
        (startMove)="startMove()"
        (stopMove)="cancel()"
        (toShortlist)="toShortlist()"
        (removeSaved)="remove()"
        (keepSaved)="cancel()"
        (retrySuggestions)="retrySuggestions()"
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
  // While the same slot is asked about again, the rows stay, so that what was
  // pressed does not vanish from under a sentence or the keyboard.
  private readonly suggestions = linkedSignal<
    { slot: Slot | null; rows: ShadowViewModel['suggestions'] | null; failed: boolean },
    ShadowViewModel['suggestions']
  >({
    source: () => ({
      slot: this.selected(),
      rows: this.suggested.hasValue() ? suggestionRows(this.suggested.value()) : null,
      failed: !!this.suggested.error(),
    }),
    computation: ({ slot, rows, failed }, before) => {
      if (rows) return rows;
      return !failed && before?.source.slot === slot ? before.value : [];
    },
  });

  private readonly opened = signal<Opened | null>(null);
  /** What the block is waiting for: a place to move to, or a yes to "Remove". */
  private readonly asked = signal<'move' | 'remove' | null>(null);
  /** How many left the pitch at the last change of formation. */
  private readonly moved = signal(0);
  /** The control whose change is saving. One at a time: other presses do nothing. */
  private readonly busy = signal<string | null>(null);
  private readonly problem = signal<ShadowProblem | null>(null);

  protected readonly view = computed<ShadowViewModel | null>(() => {
    const squad = this.squad();
    if (!squad) return null;
    return {
      ...squad,
      selected: this.selected(),
      suggestions: this.suggestions(),
      suggesting: !this.suggested.hasValue(),
      card: this.card(),
      moved: this.moved(),
      busy: this.busy(),
      problem: this.problem(),
      suggestProblem: this.suggested.error() ? problemSentence(this.suggested.error()) : '',
    };
  });

  private readonly card = computed<ShadowCard | null>(() => {
    const opened = this.opened();
    const squad = this.squad();
    if (!opened || !squad) return null;
    const asked = this.asked();
    const block = { moving: asked === 'move', confirming: asked === 'remove' };
    const row = { slot: null, fit: null };

    if (opened.from === 'pitch') {
      const place = squad.slots.find(({ player }) => player?.id === opened.id);
      if (!place?.player) return null;
      const fit = this.answer.value()!.slots.find(({ slot }) => slot === place.slot)!.fit;
      return { ...block, player: place.player, slot: place.slot, fit, saved: true };
    }
    const saved = opened.from === 'shortlist';
    const rows = saved ? squad.shortlist : this.suggestions();
    const player = rows.find(({ id }) => id === opened.id);
    return player ? { ...block, ...row, player, saved } : null;
  });

  constructor() {
    // The squad may be changed here: what a profile's button knew is read again.
    inject(ShadowSaves).forget();
    effect(() => {
      const error = this.answer.error() ?? this.suggested.error();
      if (error) untracked(() => this.holdBack(error));
    });
    // The formation was changed elsewhere: say so, and read the squad again.
    effect(() => {
      const error = this.suggested.error();
      if (error && talentProblem(error).kind === 'invalid') {
        untracked(() => this.slotGone(problemSentence(error)));
      }
    });
  }

  /** A place on the pitch was pressed: where to move to, or the slot to look at. */
  protected choose(slot: Slot): void {
    const squad = this.squad();
    if (!squad || this.busy()) return;
    const card = this.card();
    if (card?.moving) return this.move(card, slot);
    const player = squad.slots.find((place) => place.slot === slot)?.player;
    this.picked.set(slot);
    this.open(player ? { id: player.id, from: 'pitch' } : null);
  }

  /** A shortlist row or a suggestion was pressed. */
  protected look(id: string): void {
    if (this.busy()) return;
    const saved = this.squad()?.shortlist.some((player) => player.id === id);
    this.open({ id, from: saved ? 'shortlist' : 'suggestions' });
  }

  private open(opened: Opened | null): void {
    this.opened.set(opened);
    this.asked.set(null);
    this.moved.set(0);
    this.problem.set(null);
  }

  protected startMove(): void {
    this.ask('move');
  }

  protected cancel(): void {
    this.ask(null);
  }

  private ask(asked: 'move' | 'remove' | null): void {
    if (this.busy()) return;
    this.asked.set(asked);
    this.problem.set(null);
  }

  protected retrySuggestions(): void {
    this.suggested.reload();
  }

  private slotGone(text: string): void {
    if (this.problem()?.text === text) return; // once: no reading in a circle
    this.problem.set({ at: 'panel', id: null, text });
    this.answer.reload();
  }

  /** To the pressed slot. Its own slot is the same as "Cancel". */
  private move(card: ShadowCard, slot: Slot): void {
    if (slot === card.slot) return this.cancel();
    void this.change(
      { busy: `slot:${slot}`, at: 'card', id: null },
      () => this.api.place(slot, card.player.id),
      () => {
        this.picked.set(null);
        this.opened.set(null);
      },
    );
  }

  protected toShortlist(): void {
    const slot = this.card()?.slot;
    if (!slot) return;
    void this.change(
      { busy: 'shortlist', at: 'card', id: null },
      () => this.api.empty(slot),
      // The emptied slot stays selected, ready for someone else.
      () => {
        this.picked.set(slot);
        this.opened.set(null);
      },
    );
  }

  protected remove(): void {
    const card = this.card();
    if (!card?.saved || this.busy()) return;
    // A player on the pitch is asked about first; one on the shortlist goes at once.
    if (card.slot && !card.confirming) return this.ask('remove');
    void this.change(
      { busy: 'remove', at: 'card', id: null },
      () => this.api.remove(card.player.id),
      () => this.opened.set(null),
    );
  }

  protected place(playerId: string): void {
    const slot = this.selected();
    if (!slot) return;
    const row = this.squad()!.shortlist.some((player) => player.id === playerId);
    // Then on to the next empty slot, so that a second "+" replaces no one.
    void this.change(
      { busy: `add:${playerId}`, at: row ? 'shortlist' : 'suggestions', id: playerId },
      () => this.api.place(slot, playerId),
      () => this.picked.set(null),
    );
  }

  protected changeFormation(formation: Formation): void {
    const squad = this.squad();
    if (!squad || squad.formation === formation) return;
    const onPitch = squad.slots.flatMap(({ player }) => (player ? [player.id] : []));
    void this.change(
      { busy: `formation:${formation}`, at: 'formation', id: null },
      () => this.api.setFormation(formation),
      (now) => {
        this.picked.set(null);
        this.opened.set(null);
        this.moved.set(now.shortlist.filter((p) => onPitch.includes(p.public_id)).length);
      },
    );
  }

  /**
   * A change answers with no body, so the squad is read again, whether the change
   * was made or refused: the page shows what is saved now.
   */
  private async change(
    control: { busy: string; at: ShadowProblem['at']; id: string | null },
    send: () => Observable<unknown>,
    done: (now: ShadowXi) => void,
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(control.busy);
    this.moved.set(0);
    this.problem.set(null);
    try {
      let made = true;
      try {
        await firstValueFrom(send());
      } catch (error) {
        const { kind } = talentProblem(error);
        // Signed out: the interceptor goes to Log in. Held back: the card says why.
        if (kind === 'signed-out' || this.holdBack(error)) return;
        made = false;
        const { at, id } = control;
        this.problem.set({ at, id, text: problemSentence(error) });
      }
      const now = await firstValueFrom(this.api.squad());
      this.answer.value.set(now);
      if (made) done(now);
    } catch {
      this.answer.reload(); // what is on screen may be out of date
    } finally {
      this.asked.set(null);
      this.busy.set(null);
    }
  }

  /** A 403 that says why: the card for that reason takes the page. True if so. */
  private holdBack(error: unknown): boolean {
    const problem = talentProblem(error);
    if (problem.kind !== 'forbidden') return false;
    if (problem.code === 'email_not_verified') this.held.set('confirm-email');
    else if (problem.code === 'scout_not_verified') this.held.set('verify');
    else return false;
    // What is remembered about the person is out of date: ask again.
    void this.session.refresh();
    return true;
  }
}
