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

  it('says that scouts are not checked', () => {
    expect(render().textContent).toContain('Scouts are not checked yet');
  });

  it('offers no way to report until there is one', () => {
    const page = render();
    expect(page.querySelector('button')).toBeNull();
    expect(page.textContent).not.toMatch(/report|24 hours|guardian|VAR check|permanent ban/i);
  });
});
