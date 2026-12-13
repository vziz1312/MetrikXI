// The rule is date_of_birth_problem in backend/app/services/auth.py: keep in step.

export const ADULT_AGE = 18;
/** The rule, as the pages and the API say it. */
export const TOO_YOUNG = `You must be ${ADULT_AGE} or over to use MetrikXI.`;
/** Anything older is a typing mistake. */
export const OLDEST_AGE = 120;

/** "14/03/2007" as the API writes it, "2007-03-14". '' for anything not typed as DD/MM/YYYY. */
export function isoBirthDate(typed: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typed.trim());
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

const WRITE_AS = 'Write the date as DD/MM/YYYY, for example 14/03/2007.';

/** birthDateProblem for what is typed in a DD/MM/YYYY box. */
export function typedBirthDateProblem(typed: string, today: Date): string {
  if (!typed.trim()) return birthDateProblem('', today);
  const iso = isoBirthDate(typed);
  // Anything unread stops here: "2007-03-14" typed in the box must not pass.
  return iso ? birthDateProblem(iso, today) : WRITE_AS;
}

/**
 * Why this date of birth cannot be used, or '' if it can. Only a convenience: the
 * server checks again and its answer wins. `today` is passed in so it can be tested.
 * Like the server, it counts today as the date in UTC, whatever the time zone here.
 */
export function birthDateProblem(value: string, today: Date): string {
  if (!value) return 'Enter your date of birth.';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return 'Enter a valid date of birth.';
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const real = new Date(Date.UTC(year, month - 1, day));
  const exists =
    real.getUTCFullYear() === year && real.getUTCMonth() === month - 1 && real.getUTCDate() === day;
  if (!exists || year < 1900) return 'Enter a valid date of birth.';

  const nowMonth = today.getUTCMonth() + 1;
  const birthdayPassed = nowMonth > month || (nowMonth === month && today.getUTCDate() >= day);
  const age = today.getUTCFullYear() - year - (birthdayPassed ? 0 : 1);
  // A date in the future gives a negative age.
  if (age < 0 || age > OLDEST_AGE) return 'Enter a valid date of birth.';
  if (age < ADULT_AGE) return TOO_YOUNG;
  return '';
}
