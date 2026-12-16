import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Rules, problemLink } from './rules';

function render(drawn = false) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Rules);
  if (drawn) fixture.componentRef.setInput('drawn', true);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Rules', () => {
  it('is headed Rules, not Privacy and rules', () => {
    const heading = render().querySelector('h1')!;
    expect(heading.textContent!.trim()).toBe('Rules.');
    expect(heading.querySelector('span')!.textContent).toBe('Rules.');
  });

  it('points to the privacy notice with an outlined button', () => {
    const page = render();
    const link = page.querySelector('a[href="/privacy"]')!;
    expect(link.textContent).toBe('Read the privacy notice');
    expect(link.classList).toContain('data__button');
    expect(page.textContent).toContain('Your data');
    expect(page.textContent).toContain('What MetrikXI keeps, and who sees it.');
  });

  it('leaves that card out in the design build, which draws only the artboard', () => {
    const page = render(true);
    expect(page.querySelector('a[href="/privacy"]')).toBeNull();
    expect(page.textContent).not.toContain('Your data');
  });

  it('numbers six rules', () => {
    const numbers = Array.from(render().querySelectorAll('.number'), (n) => n.textContent);
    expect(numbers).toEqual(['01', '02', '03', '04', '05', '06']);
  });

  it('says that scouts are checked by hand, and that a check is no guarantee', () => {
    const text = render().textContent!;
    expect(text).toContain('Scouts are checked by hand');
    expect(text).toContain('A check is not a guarantee');
    expect(text).not.toContain('not checked');
  });

  it('says when a scout sees contact details', () => {
    const lines = Array.from(render().querySelectorAll('.rule__line'), (e) =>
      e.textContent!.trim(),
    );
    expect(lines[1]).toBe(
      'Your email and date of birth. A scout sees contact details only if you share them after accepting their request.',
    );
  });

  it('heads the second rule with what stays private, not what nobody sees', () => {
    const titles = Array.from(render().querySelectorAll('.rule__title'), (e) =>
      e.textContent!.trim(),
    );
    expect(titles[1]).toBe('What stays private');
    expect(titles).not.toContain('What nobody sees');
  });

  it('says the age rule, that no ID is checked, and what happens to an under-18 account', () => {
    const line = render().querySelectorAll('.rule__line')[3].textContent!.trim();
    expect(line).toBe(
      'You must be 18 or over to use MetrikXI. You give your date of birth when you sign up, and we do not check it against an ID. If we find out that an account belongs to someone under 18, we remove it. Backup copies made earlier may still hold its data. If you think someone here is under 18, use “Report a problem” below.',
    );
  });

  it('opens an email to report a problem', () => {
    const page = render();
    const link = page.querySelector('a.report__button')!;
    expect(link.textContent).toBe('Report a problem');
    expect(link.getAttribute('href')).toMatch(
      /^mailto:metrikxi\.contact@gmail\.com\?subject=Report%20a%20problem&body=/,
    );
    expect(page.textContent).toContain('Something wrong?');
    expect(page.textContent).toContain('Report a profile or a problem.');
  });

  it('promises no review time, ban or guardian', () => {
    expect(render().textContent).not.toMatch(/24 hours|guardian|VAR check|permanent ban|message/i);
  });

  it('has no link without an address', () => {
    expect(problemLink('  ')).toBeNull();
  });
});
