import { TestBed } from '@angular/core/testing';
import { inputBinding } from '@angular/core';
import { EmptyState } from './empty-state/empty-state';

describe('Shared states', () => {
  it('empty shows its message', async () => {
    const fixture = TestBed.createComponent(EmptyState, {
      bindings: [inputBinding('message', () => 'Nothing here yet.')],
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Nothing here yet.');
  });
});
