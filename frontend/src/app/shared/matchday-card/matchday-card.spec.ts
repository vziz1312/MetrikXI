import { TestBed } from '@angular/core/testing';
import { MATCHDAY, Matchday, MatchdayCard } from './matchday-card';

function render(kind: Matchday) {
  const fixture = TestBed.createComponent(MatchdayCard);
  fixture.componentRef.setInput('kind', kind);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('MatchdayCard', () => {
  it('has the six states of the artboard, in its order and words', () => {
    expect(Object.values(MATCHDAY).map((s) => [s.label, s.title])).toEqual([
      ['Loading', 'Half-time…'],
      ['Verification', 'VAR check.'],
      ['Empty search', 'Empty pitch.'],
      ['Profile published', 'Goal!'],
      ['Account banned', 'Red card.'],
      ['Session ended', 'Final whistle.'],
    ]);
  });

  it.each(Object.keys(MATCHDAY) as Matchday[])('shows %s', (kind) => {
    const page = render(kind);
    const words = Array.from(page.querySelectorAll('.card > *'), (e) => e.textContent);
    expect(words).toEqual([MATCHDAY[kind].label, MATCHDAY[kind].title, MATCHDAY[kind].line]);
  });

  it('makes only "Goal!" coral', () => {
    const coral = (Object.keys(MATCHDAY) as Matchday[]).filter((kind) =>
      render(kind).querySelector('.title--coral'),
    );
    expect(coral).toEqual(['published']);
  });
});
