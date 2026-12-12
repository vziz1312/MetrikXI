import { Component, DestroyRef, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { RequestApi } from '../request-api';
import { KIND_CHOICES } from '../request-labels';
import { requestFailure } from '../request-problem';
import { Contact, ContactKind } from '../request-types';

/**
 * Under an accepted request on the scout's list: "Show contact" asks for what the
 * talent shares, "Hide contact" drops it. The values live here only, and only while
 * they are on screen: not in a service, not after Hide, not after leaving the page.
 */
@Component({
  selector: 'mx-shown-contact',
  styleUrl: './shown-contact.scss',
  // Back from another site the browser may bring the page back as it was left.
  host: { '(window:pagehide)': 'hide()' },
  template: `
    @if (!hasContact() || unavailable()) {
      <p class="none">Contact not available now</p>
    } @else {
      <button
        type="button"
        class="toggle"
        [attr.aria-describedby]="describedBy()"
        [attr.aria-expanded]="contact() !== null"
        (click)="contact() ? hide() : show()"
      >
        {{ contact() ? 'Hide contact' : 'Show contact' }}
      </button>
      <div aria-live="polite">
        @if (contact(); as items) {
          <ul>
            @for (item of items; track $index) {
              <li>
                <span class="kind">{{ label(item.kind) }}</span>
                @if (isLink(item)) {
                  <a class="value" [href]="item.value" target="_blank" rel="noopener noreferrer">{{
                    item.value
                  }}</a>
                } @else {
                  <span class="value">{{ item.value }}</span>
                }
              </li>
            }
          </ul>
        }
      </div>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    }
  `,
})
export class ShownContact {
  private readonly api = inject(RequestApi);

  readonly requestId = input.required<string>();
  readonly hasContact = input.required<boolean>();
  /** The ID of the words that say whose contact this is. */
  readonly describedBy = input.required<string>();

  /** The request is not there any more. Carries the sentence to say. */
  readonly gone = output<string>();
  /** The API holds the scout back: the page shows that card instead. */
  readonly held = output<'confirm-email' | 'verify'>();

  /** Dropped whenever the list says something else about this request. */
  protected readonly contact = linkedSignal<boolean, Contact[] | null>({
    source: this.hasContact,
    computation: () => null,
  });
  protected readonly unavailable = linkedSignal<boolean, boolean>({
    source: this.hasContact,
    computation: () => false,
  });
  protected readonly error = signal('');
  private asking: Subscription | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.asking?.unsubscribe());
  }

  protected label(kind: ContactKind): string {
    return KIND_CHOICES.find((choice) => choice.value === kind)?.label ?? '';
  }

  /** Only an https link can be clicked. Anything else is words. */
  protected isLink(item: Contact): boolean {
    return item.kind === 'link' && item.value.startsWith('https://');
  }

  protected show(): void {
    if (this.asking) return;
    this.error.set('');
    this.asking = this.api.sentOne(this.requestId()).subscribe({
      next: (found) => {
        this.asking = null;
        if (found.contact) this.contact.set(found.contact);
        else this.unavailable.set(true);
      },
      // 401 is not handled here: the interceptor sends an ended session to Log in.
      error: (error: unknown) => {
        this.asking = null;
        const failure = requestFailure(error, 'sent');
        if (failure.gate) this.held.emit(failure.gate);
        else if (failure.reload) this.gone.emit(failure.general);
        else this.error.set(failure.general);
      },
    });
  }

  protected hide(): void {
    this.asking?.unsubscribe();
    this.asking = null;
    this.contact.set(null);
    this.error.set('');
  }
}
