import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Account } from '../../auth/auth-session';
import { Nav } from './nav';

// Every person here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true };
const ADMIN: Account = { display_name: 'Alex Admin', role: 'admin', email_verified: true };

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

describe('Nav groups', () => {
  it('puts Open talent first, then Pro database, as two separate groups', async () => {
    const { page } = await render();

    const groups = Array.from(page.querySelectorAll('.group__label'), (p) => p.textContent);
    expect(groups).toEqual(['Open talent', 'Pro database']);
    expect(links(page, '.group--pro')).toEqual([
      ['Scout', '/pro/players'],
      ['Face-off', '/pro/compare'],
      ['Shadow XI', '/pro/shortlists'],
      ['Reports', '/pro/reports'],
    ]);
    expect(links(page, '.group--talent')).toEqual([
      ['Talents', '/open-talent'],
      ['Join as player', '/open-talent/profile'],
    ]);
  });

  it('shows Join as player to visitors and admins', async () => {
    for (const me of [null, ADMIN]) {
      TestBed.resetTestingModule();
      const { page } = await render(me);
      expect(labels(page, '.group--talent')).toEqual(['Talents', 'Join as player']);
    }
  });

  it('calls it My profile for a player, with the same address', async () => {
    const { page } = await render(PLAYER);
    expect(links(page, '.group--talent')).toEqual([
      ['Talents', '/open-talent'],
      ['My profile', '/open-talent/profile'],
    ]);
  });

  it('hides it from a scout', async () => {
    const { page } = await render(SCOUT);
    expect(labels(page, '.group--talent')).toEqual(['Talents']);
    expect(page.textContent).not.toContain('Join as player');
    expect(page.textContent).not.toContain('My profile');
  });

  it('keeps Pro links the same for everyone', async () => {
    for (const me of [null, PLAYER, SCOUT, ADMIN]) {
      TestBed.resetTestingModule();
      const { page } = await render(me);
      expect(labels(page, '.group--pro')).toEqual(['Scout', 'Face-off', 'Shadow XI', 'Reports']);
    }
  });
});

describe('Nav account area', () => {
  it('shows nothing until /auth/me has answered, so it does not flicker', async () => {
    const { page, http, refresh } = await render('pending');
    const account = page.querySelector('.account')!;

    expect(account.getAttribute('aria-busy')).toBe('true');
    expect(account.querySelectorAll('a, button')).toHaveLength(0);
    expect(account.querySelector('.account__pending')).not.toBeNull();
    // The slot for Join as player / My profile is held, hidden from everyone.
    expect(page.querySelectorAll('.link--pending')).toHaveLength(1);
    expect(page.querySelector('.link--pending')?.closest('li')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(links(page, '.group--talent')).toEqual([['Talents', '/open-talent']]);

    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await refresh();
    expect(account.getAttribute('aria-busy')).toBe('false');
    expect(page.querySelector('.link--pending')).toBeNull();
  });

  it('keeps Log in and a coral Sign up for a visitor', async () => {
    const { page } = await render(null);

    expect(links(page, '.account')).toEqual([
      ['Log in', '/login'],
      ['Sign up', '/register'],
    ]);
    expect(page.querySelector('.mx-button--primary')?.textContent?.trim()).toBe('Sign up');
    expect(page.querySelector('.me')).toBeNull();
  });

  it('replaces them with an account menu for someone signed in', async () => {
    const { page } = await render(PLAYER);

    expect(links(page, '.account')).toEqual([]);
    const button = page.querySelector<HTMLButtonElement>('.me__button')!;
    expect(button.textContent?.replace(/\s+/g, ' ').trim()).toBe('Ana Invented Player');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('never shows the email address', async () => {
    const { page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    expect(page.textContent).not.toContain('private@example.com');
  });

  it.each([
    ['player', PLAYER, 'Player'],
    ['scout', SCOUT, 'Scout'],
    ['admin', ADMIN, 'Admin'],
  ])('says the role for a %s and offers Log out', async (_name, me, role) => {
    const { fixture, page } = await render(me);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();

    const panel = page.querySelector('#account-panel')!;
    expect(panel.querySelector('.me__who')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `Signed in as ${role}`,
    );
    expect(panel.querySelector<HTMLButtonElement>('.me__logout')?.textContent?.trim()).toBe(
      'Log out',
    );
    expect(page.querySelector('.me__button')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('offers the Admin link to admins only', async () => {
    for (const [me, expected] of [
      [ADMIN, true],
      [PLAYER, false],
      [SCOUT, false],
    ] as const) {
      TestBed.resetTestingModule();
      const { fixture, page } = await render(me);
      page.querySelector<HTMLButtonElement>('.me__button')!.click();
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
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();
    expect(links(page, '#account-panel')).toEqual([['Confirm your email', '/verify-email']]);
  });

  it('closes with Escape and returns focus to its button', async () => {
    const { fixture, page } = await render(PLAYER);
    document.body.appendChild(page);
    // On a phone the menu is hidden until opened, and a hidden button cannot take focus.
    page.querySelector<HTMLButtonElement>('.toggle')!.click();
    fixture.detectChanges();
    const button = page.querySelector<HTMLButtonElement>('.me__button')!;
    button.click();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.me__logout')!.focus();

    page
      .querySelector('.me__logout')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(page.querySelector('#account-panel')).toBeNull();
    expect(document.activeElement).toBe(button);
    page.remove();
  });

  it('closes when someone clicks elsewhere on the page', async () => {
    const { fixture, page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).not.toBeNull();

    document.body.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('stays open for a click inside it', async () => {
    const { fixture, page } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();
    page.querySelector<HTMLElement>('.me__who')!.click();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).not.toBeNull();
  });

  it('closes after going to another page', async () => {
    const { fixture, page, router } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();
    await router.navigateByUrl('/anywhere');
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).toBeNull();
  });

  it('logs out: tells the API, goes Home and shows Log in again', async () => {
    const { fixture, page, http, refresh, router } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>('.me__logout')!.click();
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
    expect(labels(page, '.group--talent')).toEqual(['Talents', 'Join as player']);
  });

  it('logs out here even when the request fails', async () => {
    const { fixture, page, http, refresh } = await render(PLAYER);
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>('.me__logout')!.click();
    await settle();
    http.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'Error' });
    await refresh();

    expect(links(page, '.account')[0]).toEqual(['Log in', '/login']);
  });

  it('truncates a very long name in the button, not the layout', async () => {
    const { page } = await render({ ...PLAYER, display_name: 'A'.repeat(80) });
    expect(page.querySelector('.me__name')?.textContent).toBe('A'.repeat(80));
    // The full name is in the text (for screen readers); CSS cuts what is drawn.
  });
});

describe('Nav menu button', () => {
  it('opens with the Menu button and closes with Escape', async () => {
    const { fixture, page } = await render();
    const button = page.querySelector<HTMLButtonElement>('.toggle')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(page.querySelector('nav')?.classList).toContain('menu--open');

    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the account menu first, then the Menu', async () => {
    const { fixture, page } = await render(PLAYER);
    document.body.appendChild(page);
    const toggle = page.querySelector<HTMLButtonElement>('.toggle')!;
    toggle.click();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.me__button')!.click();
    fixture.detectChanges();

    const escape = () =>
      page.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    escape();
    fixture.detectChanges();
    expect(page.querySelector('#account-panel')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    escape();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    page.remove();
  });
});
