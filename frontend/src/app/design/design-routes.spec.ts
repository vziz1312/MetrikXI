import { TestBed } from '@angular/core/testing';
import { CanvasFooter } from '../layout/canvas-footer/canvas-footer';
import { designRoutes } from './design-routes';

describe('Design pages', () => {
  it('do not exist on the real site', () => {
    expect(designRoutes).toEqual([]);
  });
});

describe('CanvasFooter', () => {
  it('has no links until there are pages to link to', () => {
    const fixture = TestBed.createComponent(CanvasFooter);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelectorAll('a')).toHaveLength(0);
    expect(page.textContent).toContain('Scout the pros. Or get scouted.');
  });
});
