import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Contact, Inbox, InboxItem, RequestReason, SentDetail, SentItem } from './request-types';

const TALENTS = '/api/talents';
const MINE = `${TALENTS}/me/requests`;
const SENT = '/api/scout/requests';

/** Nothing here keeps an answer: a shared contact must not outlive the page showing it. */
@Injectable({ providedIn: 'root' })
export class RequestApi {
  private readonly http = inject(HttpClient);

  // --- A verified scout ---

  send(publicId: string, reason: RequestReason, note: string): Observable<unknown> {
    const url = `${TALENTS}/${encodeURIComponent(publicId)}/requests`;
    return this.http.post(url, { reason, note });
  }

  sent(): Observable<SentItem[]> {
    return this.http.get<{ items: SentItem[] }>(SENT).pipe(map((r) => r.items));
  }

  /** One request, with what the talent shares while the scout may read it. */
  sentOne(requestId: string): Observable<SentDetail> {
    return this.http.get<SentDetail>(`${SENT}/${encodeURIComponent(requestId)}`);
  }

  // --- The talent's inbox ---

  inbox(): Observable<Inbox> {
    return this.http.get<Inbox>(MINE);
  }

  accept(requestId: string): Observable<InboxItem> {
    return this.http.post<InboxItem>(`${this.one(requestId)}/accept`, {});
  }

  decline(requestId: string): Observable<InboxItem> {
    return this.http.post<InboxItem>(`${this.one(requestId)}/decline`, {});
  }

  /** The whole list, one to three. It replaces what was shared before. */
  share(requestId: string, items: Contact[]): Observable<unknown> {
    return this.http.put(`${this.one(requestId)}/contact`, { items });
  }

  stopSharing(requestId: string): Observable<unknown> {
    return this.http.delete(`${this.one(requestId)}/contact`);
  }

  report(requestId: string, note: string): Observable<unknown> {
    return this.http.post(`${this.one(requestId)}/report`, { note });
  }

  private one(requestId: string): string {
    return `${MINE}/${encodeURIComponent(requestId)}`;
  }
}
