import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BANNED } from './banned-phrases';
import { NOTICE, PRIVACY_VERSION, sentencesOf } from './privacy-notice';
import { Privacy } from './privacy';

function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Privacy);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Privacy page', () => {
  it('shows the notice and nothing else: every line of the file, once, in order', () => {
    const page = render();
    const shown = Array.from(page.querySelectorAll('.intro__lead, .section__line, .section__list li'), (e) =>
      e.textContent!.trim(),
    );
    expect(shown).toEqual(sentencesOf(NOTICE));
  });

  it('has one headline, "Privacy notice.", and the version', () => {
    const page = render();
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Privacy notice.',
    );
    expect(page.querySelector('h1 span')!.textContent).toBe('notice.');
    expect(page.querySelector('.version')!.textContent!.trim()).toBe(`Version ${PRIVACY_VERSION}`);
  });

  it('numbers nine cards 01 to 09, each with its own heading', () => {
    const page = render();
    expect(Array.from(page.querySelectorAll('.number'), (n) => n.textContent)).toEqual(
      ['01', '02', '03', '04', '05', '06', '07', '08', '09'],
    );
    expect(Array.from(page.querySelectorAll('h2'), (h) => h.textContent!.trim())).toEqual(
      NOTICE.sections.map((section) => section.title),
    );
  });

  it.each(BANNED)('shows nothing about %s', (_what, pattern) => {
    expect(render().textContent).not.toMatch(pattern);
  });

  it('has no link and no source tag on the page', () => {
    const page = render();
    expect(page.querySelectorAll('a')).toHaveLength(0);
    expect(page.textContent).not.toMatch(/\[[CLRO][:\]]/);
  });

  it('lists what deleting removes as a list', () => {
    const page = render();
    const lists = page.querySelectorAll('ul');
    expect(lists).toHaveLength(1);
    expect(lists[0].querySelectorAll('li')).toHaveLength(6);
  });
});
