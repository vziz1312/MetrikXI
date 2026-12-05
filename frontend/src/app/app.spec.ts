import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

async function openApp() {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const page = fixture.nativeElement as HTMLElement;
  const go = async (url: string) => {
    await router.navigateByUrl(url);
    // Home asks the API for its health; answer it so the page can settle.
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match('/api/health').forEach((request) => request.flush({ status: 'ok' }));
    http
      .match((request) => request.url === '/api/players')
      .forEach((request) => request.flush({ total: 0, items: [] }));
    // The profile and Orbit pages: answer "no such player".
    http
      .match((request) => /^\/api\/players\/7(\/similar)?$/.test(request.url))
      .forEach((request) => request.flush(null, { status: 404, statusText: 'Not Found' }));
    await fixture.whenStable();
  };
  await go('/');
  return { page, go };
}

describe('App routes', () => {
  const pages = [
    ['/', 'Scout the pros. Or get scouted.'],
    ['/pro/players', 'Pick your next signing.'],
    ['/pro/players/7', 'Player not found'],
    ['/pro/players/7/similar', 'Player not found'],
    ['/pro/compare', 'Face-off'],
    ['/pro/shortlists', 'Build your shadow XI.'],
    ['/pro/reports', 'Reports'],
    ['/open-talent', 'Talents'],
    ['/open-talent/profile', 'Join as player'],
    ['/login', 'Log in'],
    ['/register', 'Sign up'],
    ['/no-such-page', 'Offside'],
  ];

  it.each(pages)('%s shows "%s"', async (url, heading) => {
    const { page, go } = await openApp();
    await go(url);
    expect(page.querySelector('main h1')?.textContent?.trim()).toBe(heading);
  });

  it('sets a title for each page', async () => {
    const { go } = await openApp();
    await go('/pro/compare');
    expect(TestBed.inject(Title).getTitle()).toBe('Face-off · MetrikXI');
  });
});

describe('App focus', () => {
  it('leaves focus alone on first load and moves it to the content afterwards', async () => {
    const { page, go } = await openApp();
    document.body.appendChild(page);
    const main = page.querySelector('main');
    expect(document.activeElement).not.toBe(main);

    await go('/pro/players');
    expect(document.activeElement).toBe(main);
    page.remove();
  });

  it('keeps focus where it is when only the query changes', async () => {
    const { page, go } = await openApp();
    document.body.appendChild(page);
    await go('/pro/players');
    const box = page.querySelector<HTMLInputElement>('input[name="name"]')!;
    box.focus();

    await go('/pro/players?name=test');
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
