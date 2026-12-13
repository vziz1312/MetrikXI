import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Account } from '../../auth/auth-session';
import { Home } from './home';

// Every person here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ADMIN: Account = { display_name: 'Alex Admin', role: 'admin', email_verified: true, scout_verified: false };
const settle = () => new Promise<void>((done) => setTimeout(done));

/** me: who /auth/me says is signed in; null is nobody; 'pending' is no answer yet. */
async function render(me: Account | null | 'pending' = null) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Home);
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
  return { fixture, http, refresh, page: fixture.nativeElement as HTMLElement };
}

const links = (page: HTMLElement) =>
  Array.from(page.querySelectorAll('a'), (a) => [a.textContent?.trim(), a.getAttribute('href')]);
const text = (page: HTMLElement) => page.textContent!.replace(/\s+/g, ' ');

describe('Home for a visitor', () => {
  it('sends each button to Sign up with its side chosen', async () => {
    const { page } = await render();
    expect(links(page)).toEqual([
      ['Join as a talent', '/register?role=player'],
      ['I’m a scout', '/register?role=scout'],
      ['I’m a talent', '/register?role=player'],
      ['I’m a scout', '/register?role=scout'],
    ]);
  });

  it('says the player card is an invented example', async () => {
    const { page } = await render();
    expect(text(page)).toContain('Example card · invented player');
    expect(text(page)).toContain('Amine Trabelsi');
    expect(page.querySelector('[aria-label*="clip"]')).toBeNull(); // there is no clip
  });

  it('says you must be 18 or over', async () => {
    const { page } = await render();
    expect(text(page)).toContain('You must be 18 or over to use MetrikXI.');
    expect(text(page)).not.toContain('for now');
  });

  it('shows nothing about features that do not exist yet', async () => {
    const { page } = await render();
    expect(text(page)).not.toMatch(
      /verified|endorsed|new scout request|wants to see you|more than a profile|see every feature|trial card|matchday challenge|coach|ten minutes/i,
    );
  });

  it('says what a talent does with a request, and promises no chat', async () => {
    const { page } = await render();
    expect(text(page)).toContain('Accept a request, then choose what to share.');
    expect(text(page)).not.toMatch(/coming later|chat/i);
  });

  it('says nothing about the Pro database', async () => {
    const { page } = await render();
    expect(text(page)).not.toMatch(/\bpros?\b|face-off|shadow xi/i);
  });
});

describe('Home while /auth/me has not answered', () => {
  it('draws no buttons, so none swaps places', async () => {
    const { page } = await render('pending');
    expect(page.querySelectorAll('a')).toHaveLength(0);
    expect(page.querySelector('.actions')?.getAttribute('aria-busy')).toBe('true');
    expect(page.querySelector('h1')).not.toBeNull(); // the rest of the page is there
  });

  it('draws them once it answers', async () => {
    const { page, http, refresh } = await render('pending');
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await refresh();
    expect(page.querySelectorAll('a')).toHaveLength(4);
    expect(page.querySelector('.actions')?.getAttribute('aria-busy')).toBe('false');
  });
});

describe('Home for someone signed in', () => {
  it('gives a player one button, to their profile', async () => {
    const { page } = await render(PLAYER);
    expect(links(page)).toEqual([['My profile', '/open-talent/profile']]);
    expect(page.querySelector('.side')).toBeNull();
  });

  it.each([
    ['a scout', SCOUT],
    ['an admin', ADMIN],
  ])('gives %s no sign-up buttons', async (_who, me) => {
    const { page } = await render(me);
    expect(links(page)).toEqual([]);
    expect(page.querySelector('.side')).toBeNull();
  });
});
