import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { authGuard, guestGuard } from './auth-guards';
import { authInterceptor } from './auth-interceptor';
import { AuthSession } from './auth-session';
import { ANA, settle } from './page-harness';

@Component({ template: 'page' })
class Page {}

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      provideRouter([
        { path: '', component: Page },
        { path: 'login', component: Page, canActivate: [guestGuard] },
        { path: 'private', component: Page, canActivate: [authGuard] },
        { path: 'private/:id', component: Page, canActivate: [authGuard] },
      ]),
    ],
  });
  return {
    harness: await RouterTestingHarness.create(),
    http: TestBed.inject(HttpTestingController),
    router: TestBed.inject(Router),
    session: TestBed.inject(AuthSession),
  };
}

async function visit(
  { harness, http }: Awaited<ReturnType<typeof setup>>,
  url: string,
  me: object | null,
) {
  const opening = harness.navigateByUrl(url);
  await settle();
  const request = http.expectOne('/api/auth/me');
  if (me) request.flush(me);
  else request.flush({}, { status: 401, statusText: 'Unauthorized' });
  await opening;
}

describe('route guards', () => {
  it('send someone signed out from a private page to Log in, and remember the page', async () => {
    const t = await setup();
    await visit(t, '/private/7?tab=a', null);
    expect(t.router.url).toBe('/login?returnUrl=%2Fprivate%2F7%3Ftab%3Da');
  });

  it('let someone signed in see a private page', async () => {
    const t = await setup();
    await visit(t, '/private', ANA);
    expect(t.router.url).toBe('/private');
  });

  it('send someone signed in away from Log in', async () => {
    const t = await setup();
    await visit(t, '/login', ANA);
    expect(t.router.url).toBe('/');
  });

  it('let someone signed out see Log in', async () => {
    const t = await setup();
    await visit(t, '/login', null);
    expect(t.router.url).toBe('/login');
  });

  it('ask the API only once for several pages', async () => {
    const t = await setup();
    await visit(t, '/private', ANA);
    await t.harness.navigateByUrl('/');
    await t.harness.navigateByUrl('/private');
    t.http.expectNone('/api/auth/me');
  });
});

describe('authInterceptor', () => {
  async function signedIn() {
    const t = await setup();
    await visit(t, '/private/3', ANA);
    return t;
  }

  it('signs the person out and returns to Log in when a call gets 401', async () => {
    const t = await signedIn();
    t.http.verify();
    TestBed.inject(HttpClient)
      .get('/api/players')
      .subscribe({ error: () => undefined });
    t.http.expectOne('/api/players').flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();

    expect(t.session.signedIn()).toBe(false);
    expect(t.router.url).toBe('/login?returnUrl=%2Fprivate%2F3&expired=1');
  });

  it('leaves the /auth calls to their own pages (a wrong password is a 401 too)', async () => {
    const t = await signedIn();
    TestBed.inject(HttpClient)
      .post('/api/auth/login', {})
      .subscribe({ error: () => undefined });
    t.http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();

    expect(t.session.signedIn()).toBe(true);
    expect(t.router.url).toBe('/private/3');
  });

  it('does nothing about other errors, and the caller still sees them', async () => {
    const t = await signedIn();
    let status = 0;
    TestBed.inject(HttpClient)
      .get('/api/players')
      .subscribe({ error: (e) => (status = e.status) });
    t.http.expectOne('/api/players').flush({}, { status: 500, statusText: 'Error' });
    await settle();

    expect(status).toBe(500);
    expect(t.session.signedIn()).toBe(true);
  });

  it('does not redirect a visitor who was never signed in', async () => {
    const t = await setup();
    await visit(t, '/login', null);
    TestBed.inject(HttpClient)
      .get('/api/players')
      .subscribe({ error: () => undefined });
    t.http.expectOne('/api/players').flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(t.router.url).toBe('/login');
  });
});
