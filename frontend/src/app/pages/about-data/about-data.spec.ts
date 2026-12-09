import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AboutData } from './about-data';

function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(AboutData);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const clean = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  return { page, clean, section: (id: string) => page.querySelector(`#${id}`)!.closest('section')! };
}

describe('About this data', () => {
  it('has one h1 and keeps Pro database and Open talent in separate sections', () => {
    const { page, section } = render();
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')!.textContent!.trim()).toBe('About this data.');
    const pro = section('pro-title');
    const talent = section('talent-title');
    expect(pro).not.toBe(talent);
    expect(pro.contains(talent)).toBe(false);
    expect(talent.contains(pro)).toBe(false);
  });

  it('explains the Pro database method in its own section', () => {
    const { clean, section } = render();
    const text = clean(section('pro-title'));
    for (const part of [
      'July 2012 to 24 May 2026',
      'National team matches are not included',
      '“Season 2025” means the source lists the player for that season',
      'It does not say the player is playing',
      '“Unknown”, never zero',
      '“No match on record since 2024”',
      'A short substitute appearance counts the same as a full match',
      'League and opponent strength are ignored',
      '1 ÷ (1 + distance)',
      'Euclidean',
      'It never shows a percentage match',
      'Orbit: a full bar is the highest rate among the players shown',
      'Face-off: a full bar is the higher of the two',
    ]) {
      expect(text).toContain(part);
    }
  });

  it('says Open talent is self-reported and not checked, and keeps it out of the Pro text', () => {
    const { clean, section } = render();
    const talent = clean(section('talent-title'));
    expect(talent).toContain('written by the players themselves');
    expect(talent).toContain('does not check them against match data');
    expect(talent).toContain('Contact details are never shown');
    expect(talent).toContain('Signed-in scouts with a confirmed email whom MetrikXI has verified, and MetrikXI admins');
    expect(talent).not.toContain('Euclidean');
    expect(clean(section('pro-title'))).not.toContain('self-reported');
  });

  it('has no testimonials or invented counts', () => {
    const { page } = render();
    expect(page.textContent).not.toMatch(/testimonial|\b\d{3,} (players|profiles)\b/i);
  });
});
