import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Account } from '../../auth/auth-session';
import { Home } from './home';

// Every person here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true };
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

const doors = (page: HTMLElement) =>
  Array.from(page.querySelectorAll('.door'), (door) => [
    door.querySelector('h2')?.textContent,
    door.querySelector('a')?.textContent?.trim(),
    door.querySelector('a')?.getAttribute('href'),
  ]);

describe('Home for a visitor', () => {
  it('starts with "Get seen."', async () => {
    const { page } = await render();
    expect(page.querySelector('h1')?.textContent?.trim().startsWith('Get seen.')).toBe(true);
  });

  it('puts I play first, then I scout, each preselecting its role on sign-up', async () => {
    const { page } = await render();
    expect(doors(page)).toEqual([
      ['I play', 'Build my profile', '/register?role=player'],
      ['I scout', 'Start scouting', '/register?role=scout'],
    ]);
  });

  it('makes I play the primary (coral) door', async () => {
    const { page } = await render();
    expect(page.querySelector('.door:first-child')?.classList).toContain('door--play');
    expect(page.querySelector('.door:last-child')?.classList).toContain('door--scout');
  });

  it('says Talents is opening soon, under the Open talent label', async () => {
    const { page } = await render();
    const eyebrow = page.querySelector('.mx-eyebrow')!;
    expect(eyebrow.textContent).toContain('Open talent');
    expect(eyebrow.querySelector('.soon')?.textContent).toBe('Talents opening soon');
  });

  it('keeps the Pro database as a separate supporting line', async () => {
    const { page } = await render();
    const pro = page.querySelector('.pro')!;
    expect(pro.querySelector('.pro__label')?.textContent).toBe('Pro database');
    expect(pro.textContent).toContain('Back every scouting decision with real data.');
    expect(pro.querySelector('a')?.getAttribute('href')).toBe('/pro/players');
    expect(page.querySelector('.doors')?.contains(pro)).toBe(false);
  });

  it('shows no counts, players or testimonials: the only number is the age limit', async () => {
    const { page } = await render();
    const text = page.querySelector('.mx-page')!.textContent!;
    expect(text.match(/\d+/g)).toEqual(['18']);
    expect(text.toLowerCase()).not.toContain('testimonial');
    expect(page.querySelector('blockquote, [class*="testimonial"]')).toBeNull();
  });

  it('does not show the API status', async () => {
    const { page } = await render();
    expect(page.querySelector('mx-api-status')).toBeNull();
    expect(page.textContent).not.toContain('API reachable');
  });

  it('can pause and restart the moving banner', async () => {
    const { fixture, page } = await render();
    const button = page.querySelector<HTMLButtonElement>('.ticker__pause')!;

    button.click();
    fixture.detectChanges();
    expect(page.querySelector('.ticker')?.classList).toContain('ticker--paused');
    expect(button.textContent).toContain('Play');

    button.click();
    fixture.detectChanges();
    expect(page.querySelector('.ticker')?.classList).not.toContain('ticker--paused');
  });
});

describe('Home while /auth/me has not answered', () => {
  it('draws no doors at all, so nothing flashes by and gets replaced', async () => {
    const { page } = await render('pending');
    expect(page.querySelectorAll('.door')).toHaveLength(0);
    expect(page.querySelector('.doors')?.getAttribute('aria-busy')).toBe('true');
    expect(page.querySelector('h1')).not.toBeNull(); // the rest of the page is there
  });

  it('draws the doors once it answers', async () => {
    const { page, http, refresh } = await render('pending');
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await refresh();
    expect(page.querySelectorAll('.door')).toHaveLength(2);
    expect(page.querySelector('.doors')?.getAttribute('aria-busy')).toBe('false');
  });
});

describe('Home for someone signed in', () => {
  it('shows a player a single My profile door, and no sign-up doors', async () => {
    const { page } = await render(PLAYER);
    expect(doors(page)).toEqual([['My profile', 'Open my profile', '/open-talent/profile']]);
    expect(page.textContent).not.toContain('I play');
    expect(page.textContent).not.toContain('I scout');
  });

  it('shows a scout a single Talents door', async () => {
    const { page } = await render(SCOUT);
    expect(doors(page)).toEqual([['Talents', 'See Talents', '/open-talent']]);
  });

  it('still keeps the Pro database line', async () => {
    const { page } = await render(SCOUT);
    expect(page.querySelector('.pro__label')?.textContent).toBe('Pro database');
  });
});
