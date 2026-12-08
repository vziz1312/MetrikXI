import { TestBed } from '@angular/core/testing';
import { MATCHDAY, Matchday, MatchdayCard } from './matchday-card';

function render(kind: Matchday) {
  const fixture = TestBed.createComponent(MatchdayCard);
  fixture.componentRef.setInput('kind', kind);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('MatchdayCard', () => {
  it('has the six states of the artboard, in its order and words, then error', () => {
    expect(Object.values(MATCHDAY).map((s) => [s.label, s.title])).toEqual([
      ['Loading', 'Half-time…'],
      ['Verification', 'VAR check.'],
      ['Empty search', 'Empty pitch.'],
      ['Profile published', 'Goal!'],
      ['Account banned', 'Red card.'],
      ['Session ended', 'Final whistle.'],
      ['Error', 'Injury break.'], // not drawn in any artboard
    ]);
  });

  it.each(Object.keys(MATCHDAY) as Matchday[])('shows %s', (kind) => {
    const page = render(kind);
    const words = Array.from(page.querySelectorAll('.card > :not(button)'), (e) => e.textContent);
    expect(words).toEqual([MATCHDAY[kind].label, MATCHDAY[kind].title, MATCHDAY[kind].line]);
  });

  it('says the approved sentences', () => {
    expect(Object.values(MATCHDAY).map((s) => s.line)).toEqual([
      'Grabbing it from the dressing room.',
      'We are reviewing your account.',
      'No one fits yet. Widen the age or the area.',
      'Your profile is live. Scouts can now find you.',
      'This account broke the rules and is off the pitch.',
      'You were logged out to keep your account safe. Log in to play on.',
      'We could not load this page. Try again in a moment.',
    ]);
  });

  it('offers Try again on the error card only, and says when it is pressed', () => {
    const kinds = Object.keys(MATCHDAY) as Matchday[];
    expect(kinds.filter((kind) => render(kind).querySelector('button'))).toEqual(['error']);

    const fixture = TestBed.createComponent(MatchdayCard);
    fixture.componentRef.setInput('kind', 'error');
    fixture.detectChanges();
    let pressed = 0;
    fixture.componentInstance.retry.subscribe(() => pressed++);
    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(pressed).toBe(1);
  });

  it('is a page heading only when asked to be', () => {
    expect(render('loading').querySelector('h1')).toBeNull();
    const fixture = TestBed.createComponent(MatchdayCard);
    fixture.componentRef.setInput('kind', 'loading');
    fixture.componentRef.setInput('heading', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toBe('Half-time…');
  });

  it('makes only "Goal!" coral', () => {
    const coral = (Object.keys(MATCHDAY) as Matchday[]).filter((kind) =>
      render(kind).querySelector('.title--coral'),
    );
    expect(coral).toEqual(['published']);
  });
});
