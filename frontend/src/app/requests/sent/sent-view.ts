import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';
import { initials } from '../../talent/talent-labels';
import { REASON_LABELS, STATUS_LABELS } from '../request-labels';
import { SentItem } from '../request-types';
import { ShownContact } from './shown-contact';

/** "14 March": the day the request was sent, where the reader is. */
export const sentOn = (created: string) =>
  new Date(created).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * The "Your requests" card of core/ScoutHome, with the approved differences
 * (design/APPROVED-DIFFERENCES.md, "Contact requests"). It only draws: the page
 * loads the list, and mx-shown-contact asks for one contact.
 */
@Component({
  selector: 'mx-sent-view',
  imports: [ShownContact],
  styleUrl: './sent-view.scss',
  templateUrl: './sent-view.html',
})
export class SentView {
  readonly items = input.required<SentItem[]>();
  /** Why the list was read again. */
  readonly notice = input('');
  /** The design build: the rows as drawn, without the contact line under them. */
  readonly drawn = input(false);

  readonly gone = output<string>();
  readonly held = output<'confirm-email' | 'verify'>();

  protected readonly rows = computed(() =>
    this.items().map((item) => ({
      item,
      initials: initials(item.talent_name),
      name: item.talent_name ?? 'Profile not available',
      line: `${REASON_LABELS[item.reason]} · sent ${sentOn(item.created_at)}`,
      status: STATUS_LABELS[item.status],
    })),
  );

  private readonly noticeLine = viewChild<ElementRef<HTMLElement>>('noticeLine');

  constructor() {
    // The row that was pressed may be gone: take the reader to the reason.
    afterRenderEffect(() => {
      if (this.notice()) this.noticeLine()?.nativeElement.focus();
    });
  }
}
