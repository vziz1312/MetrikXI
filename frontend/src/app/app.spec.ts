import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

// An invented player, as GET /talents/{id} answers.
const PROFILE = {
  public_id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  display_name: 'Ziad Invented',
  position: 'LW',
  secondary_positions: [],
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  height_cm: null,
  pace: null,
  dribbling: null,
  passing: null,
  finishing: null,
  physical: null,
  bio: null,
  signal: { status: null, play_areas: [], available_from: null, open_to_trials: false },
  clips: [],
};

async function openApp(me: object | null = null) {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const page = fixture.nativeElement as HTMLElement;
  const go = async (url: string) => {
    const http = TestBed.inject(HttpTestingController);
    // Log in and Sign up ask who is signed in before they open: `me`, or nobody.
    const navigating = router.navigateByUrl(url);
    await new Promise((done) => setTimeout(done));
    http
      .match('/api/auth/me')
      .forEach((r) =>
        me ? r.flush(me) : r.flush({}, { status: 401, statusText: 'Unauthorized' }),
      );
    await navigating;
    fixture.detectChanges();
    // Open talent profiles: the one with this ID exists, any other does not.
    http
      .match((request) => request.url.startsWith('/api/talents/'))
      .forEach((request) =>
        request.request.url.toLowerCase().endsWith('950e')
          ? request.flush(PROFILE)
          : request.flush(null, { status: 404, statusText: 'Not Found' }),
      );
    // The Talents list: empty.
    http
      .match((request) => request.url === '/api/talents')
      .forEach((request) => request.flush({ items: [], has_next: false }));
    // A scout's requests: none sent.
    http.match('/api/scout/requests').forEach((request) => request.flush({ items: [] }));
    // Their Shadow XI: not read here, only its address is looked at.
    http
      .match('/api/scout/shadow-xi')
      .forEach((request) => request.flush(null, { status: 500, statusText: 'Error' }));
    await fixture.whenStable();
  };
  await go('/');
  return { page, go };
}

describe('App routes', () => {
  const pages = [
    ['/', 'Every talentdeserves a scout.'], // a line break, not a space
    ['/how-it-works', 'How it works.'],
    ['/rules', 'Rules.'],
    ['/privacy', 'Privacy notice.'],
    ['/open-talent', 'Log in'], // scouts only: a visitor is asked to log in
    ['/open-talent/profile', 'Pick your side.'], // a visitor is invited to sign up
    ['/login', 'Log in'],
    ['/register', 'Pick your side.'],
    ['/forgot-password', 'Lost the ball?'],
    ['/reset-password', 'A fresh start.'],
    ['/verify-email', 'One more step.'],
    ['/no-such-page', 'Offside.'],
  ];

  it.each(pages)('%s shows "%s"', async (url, heading) => {
    const { page, go } = await openApp();
    await go(url);
    expect(page.querySelector('main h1')?.textContent?.trim()).toBe(heading);
  });

  // A themed headline always has a plain sentence under it.
  it.each([
    ['/forgot-password', 'Reset your password.'],
    ['/reset-password', 'Choose a new password.'],
    ['/verify-email', 'Confirm your email address.'],
  ])('%s has the plain line "%s" under its headline', async (url, line) => {
    const { page, go } = await openApp();
    await go(url);
    expect(page.querySelector('main .lead')?.textContent?.trim()).toBe(line);
  });

  it('says exactly what the Log in button and the sign-up link do', async () => {
    const { page, go } = await openApp();
    await go('/login');
    expect(page.querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Log in');
    expect(page.querySelector('form a[href="/register"]')?.textContent?.trim()).toBe(
      'Pick your side',
    );
  });

  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it.each([
    [`/open-talent/${ID}`, 'ZiadInvented.'],
    [`/open-talent/${ID.toUpperCase()}`, 'ZiadInvented.'],
    [`/open-talent/${ID}/twins`, 'Log in'],
    ['/open-talent/profile/edit', 'Log in'],
    ['/open-talent/profile/quiz', 'Log in'],
    ['/open-talent/profile/signal', 'Log in'],
    ['/open-talent/00000000-0000-4000-8000-000000000000', 'Offside.'], // the API says 404
    ['/open-talent/dashboard', 'Offside.'],
    ['/open-talent/not-an-id', 'Offside.'],
    [`/open-talent/${ID}0`, 'Offside.'],
    ['/__design/home', 'Offside.'], // the artboard pages are not on the real site
    ['/__design/offside', 'Offside.'],
    // The Pro database was removed: its old addresses lead nowhere.
    ['/pro/players', 'Offside.'],
    ['/pro/players/7', 'Offside.'],
    ['/pro/players/7/similar', 'Offside.'],
    ['/pro/compare', 'Offside.'],
    ['/pro/shortlists', 'Offside.'],
    ['/pro/reports', 'Offside.'],
    ['/about-data', 'Offside.'],
  ])('for a visitor %s shows "%s"', async (url, heading) => {
    const { page, go } = await openApp();
    await go(url);
    expect(page.querySelector('main h1')?.textContent?.trim()).toBe(heading);
  });

  it('asks search engines not to list anything under /open-talent, and only there', async () => {
    const { go } = await openApp();
    const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

    await go(`/open-talent/${ID}`);
    expect(robots()).toBe('noindex');
    await go('/rules');
    expect(robots()).toBeUndefined();
    await go('/privacy');
    expect(robots()).toBeUndefined();
    await go('/open-talent/no-such-page');
    expect(robots()).toBe('noindex');
  });

  it('asks search engines not to list the list either, with filters or without', async () => {
    const scout = {
      display_name: 'Sam Scout',
      role: 'scout',
      email_verified: true,
      scout_verified: true,
    };
    const { go } = await openApp(scout);
    const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

    for (const url of ['/open-talent', '/open-talent?foot=left']) {
      await go(url);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(robots()).toBe('noindex');
    }
  });

  it.each([
    ['/account', 'scout'],
    [`/open-talent/${ID}/request`, 'scout'],
    ['/open-talent/requests', 'player'],
    ['/scout/requests', 'scout'],
    ['/scout/shadow-xi', 'scout'],
  ])('asks search engines not to list %s', async (url, role) => {
    const { go } = await openApp({
      display_name: 'Sam Scout',
      role,
      email_verified: true,
      scout_verified: true,
    });
    await go(url);

    expect(TestBed.inject(Router).url).toBe(url);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  // A link page carries a one-time token, so it has no reason to be listed (row b).
  it.each(['/forgot-password', '/reset-password', '/verify-email'])(
    '%s asks search engines not to list it, and has no footer',
    async (url) => {
      const { page, go } = await openApp();
      const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

      await go('/');
      expect(robots()).toBeUndefined();
      await go(url);
      expect(robots()).toBe('noindex');
      expect(page.querySelector('main')?.classList).toContain('mx-canvas-main');
      expect(page.querySelector('mx-footer, mx-canvas-footer')).toBeNull();
      expect(page.querySelectorAll('h1')).toHaveLength(1);
      expect(page.querySelector('a[href="/login"]')).not.toBeNull();
    },
  );

  it('asks search engines not to list the not-found page or Log in', async () => {
    const { go } = await openApp();
    const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

    await go('/no-such-page');
    expect(robots()).toBe('noindex');
    await go('/login');
    expect(robots()).toBe('noindex');
    await go('/login?expired=1');
    expect(robots()).toBe('noindex');
    await go('/');
    expect(robots()).toBeUndefined();
  });

  it.each([
    '/login',
    '/login?registered=1',
    '/login?reset=1',
    '/login?expired=1',
    '/register',
    '/register?role=scout',
  ])(
    '%s is drawn from its artboard, with no footer, and is not listed by search engines',
    async (url) => {
      const { page, go } = await openApp();
      await go(url);

      expect(page.querySelector('main')?.classList).toContain('mx-canvas-main');
      expect(page.querySelector('mx-footer, mx-canvas-footer')).toBeNull();
      expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
        'noindex',
      );
    },
  );

  it('draws the not-found page as its artboard does: canvas styles and no footer', async () => {
    const { page, go } = await openApp();
    await go('/no-such-page');
    expect(page.querySelector('main')?.classList).toContain('mx-canvas-main');
    expect(page.querySelector('mx-footer, mx-canvas-footer')).toBeNull();
    expect(page.textContent).not.toContain('Search talents');
    expect(page.textContent).not.toContain('Match-day states');
  });

  it('keeps the older styles and footer on pages without an artboard', async () => {
    // /admin is a placeholder: the Forgot, Reset and Confirm pages were the last with a page of their own.
    const { page, go } = await openApp({
      display_name: 'Ada Admin',
      role: 'admin',
      email_verified: true,
    });
    await go('/admin');
    expect(page.querySelector('main')?.classList).toContain('mx-legacy');
    expect(page.querySelector('main')?.classList).not.toContain('mx-canvas');
    expect(page.querySelector('mx-footer')?.classList).toContain('mx-legacy');
    expect(page.querySelector('mx-canvas-footer')).toBeNull();
    expect(page.querySelector('mx-nav')?.classList).toContain('mx-canvas');
  });

  it.each([
    ['/', 'MetrikXI'],
    ['/how-it-works', 'How it works · MetrikXI'],
    ['/rules', 'Rules · MetrikXI'],
    ['/privacy', 'Privacy notice · MetrikXI'],
  ])('%s is titled "%s" and has the canvas footer with its three links', async (url, title) => {
    const { page, go } = await openApp();
    await go(url);

    expect(TestBed.inject(Title).getTitle()).toBe(title);
    expect(page.querySelector('mx-footer')).toBeNull();
    const footer = Array.from(page.querySelectorAll('mx-canvas-footer a'), (a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    expect(footer).toEqual([
      ['How it works', '/how-it-works'],
      ['Rules', '/rules'],
      ['Privacy notice', '/privacy'],
    ]);
  });

  it.each(['/', '/how-it-works', '/rules', '/privacy', '/login', '/register'])(
    '%s has no Pro link and no link that goes nowhere',
    async (url) => {
      const { page, go } = await openApp();
      await go(url);

      const addresses = Array.from(page.querySelectorAll('a'), (a) => a.getAttribute('href')!);
      expect(addresses.filter((href) => /^\/(pro|about-data)/.test(href))).toEqual([]);
      // "#main" is the skip link.
      expect(addresses.filter((href) => href.startsWith('#') && href !== '#main')).toEqual([]);
    },
  );

  it('sets a title for each page', async () => {
    const { go } = await openApp();
    await go('/login');
    expect(TestBed.inject(Title).getTitle()).toBe('Log in · MetrikXI');
  });
});

describe('App focus', () => {
  it('leaves focus alone on first load and moves it to the content afterwards', async () => {
    const { page, go } = await openApp();
    document.body.appendChild(page);
    const main = page.querySelector('main');
    expect(document.activeElement).not.toBe(main);

    await go('/rules');
    expect(document.activeElement).toBe(main);
    page.remove();
  });

  it('keeps focus where it is when only the query changes', async () => {
    const { page, go } = await openApp();
    document.body.appendChild(page);
    await go('/login');
    const box = page.querySelector<HTMLInputElement>('#login-email')!;
    box.focus();

    await go('/login?returnUrl=%2Frules');
    expect(document.activeElement).toBe(box);
    page.remove();
  });

  it('skip link focuses the content without leaving the page', async () => {
    const { page } = await openApp();
    document.body.appendChild(page);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    page.querySelector('.skip')!.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(page.querySelector('main'));
    page.remove();
  });
});
