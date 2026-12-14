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

  it('says scouts are checked by hand before they can search, and that you must be 18 or over', () => {
    const page = render();
    expect(page.textContent).toContain('MetrikXI checks each scout by hand');
    expect(page.textContent).toContain('Until then they cannot search.');
    expect(page.textContent).toContain('verified scouts find them');
    expect(page.textContent).not.toContain('not checked');
    expect(page.textContent).toContain('Sign up as a talent. You must be 18 or over to use MetrikXI.');
    expect(page.textContent).toContain('No. You must be 18 or over to use MetrikXI.');
    expect(page.textContent).not.toContain('for now');
  });

  it('says requests and the Shadow XI work, and that the list is private', () => {
    const lines = Array.from(render().querySelectorAll('.step__line'), (e) => e.textContent!.trim());
    expect(lines).toContain('Accept or decline. Share a contact only if you choose to.');
    expect(lines).toContain('Send a request with a clear reason, like a trial invite.');
    expect(lines).toContain('Drop talents into your Shadow XI. Your list is private.');
    expect(lines.join(' ')).not.toMatch(/coming later/i);
    expect(lines.join(' ')).not.toMatch(/chat/i);
  });

  it('never suggests a talent is told, or that anyone else sees a list', () => {
    const text = render().textContent!;
    expect(text).not.toMatch(/notif|let them know|who saved|shortlisted you|share (your|the) list/i);
  });

  it('promises no check, guardian, trial card or review time', () => {
    const text = render().textContent!;
    expect(text).not.toMatch(/VAR check|guardian|parent|trial card|under a day/i);
  });
});
