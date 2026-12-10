import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import {
  Clip,
  OwnProfile,
  ProfilePatch,
  QuizAnswers,
  Signal,
  SignalChange,
  TalentFilters,
  TalentPage,
  TalentProfile,
  TwinFilters,
  TwinPage,
} from './talent-types';

const TALENTS = '/api/talents';
const ME = `${TALENTS}/me`;

type Own = { profile: OwnProfile | null };

@Injectable({ providedIn: 'root' })
export class TalentApi {
  private readonly http = inject(HttpClient);

  // --- Other people's profiles ---

  /** Scouts and admins only. Filters that are not set are not sent. */
  list(filters: TalentFilters = {}): Observable<TalentPage> {
    let params = new HttpParams();
    for (const [name, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') params = params.set(name, value);
    }
    return this.http.get<TalentPage>(TALENTS, { params });
  }

  profile(publicId: string): Observable<TalentProfile> {
    return this.http.get<TalentProfile>(`${TALENTS}/${encodeURIComponent(publicId)}`);
  }

  /** Scouts and admins only. A chip that is off is not sent. */
  twins(publicId: string, filters: TwinFilters): Observable<TwinPage> {
    let params = new HttpParams();
    for (const [name, on] of Object.entries(filters)) {
      if (on) params = params.set(name, true);
    }
    return this.http.get<TwinPage>(`${TALENTS}/${encodeURIComponent(publicId)}/twins`, { params });
  }

  /** Report someone's profile. Nothing about a report is ever read back. */
  report(publicId: string, note: string): Observable<unknown> {
    return this.http.post(`${TALENTS}/${encodeURIComponent(publicId)}/reports`, { note });
  }

  // --- The signed-in player's own profile. null until they start one. ---

  mine(): Observable<OwnProfile | null> {
    return this.own(this.http.get<Own>(ME));
  }

  save(changes: ProfilePatch): Observable<OwnProfile | null> {
    return this.own(this.http.patch<Own>(`${ME}/profile`, changes));
  }

  publish(): Observable<OwnProfile | null> {
    return this.own(this.http.post<Own>(`${ME}/publish`, {}));
  }

  unpublish(): Observable<OwnProfile | null> {
    return this.own(this.http.post<Own>(`${ME}/unpublish`, {}));
  }

  mySignal(): Observable<Signal> {
    return this.http.get<Signal>(`${ME}/signal`);
  }

  /** The whole signal: what is left out is not kept. */
  saveSignal(signal: SignalChange): Observable<Signal> {
    return this.http.put<Signal>(`${ME}/signal`, signal);
  }

  /** The player's own quiz answers. Empty until they save one. */
  quiz(): Observable<QuizAnswers> {
    return this.http.get<{ answers: QuizAnswers }>(`${ME}/quiz`).pipe(map((r) => r.answers));
  }

  /** All the answers: what is left out is not kept. */
  saveQuiz(answers: QuizAnswers): Observable<QuizAnswers> {
    return this.http
      .put<{ answers: QuizAnswers }>(`${ME}/quiz`, { answers })
      .pipe(map((r) => r.answers));
  }

  /** The whole list, three links at most. */
  saveClips(urls: string[]): Observable<Clip[]> {
    return this.http.put<{ clips: Clip[] }>(`${ME}/clips`, { urls }).pipe(map((r) => r.clips));
  }

  private own(reply: Observable<Own>): Observable<OwnProfile | null> {
    return reply.pipe(map((r) => r.profile));
  }
}
