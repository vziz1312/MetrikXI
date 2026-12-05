import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NO_RECENT_MATCH_TAG, clubOf, listing } from '../../pro/format';
import { ComparedPlayer, SimilarPlayer, label } from '../../pro/pro-api';

type Metric = 'goals_per_appearance' | 'assists_per_appearance';

const METRICS: { key: Metric; title: string }[] = [
  { key: 'goals_per_appearance', title: 'Goals per appearance' },
  { key: 'assists_per_appearance', title: 'Assists per appearance' },
];

/**
 * The panel: the chosen player's numbers, beside the selected player's.
 * Phones have no selection, so there it shows the chosen player only.
 */
@Component({
  selector: 'mx-head-to-head',
  imports: [RouterLink],
  styleUrl: './head-to-head.scss',
  templateUrl: './head-to-head.html',
})
export class HeadToHead {
  readonly chosen = input.required<ComparedPlayer>();
  readonly selected = input<SimilarPlayer>();
  /** Everyone in the list: they set how long a full bar is. */
  readonly players = input<SimilarPlayer[]>([]);
  /** The player_id to select. The page owns the selection. */
  readonly pick = output<number>();

  protected readonly label = label;
  protected readonly clubOf = clubOf;
  protected readonly listing = listing;
  protected readonly gapTag = NO_RECENT_MATCH_TAG;

  // Where the selected player sits in the list, which is in rank order.
  private readonly position = computed(() =>
    this.players().findIndex((p) => p.player_id === this.selected()?.player_id),
  );
  /** The neighbours by rank: undefined at either end. */
  protected readonly previous = computed(() => this.players()[this.position() - 1]);
  protected readonly next = computed(() => this.players()[this.position() + 1]);

  protected go(player: SimilarPlayer | undefined): void {
    if (player) this.pick.emit(player.player_id);
  }

  protected readonly metrics = computed(() =>
    METRICS.map(({ key, title }) => {
      const highest = Math.max(this.chosen()[key], ...this.players().map((p) => p[key]));
      const bar = (player: ComparedPlayer) => ({
        name: player.name,
        value: player[key].toFixed(3),
        width: highest ? (player[key] / highest) * 100 : 0,
      });
      const selected = this.selected();
      return { title, chosen: bar(this.chosen()), selected: selected && bar(selected) };
    }),
  );

  /** One sentence for screen readers when the selection changes. */
  protected readonly announcement = computed(() => {
    const selected = this.selected();
    if (!selected) return '';
    const numbers = this.metrics().map(
      (m) => `${m.title}: ${m.selected!.value}, against ${m.chosen.value}.`,
    );
    return `Comparing ${selected.name}, rank ${selected.rank}, with ${this.chosen().name}. ${numbers.join(' ')}`;
  });
}
