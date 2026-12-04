import { httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, inject } from '@angular/core';
import { ErrorState } from '../error-state/error-state';
import { LoadingState } from '../loading-state/loading-state';

/**
 * Asks the API's /health endpoint whether it answers. It does not test the
 * database. `/api` is forwarded to port 8000 by proxy.conf.json.
 */
@Component({
  selector: 'mx-api-status',
  imports: [ErrorState, LoadingState],
  styleUrl: './api-status.scss',
  host: { tabindex: '-1' },
  template: `
    @if (health.isLoading()) {
      <mx-loading-state message="Checking the API…" />
    } @else if (reachable()) {
      <p class="ok" role="status">API reachable</p>
    } @else {
      <mx-error-state message="API not reachable" (retry)="retry()" />
    }
  `,
})
export class ApiStatus {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly health = httpResource<{ status?: string }>(() => ({
    url: '/api/health',
    timeout: 5000, // milliseconds; a hanging server counts as not reachable
  }));

  // Any other answer, such as a web page, does not count as the API.
  protected readonly reachable = computed(
    () => this.health.hasValue() && this.health.value()?.status === 'ok',
  );

  protected retry(): void {
    // The button is about to disappear, so keep keyboard focus here.
    this.host.nativeElement.focus();
    this.health.reload();
  }
}
