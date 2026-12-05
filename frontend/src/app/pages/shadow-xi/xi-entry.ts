import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NO_RECENT_MATCH_TAG, clubOf, listing } from '../../pro/format';
import { PlayerSummary, label } from '../../pro/pro-api';

/**
 * What we know about a saved ID right now. "unavailable": the API did not return
 * it. We do not know why, and do not say.
 */
export type Entry = PlayerSummary | 'loading' | 'not-loaded' | 'unavailable';

/** One player on the board, with every label the data needs. */
@Component({
  selector: 'mx-xi-entry',
  imports: [RouterLink],
  styleUrl: './xi-entry.scss',
  templateUrl: './xi-entry.html',
})
export class XiEntry {
  readonly entry = input.required<Entry>();
  readonly order = input(''); // "First choice", "Backup 1"
  readonly note = input(''); // "Listed position: ..."

  protected readonly label = label;
  protected readonly clubOf = clubOf;
  protected readonly listing = listing;
  protected readonly gapTag = NO_RECENT_MATCH_TAG;

  protected readonly player = computed(() => {
    const entry = this.entry();
    return typeof entry === 'string' ? undefined : entry;
  });
}
