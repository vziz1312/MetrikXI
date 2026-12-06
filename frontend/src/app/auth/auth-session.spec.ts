import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from './auth-session';
import { settle } from './page-harness';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { session: TestBed.inject(AuthSession), http: TestBed.inject(HttpTestingController) };
}

describe('AuthSession', () => {
  afterEach(() => localStorage.clear());

  it('starts not ready and signed out', () => {
    const { session } = setup();
    expect(session.ready()).toBe(false);
    expect(session.signedIn()).toBe(false);
  });

  it('asks /auth/me once, and keeps only the name, role and confirmation', async () => {
    const { session, http } = setup();
    const first = session.ensureLoaded();
    const second = session.ensureLoaded();
    await settle();
    http.expectOne('/api/auth/me').flush({
      display_name: 'Ana Invented',
      role: 'player',
      email_verified: true,
      email: 'ana@example.com',
    });
    await Promise.all([first, second]);

    expect(session.ready()).toBe(true);
    expect(session.user()).toEqual({
      display_name: 'Ana Invented',
      role: 'player',
      email_verified: true,
    });
    expect(JSON.stringify(session.user())).not.toContain('ana@example.com');
    http.verify();
  });

  it('treats a 401 as nobody signed in, and is still ready', async () => {
    const { session, http } = setup();
    const loading = session.ensureLoaded();
    await settle();
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await loading;
    expect(session.ready()).toBe(true);
    expect(session.signedIn()).toBe(false);
  });

  it('sends the email and password in the body, never in the address', async () => {
    const { session, http } = setup();
    const done = session.logIn('ana@example.com', 'a-made-up-password');
    await settle();
    const request = http.expectOne('/api/auth/login');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'ana@example.com',
      password: 'a-made-up-password',
    });
    expect(request.request.urlWithParams).toBe('/api/auth/login');
    request.flush({ display_name: 'Ana Invented', role: 'player', email_verified: false });
    await done;
    expect(session.signedIn()).toBe(true);
    expect(session.user()?.display_name).toBe('Ana Invented');
  });

  it('stays signed out when the log-in fails', async () => {
    const { session, http } = setup();
    const done = session.logIn('ana@example.com', 'wrong');
    await settle();
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(done).rejects.toBeTruthy();
    expect(session.signedIn()).toBe(false);
  });

  it('forgets the person on log-out even if the request fails', async () => {
    const { session, http } = setup();
    const login = session.logIn('a@example.com', 'x');
    await settle();
    http
      .expectOne('/api/auth/login')
      .flush({ display_name: 'A', role: 'scout', email_verified: true });
    await login;

    const out = session.logOut();
    await settle();
    http.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'Error' });
    await expect(out).rejects.toBeTruthy();
    expect(session.signedIn()).toBe(false);
  });

  it('writes nothing to localStorage or sessionStorage', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');
    const { session, http } = setup();
    const login = session.logIn('a@example.com', 'x');
    await settle();
    http
      .expectOne('/api/auth/login')
      .flush({ display_name: 'A', role: 'scout', email_verified: true });
    await login;
    expect(local).not.toHaveBeenCalled();
    local.mockRestore();
  });

  it('sends each one-time link call to its own address', async () => {
    const { session, http } = setup();
    const calls: [Promise<string>, string, unknown][] = [
      [
        session.requestReset('a@example.com'),
        '/api/auth/password-reset/request',
        { email: 'a@example.com' },
      ],
      [
        session.confirmReset('t'.repeat(43), 'new-made-up-password'),
        '/api/auth/password-reset/confirm',
        { token: 't'.repeat(43), password: 'new-made-up-password' },
      ],
      [session.requestVerification(), '/api/auth/email-verification/request', {}],
      [
        session.confirmVerification('t'.repeat(43)),
        '/api/auth/email-verification/confirm',
        { token: 't'.repeat(43) },
      ],
    ];
    await settle();
    for (const [done, url, body] of calls) {
      const request = http.expectOne(url);
      expect(request.request.body).toEqual(body);
      expect(request.request.urlWithParams).toBe(url);
      request.flush({ message: 'ok' });
      await expect(done).resolves.toBe('ok');
    }
  });
});
