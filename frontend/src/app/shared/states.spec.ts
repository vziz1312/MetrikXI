import { TestBed } from '@angular/core/testing';
import { inputBinding, outputBinding } from '@angular/core';
import { EmptyState } from './empty-state/empty-state';
import { ErrorState } from './error-state/error-state';
import { LoadingState } from './loading-state/loading-state';

describe('Shared states', () => {
  it('loading is announced as a status', async () => {
    const fixture = TestBed.createComponent(LoadingState);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.getAttribute('role')).toBe('status');
    expect(element.textContent).toContain('Loading…');
  });

  it('empty shows its message', async () => {
    const fixture = TestBed.createComponent(EmptyState, {
      bindings: [inputBinding('message', () => 'Nothing here yet.')],
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Nothing here yet.');
  });

  it('error is announced as an alert and offers a retry', async () => {
    let retries = 0;
    const fixture = TestBed.createComponent(ErrorState, {
      bindings: [
        inputBinding('message', () => 'It failed.'),
        outputBinding('retry', () => retries++),
      ],
    });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.getAttribute('role')).toBe('alert');
    expect(element.textContent).toContain('It failed.');

    element.querySelector('button')!.click();
    expect(retries).toBe(1);
  });
});
