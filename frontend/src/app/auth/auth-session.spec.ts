import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthSession, ME_TIMEOUT_MS } from './auth-session';
import { settle } from './page-harness';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { session: TestBed.inject(AuthSession), http: TestBed.inject(HttpTestingController) };
}

describe('AuthSession when the server is slow or down', () => {
  afterEach(() => vi.useRealTimers());

  it('gives up on /auth/me after a few seconds and shows nobody signed in', async () => {
    const { session, http } = setup();
    vi.useFakeTimers();
    const loading = session.ensureLoaded();
    await vi.advanceTimersByTimeAsync(ME_TIMEOUT_MS - 100);
    expect(session.ready()).toBe(false); // still waiting
    await vi.advanceTimersByTimeAsync(200);
    await loading;
    expect(session.ready()).toBe(true);
    expect(session.signedIn()).toBe(false);
    http.match('/api/auth/me');
  });

  it('asks again next time after a timeout or a network error, but not after a 401', async () => {
    const { session, http } = setup();
    const first = session.ensureLoaded();
    await settle();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'), { status: 0 });
    await first;

    const second = session.ensureLoaded(); // the first one got no answer: ask again
    await settle();
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await second;

    await session.ensureLoaded(); // a 401 is an answer: no third request
    http.expectNone('/api/auth/me');
  });
});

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
      scout_verified: false,
      email: 'ana@example.com',
    });
    await Promise.all([first, second]);

    expect(session.ready()).toBe(true);
    expect(session.user()).toEqual({
      display_name: 'Ana Invented',
      role: 'player',
      email_verified: true,
      scout_verified: false,
    });
    expect(JSON.stringify(session.user())).not.toContain('ana@example.com');
    http.verify();
  });

  it('gives the account email on demand, without keeping it', async () => {
    const { session, http } = setup();
    const first = session.accountEmail();
    http.expectOne('/api/auth/me').flush({ email: 'ana@example.com' });
    expect(await first).toBe('ana@example.com');
    expect(session.user()).toBeNull();
    expect(session.ready()).toBe(false); // it does not count as asking who is signed in

    const second = session.accountEmail(); // asked again: nothing was remembered
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await second).toBeNull();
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
    request.flush({ display_name: 'Ana Invented', role: 'player', email_verified: false, scout_verified: false });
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
      .flush({ display_name: 'A', role: 'scout', email_verified: true, scout_verified: true });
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
      .flush({ display_name: 'A', role: 'scout', email_verified: true, scout_verified: true });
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
