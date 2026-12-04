import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiStatus } from './api-status';

// The fake HTTP backend lets each test decide how the API answers.
function render() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(ApiStatus);
  const http = TestBed.inject(HttpTestingController);
  const page = fixture.nativeElement as HTMLElement;
  fixture.detectChanges();
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, http, page, settle };
}

describe('ApiStatus', () => {
  it('says it is checking, then that the API is reachable', async () => {
    const { http, page, settle } = render();
    expect(page.textContent).toContain('Checking the API…');

    http.expectOne('/api/health').flush({ status: 'ok' });
    await settle();
    expect(page.textContent).toContain('API reachable');
  });

  it.each([
    ['a server error', 'error', 500],
    ['an unexpected answer', '<html></html>', 200],
  ])('says not reachable after %s', async (_name, body, status) => {
    const { http, page, settle } = render();
    http.expectOne('/api/health').flush(body, { status, statusText: 'x' });
    await settle();
    expect(page.textContent).toContain('API not reachable');
  });

  it('checks again on "Try again" and keeps focus', async () => {
    const { fixture, http, page, settle } = render();
    document.body.appendChild(page);
    http.expectOne('/api/health').error(new ProgressEvent('error'));
    await settle();

    page.querySelector('button')!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(page);

    http.expectOne('/api/health').flush({ status: 'ok' });
    await settle();
    expect(page.textContent).toContain('API reachable');
    page.remove();
  });
});
