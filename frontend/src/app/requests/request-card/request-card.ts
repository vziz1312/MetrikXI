import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { initials } from '../../talent/talent-labels';
import { ReportRequest } from '../report-request/report-request';
import { REASON_LABELS, STATUS_LABELS } from '../request-labels';
import { InboxItem } from '../request-types';

/**
 * One request in the talent's inbox, as core/TalentInbox draws it. Decline asks
 * first, inside the card. It only draws and asks: the page talks to the API, except
 * for a report, which mx-report-request sends itself.
 */
@Component({
  selector: 'mx-request-card',
  imports: [ReportRequest],
  styleUrl: './request-card.scss',
  templateUrl: './request-card.html',
})
export class RequestCard {
  readonly item = input.required<InboxItem>();
  /** An answer is on its way: nothing can be pressed twice. */
  readonly busy = input(false);
  /** Why the last answer to this request failed. */
  readonly error = input('');
  readonly accept = output<void>();
  readonly decline = output<void>();
  readonly reported = output<void>();
  readonly gone = output<string>();

  protected readonly letters = computed(() => initials(this.item().scout_name));
  protected readonly reason = computed(() => REASON_LABELS[this.item().reason]);
  protected readonly status = computed(() => STATUS_LABELS[this.item().status]);
  protected readonly confirming = signal(false);
  /** The report box or its question is open. */
  protected readonly reporting = signal(false);

  private readonly declineButton = viewChild<ElementRef<HTMLButtonElement>>('declineButton');
  private readonly question = viewChild<ElementRef<HTMLElement>>('question');
  private readonly statusTitle = viewChild<ElementRef<HTMLElement>>('statusTitle');
  private readonly problem = viewChild<ElementRef<HTMLElement>>('problem');
  private returning = false; // "Cancel" was pressed: go back to "Decline"
  private answered = false; // answered here, not found answered when the page opened

  constructor() {
    // Focus follows what the person did: into the question, back on Cancel, and to
    // the answer once it is given.
    afterRenderEffect(() => this.question()?.nativeElement.focus());
    afterRenderEffect(() => {
      const button = this.declineButton();
      if (button && this.returning) {
        this.returning = false;
        button.nativeElement.focus();
      }
    });
    afterRenderEffect(() => {
      const title = this.statusTitle();
      if (title && this.answered) {
        this.answered = false; // once: closing the report box draws the title again
        title.nativeElement.focus();
      }
    });
    afterRenderEffect(() => {
      if (this.error()) this.problem()?.nativeElement.focus();
    });
  }

  protected yesAccept(): void {
    this.answered = true;
    this.accept.emit();
  }

  protected yesDecline(): void {
    this.answered = true;
    this.decline.emit();
  }

  protected cancel(): void {
    this.returning = true;
    this.confirming.set(false);
  }
}
