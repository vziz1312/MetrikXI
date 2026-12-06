import { HttpErrorResponse } from '@angular/common/http';

/** What to tell the person after a failed request. Never contains anything they typed. */
export interface Problems {
  /** Shown above the button. Empty when every problem belongs to a field. */
  general: string;
  /** Messages from the server, by field name (email, password, date_of_birth, ...). */
  fields: Record<string, string>;
  /** 400 on a one-time link: it is no use trying again with the same link. */
  linkFailed: boolean;
}

const GENERIC = 'Something went wrong. Reload the page and try again.';

export function describeProblem(error: unknown): Problems {
  const none: Problems = { general: GENERIC, fields: {}, linkFailed: false };
  if (!(error instanceof HttpErrorResponse)) return none;

  const detail: unknown = error.error?.detail;
  switch (error.status) {
    case 0:
      return { ...none, general: 'Cannot reach the server. Check your connection and try again.' };
    case 400:
      return { ...none, general: text(detail) || GENERIC, linkFailed: true };
    case 401:
      return { ...none, general: text(detail) || 'You are not signed in.' };
    case 422:
      return fromValidation(detail);
    case 429:
      return { ...none, general: waitMessage(error.headers.get('Retry-After')) };
    case 503:
      return { ...none, general: 'The server is busy. Try again in a few seconds.' };
    default:
      return none;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// The API sends [{ loc: ['body', 'password'], msg: '...' }, ...] and never the input.
function fromValidation(detail: unknown): Problems {
  const fields: Record<string, string> = {};
  if (Array.isArray(detail)) {
    for (const item of detail) {
      const loc: unknown = item?.loc;
      const name = Array.isArray(loc) ? String(loc[loc.length - 1]) : '';
      if (name && typeof item?.msg === 'string' && !(name in fields)) fields[name] = item.msg;
    }
  }
  const found = Object.keys(fields).length > 0;
  return { general: found ? '' : 'Check the form and try again.', fields, linkFailed: false };
}

function waitMessage(retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 'Too many attempts. Try again later.';
  }
  const minutes = Math.ceil(seconds / 60);
  const wait = minutes <= 1 ? 'a minute' : `${minutes} minutes`;
  return `Too many attempts. Try again in about ${wait}.`;
}
