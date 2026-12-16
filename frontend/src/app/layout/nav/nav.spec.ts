import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Account } from '../../auth/auth-session';
import { LINKS, chipFor, headerFor } from './header-view';
import { Nav } from './nav';

// Every person here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ADMIN: Account = { display_name: 'Alex Admin', role: 'admin', email_verified: true, scout_verified: false };

@Component({ template: '' })
class Anywhere {}

const settle = () => new Promise<void>((done) => setTimeout(done));

/** me: who /auth/me says is signed in; null is nobody; 'pending' is no answer yet. */
async function render(me: Account | null | 'pending' = null) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Anywhere }]),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const fixture = TestBed.createComponent(Nav);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const refresh = async () => {
    await settle();
    fixture.detectChanges();
  };
  if (me !== 'pending') {
    const request = http.expectOne('/api/auth/me');
    if (me) request.flush({ ...me, email: 'private@example.com' });
    else request.flush({}, { status: 401, statusText: 'Unauthorized' });
    await refresh();
  }
  const page = fixture.nativeElement as HTMLElement;
  return { fixture, page, http, refresh, router: TestBed.inject(Router) };
}

const links = (page: HTMLElement, selector: string) =>
  Array.from(page.querySelectorAll(`${selector} a`), (a) => [
    a.textContent?.trim(),
    a.getAttribute('href'),
  ]);

const labels = (page: HTMLElement, selector: string) =>
  Array.from(page.querySelectorAll(`${selector} a`), (a) => a.textContent?.trim());

describe('Header links', () => {
  it('shows a visitor How it works, Talents and Rules', async () => {
    const { page } = await render();

    expect(links(page, '.pills')).toEqual([
      ['How it works', '/how-it-works'],
      ['Talents', '/talents'],
      ['Rules', '/rules'],
    ]);
  });

  it.each([
    ['/how-it-works', ['page', null, null]],
    ['/talents', [null, 'page', null]],
    ['/open-talent', [null, null, null]],
    ['/open-talent/0f8fad5b-d9cb-469f-a165-70867728950e', [null, 'true', null]],
    ['/rules', [null, null, 'page']],
    ['/', [null, null, null]],
  ])('on %s highlights the page a visitor is on', async (url, current) => {
    const { fixture, page, router } = await render();
    await router.navigateByUrl(url);
    fixture.detectChanges();

    const pills = Array.from(page.querySelectorAll('.pills a'));
    expect(pills.map((a) => a.getAttribute('aria-current'))).toEqual(current);
  });

  it('shows a scout "Discover", highlighted on the list and on a profile', async () => {
    const { fixture, page, router } = await render(SCOUT);
    expect(links(page, '.pills')).toEqual([
      ['Discover', '/open-talent'],
      ['Requests', '/scout/requests'],
      ['Shadow XI', '/scout/shadow-xi'],
    ]);

    for (const [url, current] of [
      ['/open-talent?foot=left', 'page'],
      ['/open-talent/0f8fad5b-d9cb-469f-a165-70867728950e', 'true'],
      ['/open-talent/0f8fad5b-d9cb-469f-a165-70867728950e/request', 'true'],
      ['/open-talent/profile', null],
    ] as const) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      expect(page.querySelector('.pills a')!.getAttribute('aria-current')).toBe(current);
    }
  });

  it.each([
    ['waiting to be verified', { ...SCOUT, scout_verified: false }],
    ['with an unconfirmed email', { ...SCOUT, email_verified: false, scout_verified: false }],
    ['verified before an email change', { ...SCOUT, email_verified: false }],
  ])('has no Shadow XI link for a scout %s', async (_who, me) => {
    const { page } = await render(me);

    expect(labels(page, '.pills')).toEqual(['Discover', 'Requests']);
    expect(page.querySelector('a[href="/scout/shadow-xi"]')).toBeNull();
  });

  it.each([
    ['/scout/shadow-xi', [null, null, 'page']],
    ['/scout/requests', [null, 'page', null]],
  ])('on %s highlights that link of a verified scout', async (url, current) => {
    const { fixture, page, router } = await render(SCOUT);
    await router.navigateByUrl(url);
    fixture.detectChanges();

    const pills = Array.from(page.querySelectorAll('.pills a'));
    expect(pills.map((a) => a.getAttribute('aria-current'))).toEqual(current);
  });

  it.each([
    ['a player', PLAYER],
    ['a visitor', null],
  ])('has no Shadow XI link for %s', async (_who, me) => {
    const { page } = await render(me);

    expect(page.textContent).not.toContain('Shadow XI');
  });

  it('shows an admin no link yet', async () => {
    const { page } = await render(ADMIN);
    expect(page.querySelector('.pills')).toBeNull();
  });

  it.each([
    ['a scout', SCOUT],
    ['an admin', ADMIN],
  ])('shows %s no link that leads to a page not built yet, and no Pro link', async (_who, me) => {
    const { fixture, page } = await render(me);
    page.querySelector<HTMLButtonElement>('.chip')?.click();
    fixture.detectChanges();

    const addresses = Array.from(page.querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(addresses.filter((href) => href?.startsWith('/pro'))).toEqual([]);
    for (const address of addresses) {
      const live = ['/', '/open-talent', '/account', '/admin', '/verify-email'];
      live.push('/scout/requests', '/scout/shadow-xi');
      expect(live).toContain(address);
    }
  });

  it('shows a player "My profile", the one page of theirs that works', async () => {
    const { page } = await render(PLAYER);

    expect(links(page, '.pills')).toEqual([
      ['My profile', '/open-talent/profile'],
      ['Requests', '/open-talent/requests'],
    ]);
  });

  it.each([
    ['/open-talent/profile', 'page'],
    ['/open-talent/profile/edit', 'true'],
    ['/open-talent/profile/edit?step=review', 'true'],
    ['/open-talent/profile/quiz', null],
    ['/open-talent/profile/signal', null],
    ['/', null],
  ])('on %s highlights "My profile": %s', async (url, current) => {
    const { fixture, page, router } = await render(PLAYER);
    await router.navigateByUrl(url);
    fixture.detectChanges();

    const link = page.querySelector('.pills a')!;
    expect(link.getAttribute('aria-current')).toBe(current);
    expect(link.classList.contains('pill--current')).toBe(current !== null);
  });

  it('plans each role the links its artboard draws, in order', () => {
    const labels = Object.entries(LINKS).map(([role, links]) => [role, links.map((l) => l.label)]);
    expect(Object.fromEntries(labels)).toEqual({
      guest: ['How it works', 'Talents', 'Rules'],
      player: ['Dashboard', 'My profile', 'Requests', 'Challenges', 'Messages'],
      scout: ['Discover', 'Requests', 'Dashboard', 'Shadow XI', 'Briefs', 'Messages'],
      admin: ['Moderation', 'Scouts', 'Reports'],
    });
    expect(
      Object.values(LINKS)
        .flat()
        .some((l) => l.path.startsWith('/pro')),
    ).toBe(false);
  });

  it('never shows the artboard note or the bell on the real site', async () => {
    for (const me of [null, PLAYER, SCOUT, ADMIN]) {
      TestBed.resetTestingModule();
      const { page } = await render(me);
      expect(page.textContent).not.toContain('Concept');
      expect(page.querySelector('.note, .bell')).toBeNull();
      expect(headerFor(true, me).note).toBeUndefined();
    }
  });

  it('draws the artboard header when the design build hands it one', async () => {
    const { fixture, page } = await render(null);
    fixture.componentRef.setInput('fixed', {
      links: [{ label: 'My profile', current: true }],
      note: 'A note',
      bell: true,
      account: { initials: 'AT', label: 'Amine', tone: 'player' },
    });
    fixture.detectChanges();

    expect(page.querySelector('.pill--current')?.textContent).toBe('My profile');
    expect(page.querySelector('.note')?.textContent).toBe('A note');
    expect(page.querySelector('.bell')).not.toBeNull();
    expect(page.querySelector('.log-in')).toBeNull();
  });
});

describe('Header chip', () => {
  const chip = (display_name: string, role: string) =>
    chipFor({ display_name, role, email_verified: true, scout_verified: false });

  it.each([
    ['Amine Trabelsi', 'player', 'AT', 'Amine'],
    ['  amine   ben salah ', 'player', 'AB', 'amine'],
    ['Zico', 'player', 'ZI', 'Zico'],
    ['🦁 Leo', 'player', '🦁L', '🦁'],
    ['Sami Gharbi', 'scout', 'SC', 'Sami · Scout'],
    ['Whoever', 'admin', 'AD', 'Admin'],
  ])('for "%s" (%s) reads %s %s', (name, role, initials, label) => {
    expect(chip(name, role)).toMatchObject({ initials, label });
  });
});

describe('Nav account area', () => {
  it('shows nothing until /auth/me has answered, so it does not flicker', async () => {
    const { page, http, refresh } = await render('pending');
    const account = page.querySelector('.account')!;

    expect(account.getAttribute('aria-busy')).toBe('true');
    expect(account.querySelectorAll('a, button')).toHaveLength(0);
    expect(account.querySelector('.pending')).not.toBeNull();
    expect(page.querySelector('.pills')).toBeNull();

    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await refresh();
    expect(account.getAttribute('aria-busy')).toBe('false');
    expect(page.querySelector('.pending')).toBeNull();
  });

  it('keeps Log in and a coral Sign up for a visitor', async () => {
    const { page } = await render(null);

    expect(links(page, '.account')).toEqual([
      ['Log in', '/login'],
      ['Sign up', '/register'],
    ]);
    expect(page.querySelector('.sign-up')?.textContent?.trim()).toBe('Sign up');
    expect(page.querySelector('.chip')).toBeNull();
  });

  it.each([
    [
      '/open-talent/0f8fad5b-d9cb-469f-a165-70867728950e',
      '/login?returnUrl=%2Fopen-talent%2F0f8fad5b-d9cb-469f-a165-70867728950e',
    ],
    ['/open-talent/0f8fad5b-d9cb-469f-a165-70867728950e/twins', '/login'],
    ['/open-talent/not-an-id', '/login'],
    ['/rules?returnUrl=https:%2F%2Fevil.example', '/login'],
    ['/%2F%2Fevil.example', '/login'],
  ])('on %s "Log in" goes to %s', async (url, address) => {
    const { fixture, page, router } = await render(null);
    await router.navigateByUrl(url);
    fixture.detectChanges();

    expect(page.querySelector('.log-in')?.getAttribute('href')).toBe(address);
  });

  it('replaces them with an account menu for someone signed in', async () => {
    const { page } = await render(PLAYER);

    expect(links(page, '.account')).toEqual([]);
    const button = page.querySelector<HTMLButtonElement>('.chip')!;
    expect(button.querySelector('.avatar')?.textContent?.trim()).toBe('AI');
    expect(button.querySelector('.chip__label')?.textContent).toBe('Ana');
    expect(button.getAttribute('aria-label')).toBe('Ana, account menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('never shows the email address', async () => {
    const { page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    expect(page.textContent).not.toContain('private@example.com');
  });

  it.each([
    ['player', PLAYER, 'Player'],
    ['scout', SCOUT, 'Scout'],
    ['admin', ADMIN, 'Admin'],
  ])('says the role for a %s and offers Log out', async (_name, me, role) => {
    const { fixture, page } = await render(me);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();

    const panel = page.querySelector('#account-panel')!;
    expect(panel.querySelector('.panel__who')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `${role} account`,
    );
    expect(panel.querySelector<HTMLButtonElement>('.panel__logout')?.textContent?.trim()).toBe(
      'Log out',
    );
    expect(page.querySelector('.chip')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('offers the Admin link to admins only', async () => {
    for (const [me, expected] of [
      [ADMIN, true],
      [PLAYER, false],
      [SCOUT, false],
    ] as const) {
      TestBed.resetTestingModule();
      const { fixture, page } = await render(me);
      page.querySelector<HTMLButtonElement>('.chip')!.click();
      fixture.detectChanges();
      const admin = Array.from(page.querySelectorAll('#account-panel a')).filter(
        (a) => a.textContent?.trim() === 'Admin',
      );
      expect(admin.length === 1).toBe(expected);
      if (expected) expect(admin[0].getAttribute('href')).toBe('/admin');
    }
  });

  it('points someone with an unconfirmed address to the confirmation page', async () => {
    const { fixture, page } = await render({ ...PLAYER, email_verified: false });
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();
    expect(links(page, '#account-panel')).toEqual([
      ['Confirm your email', '/verify-email'],
      ['Account', '/account'],
    ]);
  });

  it('closes with Escape and returns focus to its button', async () => {
    const { fixture, page } = await render(PLAYER);
    document.body.appendChild(page);
    const button = page.querySelector<HTMLButtonElement>('.chip')!;
    button.click();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.panel__logout')!.focus();

    page
      .querySelector('.panel__logout')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(page.querySelector('#account-panel')).toBeNull();
    expect(document.activeElement).toBe(button);
    page.remove();
  });

  it('closes when someone clicks elsewhere on the page', async () => {
    const { fixture, page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).not.toBeNull();

    document.body.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('stays open for a click inside it', async () => {
    const { fixture, page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();
    page.querySelector<HTMLElement>('.panel__who')!.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).not.toBeNull();
  });

  it('closes after going to another page', async () => {
    const { fixture, page, router } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();
    await router.navigateByUrl('/anywhere');
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('logs out: tells the API, goes Home and shows Log in again', async () => {
    const { fixture, page, http, refresh, router } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>('.panel__logout')!.click();
    await settle();
    const request = http.expectOne('/api/auth/logout');
    expect(request.request.method).toBe('POST');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await refresh();

    expect(router.url).toBe('/');
    expect(links(page, '.account')).toEqual([
      ['Log in', '/login'],
      ['Sign up', '/register'],
    ]);
  });

  it('logs out here even when the request fails', async () => {
    const { fixture, page, http, refresh } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>('.panel__logout')!.click();
    await settle();
    http.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'Error' });
    await refresh();

    expect(links(page, '.account')[0]).toEqual(['Log in', '/login']);
  });

  it('truncates a very long name in the button, not the layout', async () => {
    const { page } = await render({ ...PLAYER, display_name: 'A'.repeat(80) });
    expect(page.querySelector('.chip__label')?.textContent).toBe('A'.repeat(80));
  });
});

describe('The way to the account page', () => {
  const menu = async (me: Account) => {
    const { page, refresh } = await render(me);
    page.querySelector<HTMLButtonElement>('.chip')!.click();
    await refresh();
    return links(page, '.panel');
  };

  it.each([PLAYER, SCOUT])('is in the name menu of a $role', async (me) => {
    expect(await menu(me)).toContainEqual(['Account', '/account']);
  });

  it('is not there for an admin', async () => {
    expect(await menu(ADMIN)).toEqual([['Admin', '/admin']]);
  });
});
