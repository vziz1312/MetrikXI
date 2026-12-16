import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

/**
 * Who is signed in. Kept in memory only, so a reload asks the API again
 * (GET /auth/me): the session itself is an HttpOnly cookie this code cannot read.
 * The email address and date of birth are never kept here.
 */
export interface Account {
  display_name: string;
  role: string; // scout, player or admin
  email_verified: boolean;
  scout_verified: boolean; // checked by MetrikXI; false for anyone but a scout
}

export interface SignUp {
  email: string;
  password: string;
  role: 'scout' | 'player';
  display_name: string;
  date_of_birth: string; // 2000-01-31
  consent_version: string; // the privacy notice the person agreed to
}

interface Reply {
  message: string;
}

const AUTH = '/api/auth';

/**
 * How long to wait for /auth/me. Pages wait for it, so a server that accepts the
 * request and never answers would freeze Log in, Sign up and the navigation.
 */
export const ME_TIMEOUT_MS = 3000;

@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly http = inject(HttpClient);
  private readonly account = signal<Account | null>(null);
  private readonly loaded = signal(false);
  private loading: Promise<void> | undefined;

  readonly user = this.account.asReadonly();
  /** False until the first answer from /auth/me, so pages do not flicker. */
  readonly ready = this.loaded.asReadonly();
  readonly signedIn = computed(() => this.account() !== null);

  /**
   * Asks the API once. Later calls return the same answer, unless the API did not
   * answer (down, too slow): then nobody is shown as signed in for now, and the
   * next call asks again.
   */
  ensureLoaded(): Promise<void> {
    this.loading ??= this.refresh().then((answered) => {
      if (!answered) this.loading = undefined;
    });
    return this.loading;
  }

  /**
   * Asks the API again, for example after the address has been confirmed.
   * Returns false if the API gave no answer (401 is an answer: nobody is signed in).
   */
  async refresh(): Promise<boolean> {
    let answered = true;
    try {
      const me = await firstValueFrom(
        this.http.get<Account>(`${AUTH}/me`).pipe(timeout(ME_TIMEOUT_MS)),
      );
      this.account.set(pick(me));
    } catch (error) {
      answered = error instanceof HttpErrorResponse && error.status === 401;
      this.account.set(null);
    }
    this.loaded.set(true);
    return answered;
  }

  /**
   * The signed-in person's own address, asked for each time and not kept here:
   * a talent may choose to fill it into a contact they share. null if the API
   * does not answer.
   */
  async accountEmail(): Promise<string | null> {
    try {
      const me = await firstValueFrom(
        this.http.get<{ email: string }>(`${AUTH}/me`).pipe(timeout(ME_TIMEOUT_MS)),
      );
      return me.email;
    } catch {
      return null;
    }
  }

  async logIn(email: string, password: string): Promise<void> {
    const me = await firstValueFrom(this.http.post<Account>(`${AUTH}/login`, { email, password }));
    this.account.set(pick(me));
    this.loaded.set(true);
    this.loading = Promise.resolve();
  }

  async logOut(): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>(`${AUTH}/logout`, {}));
    } finally {
      this.forget(); // whatever the server said, this browser is signed out
    }
  }

  /** Deletes the signed-in person's account for good. Signed out only if it worked. */
  async deleteAccount(password: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${AUTH}/me/delete`, { password }));
    this.forget();
  }

  /** Drops what is remembered here. The interceptor calls it when a session has ended. */
  forget(): void {
    this.account.set(null);
    this.loaded.set(true);
    this.loading = Promise.resolve();
  }

  async signUp(details: SignUp): Promise<string> {
    return (await firstValueFrom(this.http.post<Reply>(`${AUTH}/register`, details))).message;
  }

  async requestReset(email: string): Promise<string> {
    const body = { email };
    return (await firstValueFrom(this.http.post<Reply>(`${AUTH}/password-reset/request`, body)))
      .message;
  }

  async confirmReset(token: string, password: string): Promise<string> {
    const body = { token, password };
    return (await firstValueFrom(this.http.post<Reply>(`${AUTH}/password-reset/confirm`, body)))
      .message;
  }

  async requestVerification(): Promise<string> {
    return (await firstValueFrom(this.http.post<Reply>(`${AUTH}/email-verification/request`, {})))
      .message;
  }

  async confirmVerification(token: string): Promise<string> {
    const body = { token };
    return (await firstValueFrom(this.http.post<Reply>(`${AUTH}/email-verification/confirm`, body)))
      .message;
  }
}

/** Keeps only what the app needs, even if the API one day sends more. */
function pick(me: Account): Account {
  return {
    display_name: me.display_name,
    role: me.role,
    email_verified: me.email_verified,
    scout_verified: me.scout_verified,
  };
}
