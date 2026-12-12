import {
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { REASON_CHOICES } from '../request-labels';
import { RequestReason } from '../request-types';

/** The player on the left card. */
export interface RequestPlayer {
  initials: string;
  name: string;
  /** "LW · left foot · 24 · Tunis" */
  meta: string;
}

/** The sentences of the last failed try. Empty where there is none. */
export interface SendErrors {
  reason: string;
  note: string;
  general: string;
  /** There is already an open request: link to the scout's requests. */
  open: boolean;
}

export const NO_ERRORS: SendErrors = { reason: '', note: '', general: '', open: false };

/**
 * core/ContactRequest, without the under-18 box and the Date, Time and Place boxes
 * (design/APPROVED-DIFFERENCES.md, "Contact requests"). It only draws: the page
 * loads and sends.
 */
@Component({
  selector: 'mx-request-view',
  imports: [RouterLink],
  styleUrl: './request-view.scss',
  templateUrl: './request-view.html',
})
export class RequestView {
  readonly player = input.required<RequestPlayer>();
  readonly reason = model<RequestReason | null>(null);
  readonly note = model('');
  readonly errors = input<SendErrors>(NO_ERRORS);
  readonly busy = input(false);
  readonly sent = input(false);

  readonly send = output<void>();

  protected readonly choices = REASON_CHOICES;

  private readonly firstReason = viewChild<ElementRef<HTMLInputElement>>('firstReason');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  private readonly problem = viewChild<ElementRef<HTMLElement>>('problem');
  private readonly sentTitle = viewChild<ElementRef<HTMLElement>>('sentTitle');

  constructor() {
    // After a try, move to what needs attention. The button was switched off while
    // sending, so without this the keyboard would be left nowhere.
    afterRenderEffect(() => {
      const errors = this.errors();
      if (errors.reason) this.firstReason()?.nativeElement.focus();
      else if (errors.note) this.box()?.nativeElement.focus();
      else if (errors.general) this.problem()?.nativeElement.focus();
    });
    afterRenderEffect(() => this.sentTitle()?.nativeElement.focus());
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.send.emit();
  }
}
