import { TestBed } from '@angular/core/testing';
import { Footer } from './footer';

describe('Footer', () => {
  it('shows the brand, with no link and no empty navigation', () => {
    const fixture = TestBed.createComponent(Footer);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('footer')!.textContent!.trim()).toBe('MetrikXI');
    expect(page.querySelector('nav, a')).toBeNull();
  });
});
