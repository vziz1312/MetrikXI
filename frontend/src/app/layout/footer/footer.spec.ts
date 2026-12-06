import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Footer } from './footer';

describe('Footer', () => {
  it('links to About this data, inside a labelled footer navigation', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Footer);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('nav')!.getAttribute('aria-label')).toBe('Footer');
    const link = page.querySelector('a')!;
    expect(link.textContent!.trim()).toBe('About this data');
    expect(link.getAttribute('href')).toBe('/about-data');
  });
});
