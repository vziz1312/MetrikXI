import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RequestCard } from '../request-card/request-card';
import { Inbox, InboxItem } from '../request-types';

export type InboxFilter = InboxItem['status'];

const CHIPS: { value: InboxFilter; label: string; empty: string }[] = [
  { value: 'pending', label: 'New', empty: 'No new requests.' },
  { value: 'accepted', label: 'Accepted', empty: 'No accepted requests.' },
  { value: 'declined', label: 'Declined', empty: 'No declined requests.' },
];

/**
 * core/TalentInbox with the approved differences (design/APPROVED-DIFFERENCES.md,
 * "Contact requests"). It only draws: the page loads, answers and filters.
 */
@Component({
  selector: 'mx-inbox-view',
  imports: [RequestCard],
  styleUrl: './inbox-view.scss',
  templateUrl: './inbox-view.html',
})
export class InboxView {
  readonly counts = input.required<Inbox['counts']>();
  /** The cards to show: the page has filtered them already. */
  readonly items = input.required<InboxItem[]>();
  readonly filter = input.required<InboxFilter>();
  /** The request whose answer is on its way. */
  readonly busy = input<string | null>(null);
  /** Why an answer failed, on its card. */
  readonly failed = input<{ id: string; message: string } | null>(null);
  /** Why the list was read again. */
  readonly notice = input('');

  readonly filtered = output<InboxFilter>();
  readonly accept = output<string>();
  readonly decline = output<string>();
  readonly reported = output<string>();
  readonly gone = output<string>();
  readonly shared = output<string>();
  readonly stopped = output<string>();

  protected readonly chips = CHIPS;
  protected readonly none = computed(() => {
    const { pending, accepted, declined } = this.counts();
    return pending + accepted + declined === 0;
  });
  protected readonly emptyLine = computed(
    () => CHIPS.find((chip) => chip.value === this.filter())!.empty,
  );

  private readonly noticeLine = viewChild<ElementRef<HTMLElement>>('noticeLine');

  constructor() {
    // The card that was pressed may be gone: take the reader to the reason.
    afterRenderEffect(() => {
      if (this.notice()) this.noticeLine()?.nativeElement.focus();
    });
  }
}
