import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Footer } from './footer';

function render(aboutData: boolean) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Footer);
  fixture.componentRef.setInput('aboutData', aboutData);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Footer', () => {
  it('links to About this data, inside a labelled footer navigation', () => {
    const page = render(true);
    expect(page.querySelector('nav')!.getAttribute('aria-label')).toBe('Footer');
    const link = page.querySelector('a')!;
    expect(link.textContent!.trim()).toBe('About this data');
    expect(link.getAttribute('href')).toBe('/about-data');
  });

  it('has no link, and no empty navigation, elsewhere', () => {
    expect(render(false).querySelector('nav, a')).toBeNull();
  });
});
