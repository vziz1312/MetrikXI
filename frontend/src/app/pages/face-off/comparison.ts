import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  NO_RECENT_MATCH_WARNING,
  clubOf,
  count,
  day,
  listing,
  longestPart,
} from '../../pro/format';
import { PlayerProfile, label } from '../../pro/pro-api';

/** Below this, a few matches can move a rate a lot. A warning only. */
const FEW_APPEARANCES = 100;

interface Row {
  title: string;
  /** One for each player, already written out. */
  values: string[];
  /** Bar lengths in percent. Only on the rates, and only when both are known. */
  bars?: number[];
}

/** Three decimals: close players often look the same with two. */
function perAppearance(value: number | null): string {
  return value === null ? 'Unknown' : value.toFixed(3);
}

/** A full bar is the higher of the two. */
function bars(values: (number | null)[]): number[] | undefined {
  // A lone full bar beside "Unknown" would look like a win.
  if (!values.every((value) => value !== null)) return undefined;
  const highest = Math.max(...values);
  return values.map((value) => (highest ? (value / highest) * 100 : 0));
}

/** Two players side by side: facts, club-match numbers and what they leave out. */
@Component({
  selector: 'mx-comparison',
  imports: [RouterLink],
  styleUrl: './comparison.scss',
  templateUrl: './comparison.html',
})
export class Comparison {
  readonly players = input.required<PlayerProfile[]>();
  /** The column headings, in the same order. */
  readonly headings = input.required<string[]>();

  protected readonly longestPart = longestPart;

  protected readonly groups = computed(() => {
    const players = this.players();
    const row = (title: string, value: (player: PlayerProfile) => string): Row => ({
      title,
      values: players.map(value),
    });
    const rate = (title: string, key: 'goals_per_appearance' | 'assists_per_appearance'): Row => {
      const values = players.map((player) => player.statistics[key]);
      return { title, values: values.map(perAppearance), bars: bars(values) };
    };

    // One row serves both. If their labels differ, each cell carries its own.
    // 'Club' means unknown, which fits under either label.
    const clubs = players.map(clubOf);
    const labels = [...new Set(clubs.map((club) => club.label))].filter((l) => l !== 'Club');
    const clubRow: Row = {
      title: labels.length === 1 ? labels[0] : 'Club',
      values: clubs.map(({ label, name }) =>
        labels.length > 1 && label !== 'Club' ? `${label}: ${name}` : name,
      ),
    };

    return [
      {
        title: 'Facts',
        rows: [
          row('Position', (p) => label(p.sub_position ?? p.position)),
          row('Age', (p) => String(p.age)),
          row('Foot', (p) => label(p.foot)),
          row('Height', (p) => (p.height_in_cm === null ? 'Unknown' : `${p.height_in_cm} cm`)),
          clubRow,
          row('Country', (p) => p.country_of_citizenship ?? 'Unknown'),
          row('Status', listing),
        ],
      },
      {
        title: 'Club numbers',
        // How much there is to go on comes first, before the rates.
        rows: [
          row('Appearances', (p) => count(p.statistics.appearances)),
          row('Minutes played', (p) => count(p.statistics.minutes_played)),
          row('First recorded match', (p) => day(p.statistics.first_match_date)),
          row('Last recorded match', (p) => day(p.statistics.last_match_date)),
          rate('Goals per appearance', 'goals_per_appearance'),
          rate('Assists per appearance', 'assists_per_appearance'),
          row('Goals', (p) => count(p.statistics.goals)),
          row('Assists', (p) => count(p.statistics.assists)),
          row('Yellow cards', (p) => count(p.statistics.yellow_cards)),
          row('Red cards', (p) => count(p.statistics.red_cards)),
        ],
      },
    ];
  });

  /** Only the warnings that apply to this pair. */
  protected readonly warnings = computed(() => {
    const players = this.players();
    const [first, second] = players.map((player) => player.position);
    const warnings: string[] = [];

    // An unknown position is not known to be different.
    if (first && second && first !== second) {
      warnings.push('These players have different positions.');
    }
    if (players.some((player) => player.position === 'Goalkeeper')) {
      warnings.push('Saves, clean sheets and goals conceded are not shown.');
    }
    for (const { name, statistics, has_recent_match } of players) {
      if (statistics.appearances === null) {
        warnings.push(`${name}: No club matches are recorded for this player.`);
      } else if (statistics.appearances < FEW_APPEARANCES) {
        warnings.push(`${name}: Few appearances: rates can change a lot.`);
      }
      if (!has_recent_match) warnings.push(`${name}: ${NO_RECENT_MATCH_WARNING}`);
    }
    return warnings;
  });
}
