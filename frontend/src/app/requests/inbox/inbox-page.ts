import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { RequestApi } from '../request-api';
import { requestFailure } from '../request-problem';
import { Inbox, InboxItem } from '../request-types';
import { InboxFilter, InboxView } from './inbox-view';

/** /open-talent/requests, for players: the address in the "new request" email. */
@Component({
  selector: 'mx-inbox-page',
  imports: [InboxView, MatchdayCard],
  template: `
    @if (inbox(); as found) {
      <mx-inbox-view
        [counts]="found.counts"
        [items]="shown()"
        [filter]="filter()"
        [busy]="busy()"
        [failed]="failed()"
        [notice]="notice()"
        (filtered)="choose($event)"
        (accept)="accept($event)"
        (decline)="decline($event)"
      />
    } @else if (answer.isLoading()) {
      <div class="mx-state-row"><mx-matchday-card kind="loading" heading /></div>
    } @else {
      <div class="mx-state-row">
        <mx-matchday-card kind="error" heading (retry)="answer.reload()" />
      </div>
    }
  `,
  // The cards and the view sit straight in the page's own <main>.
  styles: ':host { display: contents; }',
})
export class InboxPage {
  private readonly api = inject(RequestApi);

  protected readonly answer = rxResource({ stream: () => this.api.inbox() });
  /** null until the list arrives, and if it cannot be read. */
  protected readonly inbox = computed<Inbox | null>(() =>
    this.answer.hasValue() ? this.answer.value() : null,
  );

  protected readonly filter = signal<InboxFilter>('pending');
  /** Answered since the filter was chosen: they stay where they are until it changes. */
  private readonly kept = signal<ReadonlySet<string>>(new Set());
  protected readonly shown = computed(() =>
    (this.inbox()?.items ?? []).filter(
      (item) => item.status === this.filter() || this.kept().has(item.request_id),
    ),
  );

  protected readonly busy = signal<string | null>(null);
  protected readonly failed = signal<{ id: string; message: string } | null>(null);
  protected readonly notice = signal('');

  protected choose(filter: InboxFilter): void {
    this.filter.set(filter);
    this.kept.set(new Set());
    this.failed.set(null);
    this.notice.set('');
  }

  protected accept(id: string): void {
    this.send(id, this.api.accept(id));
  }

  protected decline(id: string): void {
    this.send(id, this.api.decline(id));
  }

  private send(id: string, call: Observable<InboxItem>): void {
    if (this.busy()) return;
    this.busy.set(id);
    this.failed.set(null);
    this.notice.set('');
    call.subscribe({
      next: (item) => {
        this.busy.set(null);
        this.answered(item);
      },
      // 401 is not handled here: the interceptor sends an ended session to Log in.
      error: (error: unknown) => {
        this.busy.set(null);
        const failure = requestFailure(error, 'answer');
        if (failure.reload) {
          this.notice.set(failure.general);
          this.answer.reload();
        } else if (failure.general) {
          this.failed.set({ id, message: failure.general });
        }
      },
    });
  }

  /** Puts the answer in the list, and moves it from one count to the other. */
  private answered(item: InboxItem): void {
    this.kept.update((ids) => new Set(ids).add(item.request_id));
    this.answer.value.update(
      (found) =>
        found && {
          items: found.items.map((one) => (one.request_id === item.request_id ? item : one)),
          counts: {
            ...found.counts,
            pending: found.counts.pending - 1,
            [item.status]: found.counts[item.status] + 1,
          },
        },
    );
  }
}
