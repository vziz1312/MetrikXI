import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';
import { NotFound } from './not-found';

const PROVIDERS = [provideRouter([]), provideHttpClient(), provideHttpClientTesting()];

function render(search?: boolean) {
  TestBed.configureTestingModule({ providers: PROVIDERS });
  const fixture = TestBed.createComponent(NotFound);
  fixture.componentRef.setInput('search', search);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const links = (page: HTMLElement) =>
  Array.from(page.querySelectorAll('a'), (a) => [a.textContent?.trim(), a.getAttribute('href')]);

describe('Offside', () => {
  it('says what the artboard says', () => {
    const page = render();
    expect(page.querySelector('.eyebrow')?.textContent).toBe('Error 404');
    expect(page.querySelector('h1')?.textContent).toBe('Offside.');
    expect(page.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'This page was past the last defender when the ball was played. Get back onside and try again.',
    );
    expect(page.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Offside line drawing: an attacker past the last defender',
    );
  });

  it('has only Back to kick-off for a visitor', () => {
    expect(links(render())).toEqual([['Back to kick-off', '/']]);
  });

  it.each([
    ['scout', true],
    ['admin', true],
    ['player', false],
  ])('offers a %s "Search talents": %s', async (role, offered) => {
    TestBed.configureTestingModule({ providers: PROVIDERS });
    const asking = TestBed.inject(AuthSession).refresh();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/auth/me')
      .flush({ display_name: 'Sam Invented', role, email_verified: true, scout_verified: false });
    await asking;

    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();

    const found = links(fixture.nativeElement).map(([label]) => label);
    expect(found.includes('Search talents')).toBe(offered);
  });

  it('can show Search talents as drawn', () => {
    expect(links(render(true))).toEqual([
      ['Back to kick-off', '/'],
      ['Search talents', '/open-talent'],
    ]);
  });
});
