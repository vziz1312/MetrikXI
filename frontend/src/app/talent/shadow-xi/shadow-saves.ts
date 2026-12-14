/**
 * Which players the signed-in scout has saved, for the Save buttons outside the
 * Shadow XI page. The squad is read once for a profile, not once for each button,
 * and what a button changes is remembered here rather than read again.
 */
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Account, AuthSession } from '../../auth/auth-session';
import { talentProblem } from '../talent-problem';
import { ShadowApi } from './shadow-api';
import { MOST_SAVED } from './shadow-model';
import { LIST_FULL, problemSentence } from './shadow-problem';
import { ShadowXi } from './shadow-types';

export type Place = 'pitch' | 'shortlist';

/** What one Save button shows. */
export interface SaveState {
  saved: boolean;
  /** "Saved" was pressed for a player on the pitch: it asks first (D20). */
  asking: boolean;
  busy: boolean;
  /** Not saved, and the list is full (D17). */
  blocked: boolean;
  problem: string;
}

@Injectable({ providedIn: 'root' })
export class ShadowSaves {
  private readonly api = inject(ShadowApi);
  private readonly session = inject(AuthSession);

  /** Whose answer this is, and for which profile. */
  private readonly read = signal<{ player: string; who: Account | null } | null>(null);
  private readonly places = signal<ReadonlyMap<string, Place> | null>(null);
  private readonly failed = signal('');
  private readonly refusedFull = signal(false);
  private readonly busy = signal<ReadonlySet<string>>(new Set());
  private readonly asking = signal<string | null>(null);
  private readonly problems = signal<ReadonlyMap<string, string>>(new Map());
  /** An answer to an earlier reading is dropped. */
  private turn = 0;

  /** Another account's saves are never shown, even for the moment before a new read. */
  private readonly mine = computed(() =>
    this.read()?.who === this.session.user() ? this.places() : null,
  );

  readonly full = computed(() => this.refusedFull() || (this.mine()?.size ?? 0) >= MOST_SAVED);

  /** Why the squad could not be read. Empty while it can. */
  readonly readProblem = computed(() =>
    this.read()?.who === this.session.user() ? this.failed() : '',
  );

  /**
   * Call when a profile is shown to someone who can save. With `reuse`, what was
   * read for this same profile serves: its twins are part of the same view.
   */
  open(player: string, reuse: boolean): void {
    this.asking.set(null);
    this.problems.set(new Map());
    const read = this.read();
    const same = read?.player === player && read.who === this.session.user();
    if (reuse && same && !this.failed()) return;
    this.read.set({ player, who: this.session.user() });
    this.load();
  }

  retry(): void {
    this.load();
  }

  /** The squad was changed somewhere else in the app. */
  forget(): void {
    this.turn++;
    this.read.set(null);
    this.places.set(null);
  }

  /** null until the squad is read: a button never guesses. */
  state(id: string): SaveState | null {
    const places = this.mine();
    if (!places) return null;
    const saved = places.has(id);
    return {
      saved,
      asking: this.asking() === id,
      busy: this.busy().has(id),
      blocked: !saved && this.full(),
      problem: this.problems().get(id) ?? '',
    };
  }

  /** "Save" saves. "Saved" removes, after asking if the player is on the pitch. */
  press(id: string): void {
    const state = this.state(id);
    if (!state || state.busy || state.blocked) return;
    this.note(id, '');
    if (!state.saved) return this.change(id, this.api.save(id), 'shortlist');
    if (this.mine()!.get(id) === 'pitch') return this.asking.set(id);
    this.change(id, this.api.remove(id), null);
  }

  /** "Remove" where it asked. */
  confirm(id: string): void {
    this.asking.set(null);
    if (!this.state(id)?.busy) this.change(id, this.api.remove(id), null);
  }

  keep(): void {
    this.asking.set(null);
  }

  private load(): void {
    const turn = ++this.turn;
    this.places.set(null);
    this.failed.set('');
    this.refusedFull.set(false);
    this.api.squad().subscribe({
      next: (xi) => {
        if (turn === this.turn) this.places.set(placesOf(xi));
      },
      error: (error: unknown) => {
        const { kind } = talentProblem(error);
        // Signed out goes to Log in. Someone held back has no buttons, and no sentence.
        if (turn !== this.turn || kind === 'signed-out' || kind === 'forbidden') return;
        this.failed.set(problemSentence(error));
      },
    });
  }

  /** `to` is where the player is afterwards: null for nowhere. */
  private change(id: string, send: Observable<unknown>, to: Place | null): void {
    this.setBusy(id, true);
    send.subscribe({
      complete: () => {
        this.setBusy(id, false);
        this.places.update((places) => {
          if (!places) return places;
          const next = new Map(places);
          if (to) next.set(id, to);
          else next.delete(id);
          return next;
        });
        if (!to) this.refusedFull.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.setBusy(id, false);
        if (talentProblem(error).kind === 'signed-out') return;
        const sentence = problemSentence(error);
        if (sentence === LIST_FULL) this.refusedFull.set(true);
        this.note(id, sentence);
      },
    });
  }

  private setBusy(id: string, on: boolean): void {
    this.busy.update((busy) => {
      const next = new Set(busy);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private note(id: string, sentence: string): void {
    this.problems.update((problems) => {
      const next = new Map(problems);
      if (sentence) next.set(id, sentence);
      else next.delete(id);
      return next;
    });
  }
}

function placesOf(xi: ShadowXi): Map<string, Place> {
  const places = new Map<string, Place>();
  for (const { player } of xi.slots) if (player) places.set(player.public_id, 'pitch');
  for (const player of xi.shortlist) places.set(player.public_id, 'shortlist');
  return places;
}
