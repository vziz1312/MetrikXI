import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Formation, Slot } from './pitch';
import { ShadowXi, Suggestions } from './shadow-types';

const XI = '/api/scout/shadow-xi';

/**
 * The signed-in scout's own Shadow XI. Every change answers 204 with no body, so
 * the squad is read again to see what it did.
 */
@Injectable({ providedIn: 'root' })
export class ShadowApi {
  private readonly http = inject(HttpClient);

  squad(): Observable<ShadowXi> {
    return this.http.get<ShadowXi>(XI);
  }

  /** Two at most, for a slot of the saved formation, none of them saved yet. */
  suggestions(slot: Slot): Observable<Suggestions> {
    const params = new HttpParams().set('slot', slot);
    return this.http.get<Suggestions>(`${XI}/suggestions`, { params });
  }

  /** To the shortlist. Saving again changes nothing. */
  save(publicId: string): Observable<unknown> {
    return this.http.put(this.player(publicId), {});
  }

  /** Off the shortlist and the pitch. */
  remove(publicId: string): Observable<unknown> {
    return this.http.delete(this.player(publicId));
  }

  /** Places or moves a player, saving them if needed. */
  place(slot: Slot, publicId: string): Observable<unknown> {
    return this.http.put(`${XI}/slots/${slot}`, { public_id: publicId });
  }

  /** Off the pitch. They stay saved. */
  empty(slot: Slot): Observable<unknown> {
    return this.http.delete(`${XI}/slots/${slot}`);
  }

  setFormation(formation: Formation): Observable<unknown> {
    return this.http.put(`${XI}/formation`, { formation });
  }

  private player(publicId: string): string {
    return `${XI}/players/${encodeURIComponent(publicId)}`;
  }
}
