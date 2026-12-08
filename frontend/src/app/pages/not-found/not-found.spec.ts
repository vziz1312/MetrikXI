import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotFound } from './not-found';

function render(search?: boolean) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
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

  it('has only Back to kick-off while searching is not built', () => {
    expect(links(render())).toEqual([['Back to kick-off', '/']]);
  });

  it('can show Search talents as drawn', () => {
    expect(links(render(true))).toEqual([
      ['Back to kick-off', '/'],
      ['Search talents', '/open-talent'],
    ]);
  });
});
