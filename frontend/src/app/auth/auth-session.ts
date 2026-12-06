import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/**
 * Who is signed in. Kept in memory only, so a reload asks the API again
 * (GET /auth/me): the session itself is an HttpOnly cookie this code cannot read.
 * The email address and date of birth are never kept here.
 */
export interface Account {
  display_name: string;
  role: string; // scout, player or admin
  email_verified: boolean;
}

export interface SignUp {
  email: string;
  password: string;
  role: 'scout' | 'player';
  display_name: string;
  date_of_birth: string; // 2000-01-31
}

interface Reply {
  message: string;
}

const AUTH = '/api/auth';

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

  /** Asks the API once. Later calls return the same answer. */
  ensureLoaded(): Promise<void> {
    this.loading ??= this.refresh();
    return this.loading;
  }

  /** Asks the API again, for example after the address has been confirmed. */
  async refresh(): Promise<void> {
    try {
      const me = await firstValueFrom(this.http.get<Account>(`${AUTH}/me`));
      this.account.set(pick(me));
    } catch {
      // 401 means nobody is signed in. An unreachable API looks the same: the
      // pages still work, and a protected page will ask again when it is needed.
      this.account.set(null);
    }
    this.loaded.set(true);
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
  return { display_name: me.display_name, role: me.role, email_verified: me.email_verified };
}
