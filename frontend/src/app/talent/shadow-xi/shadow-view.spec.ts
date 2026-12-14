import { TestBed } from '@angular/core/testing';
import { PITCHES, Slot } from './pitch';
import { ShadowPlayer, ShadowView, ShadowViewModel } from './shadow-view';

// Every person here is invented.
const ana: ShadowPlayer = {
  id: 'a',
  initials: 'AI',
  name: 'Ana I.',
  fullName: 'Ana Invented',
  line: 'LB · left foot · 19 · Sfax',
};

const model = (changes: Partial<ShadowViewModel> = {}): ShadowViewModel => ({
  formation: '4-3-3',
  filled: 1,
  averageAge: '19.0',
  leftFooted: 1,
  slots: PITCHES['4-3-3'].map(([slot]) => ({ slot, player: slot === 'LCB' ? ana : null })),
  selected: 'LB',
  suggestions: [{ ...ana, id: 'b', fit: 70 }],
  shortlist: [{ ...ana, id: 'c' }],
  fitCaption: 'What the percentage is.',
  ...changes,
});

function draw(view: ShadowViewModel) {
  const fixture = TestBed.createComponent(ShadowView);
  fixture.componentRef.setInput('view', view);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const all = <T extends Element = HTMLElement>(selector: string) =>
    Array.from(page.querySelectorAll<T & HTMLElement>(selector));
  const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  return { fixture, page, all, text, spot: (slot: Slot) => all(`[data-slot="${slot}"]`)[0] };
}

describe('The Shadow XI view', () => {
  it('draws the eleven slots where the formation puts them', () => {
    const { all, spot, text } = draw(model());

    expect(all('.spot')).toHaveLength(11);
    expect(spot('LB').style.left).toBe('14%');
    expect(spot('LB').style.top).toBe('68%');
    expect(text(spot('LB'))).toBe('+LB · empty');
    expect(spot('LB').getAttribute('aria-label')).toBe('Empty LB slot');
    expect(text(spot('LCB'))).toBe('AIAna I.');
    expect(spot('LCB').getAttribute('aria-label')).toBe('Ana Invented, CB');
  });

  it('marks the selected slot and heads the suggestions with it', () => {
    const { page, spot, text } = draw(model({ selected: 'LCB' }));

    expect(spot('LCB').getAttribute('aria-pressed')).toBe('true');
    expect(spot('LCB').querySelector('.circle--selected')).not.toBeNull();
    expect(page.querySelectorAll('.circle--selected')).toHaveLength(1);
    expect(text(page.querySelector('h2')!)).toBe('Suggested for CB');
  });

  it('shows the caption only with a percentage', () => {
    const withFit = draw(model());
    expect(withFit.text(withFit.page)).toContain('What the percentage is.');
    expect(withFit.text(withFit.page)).toContain('70%');

    const without = draw(model({ suggestions: [{ ...ana, fit: null }] }));
    expect(without.text(without.page)).not.toContain('What the percentage is.');
    expect(without.text(without.page)).not.toContain('%');
  });

  it('offers no "+" when no slot is selected', () => {
    const { page, all, text } = draw(model({ selected: null }));

    expect(all('.add')).toHaveLength(0);
    expect(text(page)).not.toContain('Suggested for');
    expect(text(page)).toContain('Your shortlist');
  });

  it('asks for a formation, a slot and a place', () => {
    const { fixture, all, spot } = draw(model());
    const asked: unknown[] = [];
    const view = fixture.componentInstance;
    view.formation.subscribe((value) => asked.push(value));
    view.slot.subscribe((value) => asked.push(value));
    view.place.subscribe((value) => asked.push(value));

    const chips = all<HTMLButtonElement>('.formation');
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    chips[1].click();
    spot('ST').click();
    const adds = all<HTMLButtonElement>('.add');
    expect(adds[0].getAttribute('aria-label')).toBe('Place Ana Invented at LB');
    adds.forEach((add) => add.click());

    expect(asked).toEqual(['4-4-2', 'ST', 'b', 'c']);
  });
});
