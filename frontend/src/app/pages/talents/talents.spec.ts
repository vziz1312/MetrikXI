import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { Talents } from './talents';

function render() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Talents);
  fixture.detectChanges();
  return { page: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
}

describe('Talents explainer', () => {
  it('has one heading, with the approved words', () => {
    const { page } = render();
    const headings = page.querySelectorAll('h1, h2, h3');
    expect(headings.length).toBe(1);
    expect(headings[0].textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Talent search is for scouts.',
    );
  });

  it('says the approved sentences', () => {
    const lines = Array.from(render().page.querySelectorAll('.line'), (p) =>
      p.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(lines).toEqual([
      'Players publish their profile on MetrikXI.',
      'Scouts who are logged in and verified can search them.',
      'Want to be found? Join as a talent.',
      'Are you a scout? Create your account. MetrikXI checks each scout by hand before you can search.',
    ]);
  });

  it('has three buttons that open Sign up as a talent, Sign up as a scout and Log in', () => {
    const buttons = Array.from(render().page.querySelectorAll('a'), (a) => [
      a.textContent!.trim(),
      a.getAttribute('href'),
    ]);
    expect(buttons).toEqual([
      ['Join as a talent', '/register?role=player'],
      ['I’m a scout', '/register?role=scout'],
      ['Log in', '/login'],
    ]);
  });

  it('shows no profile: no list, no picture, no number', () => {
    const { page } = render();
    expect(page.querySelector('img, svg, ul, ol, table, mx-matchday-card')).toBeNull();
    expect(page.textContent).not.toMatch(/\d/);
  });

  it('makes no request at all', () => {
    const { http } = render();
    http.expectNone(() => true);
    http.verify();
  });
});

describe('the /talents route', () => {
  const route = routes.find((r) => r.path === 'talents')!;

  it('is public and asks search engines not to list it', () => {
    expect(route).toBeDefined();
    expect(route.data!['layout']).toEqual({ canvas: true, noindex: true });
    expect(route.canActivate).toHaveLength(1);
  });

  it('has no footer, like Log in', () => {
    expect((route.data!['layout'] as { footer?: boolean }).footer).toBeUndefined();
  });
});
