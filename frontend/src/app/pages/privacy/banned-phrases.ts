// Used only by the tests: what the privacy notice and its page must never say.
/** Words and shapes the notice must never contain (the owner's list, and a few like them). */
export const BANNED: [string, RegExp][] = [
  ['a claim of compliance', /complian/i],
  ['the INPDP', /INPDP/i],
  ['encryption', /encrypt/i],
  ['a promise of security or safety', /\bsecur|\bsafe/i],
  ['a promise of a guarantee', /guarantee/i],
  ['GDPR', /GDPR/i],
  ['hosting', /\bhost(ed|ing)\b/i],
  ['the Gmail inbox', /gmail|google/i],
  ['retention', /retention|retained/i],
  ['a period (days or years)', /\b(days|years)\b/i],
  ['a number of seconds, minutes, hours, days, weeks, months or years', /\d+\s*(second|minute|hour|day|week|month|year)s?\b/i],
];
