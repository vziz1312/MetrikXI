/** MetrikXI is for adults for now. Keep in step with ADULT_AGE in backend/app/services/auth.py. */
export const ADULT_AGE = 18;

/**
 * Why this date of birth cannot be used, or '' if it can. Only a convenience: the
 * server checks again and its answer wins. `today` is passed in so it can be tested.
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

  const nowMonth = today.getMonth() + 1;
  const birthdayPassed = nowMonth > month || (nowMonth === month && today.getDate() >= day);
  const age = today.getFullYear() - year - (birthdayPassed ? 0 : 1);
  if (age < 0) return 'Enter a valid date of birth.';
  if (age < ADULT_AGE) return `MetrikXI is for people aged ${ADULT_AGE} and over for now.`;
  return '';
}
