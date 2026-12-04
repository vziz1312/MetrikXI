import { Injectable, signal } from '@angular/core';
import { Params } from '@angular/router';

/**
 * The last search made on Scout, as the query part of its address, so that
 * "Back to Scout" can return to it. Kept in memory only: a reload forgets it.
 */
@Injectable({ providedIn: 'root' })
export class LastSearch {
  readonly params = signal<Params>({});
}
