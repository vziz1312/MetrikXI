/**
 * What the contact request API sends and takes (backend/app/talents/request_router.py).
 */

export type RequestReason = 'trial' | 'watch_match' | 'more_clips' | 'hello';
export type ContactKind = 'email' | 'phone' | 'link' | 'text';

/** The most a talent can share with one request. */
export const MOST_CONTACTS = 3;

export interface Contact {
  kind: ContactKind;
  value: string;
}

/** A request as the talent sees it. Never the scout's email or account ID. */
export interface InboxItem {
  request_id: string;
  /** As given by the scout: nothing but the owner's check has looked at it. */
  scout_name: string;
  reason: RequestReason;
  note: string;
  /** An expired request is never shown to the talent. */
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  decided_at: string | null;
  /** Is something shared with the scout now? The API never says what. */
  has_contact: boolean;
}

export interface Inbox {
  items: InboxItem[];
  counts: { pending: number; accepted: number; declined: number };
}

/** A request as the scout who sent it sees it. */
export interface SentItem {
  request_id: string;
  /** null while the profile cannot be opened. */
  talent_name: string | null;
  reason: RequestReason;
  note: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  created_at: string;
  has_contact: boolean;
}

export interface SentDetail extends SentItem {
  /** null unless the scout may read it today. */
  contact: Contact[] | null;
}
