import { describeProblem } from '../auth/problems';
import { FieldProblem, talentProblem } from '../talent/talent-problem';

/** What was being done when it failed. */
export type RequestAction =
  | 'send'
  | 'answer' // accept or decline
  | 'share'
  | 'stop'
  | 'report'
  | 'sent'; // the scout's list and one request from it

/** What a page shows for a failed call. Never anything the person typed. */
export interface RequestFailure {
  /** A scout held back: the page shows that card instead. */
  gate: 'confirm-email' | 'verify' | null;
  /** One sentence for the whole form or card. Empty if none. */
  general: string;
  /** Sentences under a box: `reason`, `note`. */
  fields: Record<string, string>;
  /** Sentences under one of the shared contacts, by its place in the list. */
  items: Record<number, string>;
  /** The list is out of date: read it again. */
  reload: boolean;
  /** `request_open`: the form also links to the scout's requests. */
  open: boolean;
}

export const NO_PROFILE = 'This profile is no longer available.';
export const NO_REQUEST = 'This request is no longer available.';
export const NO_REASON = 'Choose why you are reaching out.';

// The API's own sentences are shown only for these codes. Others come from the
// form's shape, which the page controls, and are not written for people.
const PLAIN_CODES = new Set([
  'required',
  'too_long',
  'hidden_characters',
  'html_characters',
  'contact_details',
  'not_text',
  'invalid_email',
  'invalid_phone',
  'invalid_link',
]);

// The refusals whose sentence, from the API, is shown as it is.
const CONFLICTS = new Set(['request_open', 'request_not_possible', 'not_pending', 'not_accepted']);

export function requestFailure(error: unknown, action: RequestAction): RequestFailure {
  const none: RequestFailure = {
    gate: null,
    general: '',
    fields: {},
    items: {},
    reload: false,
    open: false,
  };
  const other = () => ({ ...none, general: describeProblem(error).general });
  const problem = talentProblem(error);

  switch (problem.kind) {
    case 'signed-out':
      return none; // the interceptor sends an ended session to Log in
    case 'forbidden':
      if (problem.code === 'email_not_verified') return { ...none, gate: 'confirm-email' };
      if (problem.code === 'scout_not_verified') return { ...none, gate: 'verify' };
      return other();
    case 'not-found':
      return action === 'send'
        ? { ...none, general: NO_PROFILE }
        : { ...none, general: NO_REQUEST, reload: true };
    case 'conflict': {
      const item = problem.items.find((one) => CONFLICTS.has(one.code));
      if (!item) return other();
      return {
        ...none,
        general: item.message,
        reload: item.code === 'not_pending',
        open: item.code === 'request_open',
      };
    }
    case 'limited':
      return { ...none, general: waitSentence(problem.retryAfterSeconds) };
    case 'invalid': {
      const found = fieldSentences(problem.items);
      const placed = Object.keys(found.fields).length + Object.keys(found.items).length;
      // Not other(): for a 422 it says nothing general, and then nothing would be shown.
      return placed ? { ...none, ...found } : { ...none, general: describeProblem(null).general };
    }
    default:
      return other();
  }
}

function fieldSentences(problems: FieldProblem[]): Pick<RequestFailure, 'fields' | 'items'> {
  const fields: Record<string, string> = {};
  const items: Record<number, string> = {};
  for (const problem of problems) {
    if (problem.field === 'reason') {
      fields['reason'] = NO_REASON;
    } else if (!PLAIN_CODES.has(problem.code)) {
      continue;
    } else if (problem.index !== undefined) {
      items[problem.index] ??= problem.message;
    } else {
      fields[problem.field] ??= problem.message;
    }
  }
  return { fields, items };
}

/** A scout's limit can last until tomorrow, so hours as well as minutes. */
export function waitSentence(seconds: number | null): string {
  if (seconds === null) return 'Too many attempts. Try again later.';
  const minutes = Math.ceil(seconds / 60);
  const [count, unit] = minutes < 60 ? [minutes, 'minute'] : [Math.ceil(minutes / 60), 'hour'];
  return `Too many attempts. Try again in about ${count} ${unit}${count === 1 ? '' : 's'}.`;
}
