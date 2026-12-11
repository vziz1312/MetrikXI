// Helps typing a DD/MM/YYYY date: the slashes come by themselves. It only shapes
// the text in the box; whether that is a date is still decided by age.ts.

const LENGTH = 10; // DD/MM/YYYY
const DIGITS = 8;
/** Digits, with a slash only where this file would put one. */
const OURS = /^(\d*|\d{2}\/\d*|\d{2}\/\d{2}\/\d*)$/;

const digitsOf = (text: string) => text.replace(/\D/g, '');

const slashed = (digits: string) =>
  [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');

/** Where the caret sits after this many digits. */
function after(value: string, count: number): number {
  let index = 0;
  for (let seen = 0; index < value.length && seen < count; index++) {
    if (value[index] !== '/') seen++;
  }
  return index;
}

/**
 * What the box should hold after an edit, and where its caret goes.
 * `before` is what it held, `kind` the input event's inputType.
 */
export function shapeBirthDate(
  before: string,
  typed: string,
  caret: number,
  kind = '',
): { value: string; caret: number } {
  const deleting = kind.startsWith('delete');

  // Pasted or filled in by the browser: only what is already in our shape gets
  // slashes. Anything else, such as 2007-03-14, stays and is refused.
  if (!deleting && kind !== 'insertText' && kind !== 'insertCompositionText') {
    const text = typed.trim();
    const digits = digitsOf(text);
    const value =
      OURS.test(text) && digits.length <= DIGITS ? slashed(digits) : text.slice(0, LENGTH);
    return { value, caret: value.length };
  }

  // Correcting such a refused paste: leave it as the person edits it.
  if (!OURS.test(before) && digitsOf(typed) !== typed) {
    const value = typed.slice(0, LENGTH);
    return { value, caret: Math.min(caret, value.length) };
  }

  let digits = digitsOf(typed);
  let count = digitsOf(typed.slice(0, caret)).length;

  // The box is full: the extra digit does not go in.
  if (!deleting && digits.length > DIGITS) {
    return { value: before, caret: caret - 1 };
  }

  // Only a slash was deleted. It would come straight back, so take the digit
  // next to it, on the side the person was deleting towards.
  if (deleting && digits === digitsOf(before)) {
    if (kind.endsWith('Backward') && count > 0) {
      count--;
      digits = digits.slice(0, count) + digits.slice(count + 1);
    } else if (kind.endsWith('Forward')) {
      digits = digits.slice(0, count) + digits.slice(count + 1);
    }
  }

  const value = slashed(digits.slice(0, DIGITS));
  return { value, caret: after(value, count) };
}
