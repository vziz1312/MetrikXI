import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Nav } from './nav';

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Nav);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  return { fixture, page };
}

const links = (page: HTMLElement, selector: string) =>
  Array.from(page.querySelectorAll(`${selector} a`), (a) => [
    a.textContent?.trim(),
    a.getAttribute('href'),
  ]);

describe('Nav', () => {
  it('keeps Pro database and Open talent in separate groups', async () => {
    const { page } = await render();

    expect(page.querySelector('#nav-pro')?.textContent).toBe('Pro database');
    expect(links(page, '.group--pro')).toEqual([
      ['Scout', '/pro/players'],
      ['Face-off', '/pro/compare'],
      ['Shadow XI', '/pro/shortlists'],
      ['Reports', '/pro/reports'],
    ]);
    expect(page.querySelector('#nav-talent')?.textContent).toBe('Open talent');
    expect(links(page, '.group--talent')).toEqual([
      ['Talents', '/open-talent'],
      ['Join as player', '/open-talent/profile'],
    ]);
  });

  it('has Log in and a coral Sign up', async () => {
    const { page } = await render();

    expect(links(page, '.account')).toEqual([
      ['Log in', '/login'],
      ['Sign up', '/register'],
    ]);
    expect(page.querySelector('.mx-button--primary')?.textContent?.trim()).toBe('Sign up');
  });

  it('opens with the Menu button and closes with Escape', async () => {
    const { fixture, page } = await render();
    const button = page.querySelector('button')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(page.querySelector('nav')?.classList).toContain('menu--open');

    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});
