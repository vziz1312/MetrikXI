import { Component, booleanAttribute, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { ShadowSave } from '../shadow-xi/shadow-save';
import { ShadowSavesNote } from '../shadow-xi/shadow-saves-note';
import { TwinFilters } from '../talent-types';

export interface TwinRow {
  id: string;
  initials: string;
  name: string;
  /** "LW · left foot · 19 · Sfax" */
  line: string;
  tags: string[];
  /** "Compared on 4 of 5 skills", or empty when all five were. */
  compared: string;
  similarity: number;
}

export interface TwinsViewModel {
  player: {
    initials: string;
    name: string;
    line: string;
    /** null is Unknown, never 0. */
    skills: { label: string; value: number | null }[];
    chips: { label: string; main: boolean }[];
  };
  /** null when there is no list to sum up. `ring` is the stroke, or null for none. */
  summary: { count: string; ring: string | null; label: string } | null;
  /** null when there is nothing to filter. */
  filters: TwinFilters | null;
  rows: TwinRow[];
  /** Why there are no rows. */
  message: string;
  capped: string;
}

export type FilterChip = keyof TwinFilters;

/**
 * features/Main-TalentTwins. It shows and asks; TwinsPage does the work. The
 * design build draws it exactly: `drawn` leaves out the sentence the artboard
 * does not have. Its Save buttons are the real ones, with nothing behind them.
 */
@Component({
  selector: 'mx-twins-view',
  imports: [MatchdayCard, RouterLink, ShadowSave, ShadowSavesNote],
  styleUrl: './twins-view.scss',
  templateUrl: './twins-view.html',
})
export class TwinsView {
  readonly view = input.required<TwinsViewModel>();
  readonly loading = input(false);
  readonly failed = input(false);
  readonly drawn = input(false, { transform: booleanAttribute });

  readonly toggle = output<FilterChip>();
  readonly retry = output<void>();

  protected readonly players = computed(() => this.view().rows.map((row) => row.id));
}
