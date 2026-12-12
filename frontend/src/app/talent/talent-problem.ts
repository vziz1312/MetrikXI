import { HttpErrorResponse } from '@angular/common/http';

export interface FieldProblem {
  /** The field, such as city. For a list, the list's name. */
  field: string;
  code: string;
  message: string;
  /** The place in a list, for one clip link among several. */
  index?: number;
  /** Only for "missing_fields". */
  fields?: string[];
}

/** Why a talent request failed, so a page can choose what to show. */
export type TalentProblem =
  | { kind: 'signed-out' | 'not-found' | 'unavailable' }
  /** `code` says why, where the API says: contact requests do. */
  | { kind: 'forbidden'; code?: string }
  | { kind: 'limited'; retryAfterSeconds: number | null }
  | { kind: 'invalid' | 'conflict'; items: FieldProblem[] };

export function talentProblem(error: unknown): TalentProblem {
  if (!(error instanceof HttpErrorResponse)) return { kind: 'unavailable' };
  switch (error.status) {
    case 401:
      return { kind: 'signed-out' };
    case 403: {
      const code = items(error.error?.detail)[0]?.code;
      return code ? { kind: 'forbidden', code } : { kind: 'forbidden' };
    }
    case 404:
      return { kind: 'not-found' };
    case 409:
      return { kind: 'conflict', items: items(error.error?.detail) };
    case 422:
      return { kind: 'invalid', items: items(error.error?.detail) };
    case 429: {
      const seconds = Number(error.headers.get('Retry-After'));
      return { kind: 'limited', retryAfterSeconds: seconds > 0 ? seconds : null };
    }
    default:
      return { kind: 'unavailable' };
  }
}

// The API sends [{ loc: ['body', 'urls', 1], code, msg }], never what was typed.
function items(detail: unknown): FieldProblem[] {
  if (!Array.isArray(detail)) return [];
  return detail.map((item) => {
    const loc: unknown[] = Array.isArray(item?.loc) ? item.loc : [];
    const index = loc.find((part): part is number => typeof part === 'number');
    const names = loc.filter(
      (part): part is string => typeof part === 'string' && part !== 'body' && part !== 'query',
    );
    return {
      field: names.at(-1) ?? '',
      code: String(item?.code ?? ''),
      message: String(item?.msg ?? ''),
      ...(index === undefined ? {} : { index }),
      ...(Array.isArray(item?.fields) ? { fields: item.fields.map(String) } : {}),
    };
  });
}
