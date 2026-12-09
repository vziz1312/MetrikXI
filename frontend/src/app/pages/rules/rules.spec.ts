import { TestBed } from '@angular/core/testing';
import { Rules } from './rules';

function render() {
  const fixture = TestBed.createComponent(Rules);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Rules', () => {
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

  it('offers no way to report until there is one', () => {
    const page = render();
    expect(page.querySelector('button')).toBeNull();
    expect(page.textContent).not.toMatch(/report|24 hours|guardian|VAR check|permanent ban/i);
  });
});
