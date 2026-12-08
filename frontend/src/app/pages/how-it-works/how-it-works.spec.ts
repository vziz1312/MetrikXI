import { TestBed } from '@angular/core/testing';
import { HowItWorks } from './how-it-works';

function render() {
  const fixture = TestBed.createComponent(HowItWorks);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('How it works', () => {
  it('has four steps for each side and four closed questions', () => {
    const page = render();
    const steps = Array.from(page.querySelectorAll('.side'), (side) => [
      side.querySelector('.eyebrow')?.textContent,
      side.querySelectorAll('.step').length,
    ]);
    expect(steps).toEqual([
      ['For talents', 4],
      ['For scouts', 4],
    ]);
    expect(page.querySelectorAll('details')).toHaveLength(4);
    expect(page.querySelectorAll('details[open]')).toHaveLength(0);
  });

  it('says plainly that scouts are not checked and under 18s cannot join', () => {
    const page = render();
    expect(page.textContent).toContain('They are not checked yet.');
    expect(page.textContent).toContain('Scout checks are not built yet.');
    expect(page.textContent).toContain('Not yet. MetrikXI is for people aged 18 and over');
  });

  it('promises no check, guardian, trial card or review time', () => {
    const text = render().textContent!;
    expect(text).not.toMatch(/verified|VAR check|guardian|parent|trial card|under a day/i);
  });
});
