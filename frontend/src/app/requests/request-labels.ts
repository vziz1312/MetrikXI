/**
 * The words for the API's codes. The reasons on the form are core/ContactRequest's;
 * the rest are approved in design/APPROVED-DIFFERENCES.md, "Contact requests".
 */
import { ContactKind, RequestReason, SentItem } from './request-types';

/** The chips on the request form, in the drawn order. */
export const REASON_CHOICES: { value: RequestReason; label: string }[] = [
  { value: 'trial', label: 'Trial invite' },
  { value: 'watch_match', label: 'Watch a match' },
  { value: 'more_clips', label: 'Ask for more clips' },
  { value: 'hello', label: 'Just say hello' },
];

/** The shorter name on a request that was sent. */
export const REASON_LABELS: Record<RequestReason, string> = {
  trial: 'Trial invite',
  watch_match: 'Watch a match',
  more_clips: 'More clips',
  hello: 'Say hello',
};

export const KIND_CHOICES: { value: ContactKind; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'link', label: 'Link' },
  { value: 'text', label: 'Other' },
];

/** The scout's own list. A request reported by the talent reads "Declined" too. */
export const STATUS_LABELS: Record<SentItem['status'], string> = {
  pending: 'Waiting',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
};
