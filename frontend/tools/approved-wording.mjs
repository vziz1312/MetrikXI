// Sentences the owner changed (design/APPROVED-DIFFERENCES.md, "Approved wording").
// The design check puts the new sentence into its own copy of the artboard, then
// compares as strictly as ever: any other word, or any other place, still fails.
// The artboard files are never edited. Add a line here only once it is approved.
export const APPROVED_WORDING = {
  'features/Offside': [
    [
      'No one fits yet. Widen the age or the area, or save this as a radar.',
      'No one fits yet. Widen the age or the area.',
    ],
    ['Grabbing your profile from the dressing room.', 'Grabbing it from the dressing room.'],
    [
      'We are reviewing your coach endorsement. Usually under a day.',
      'We are reviewing your account.',
    ],
    [
      'Your profile is live. Share your trial card to get the first views.',
      'Your profile is live. Scouts can now find you.',
    ],
    [
      'This account broke the rules on fake profiles and is off the pitch.',
      'This account broke the rules and is off the pitch.',
    ],
  ],
};

/** The artboard's source with its approved sentences swapped in. */
export function reword(artboard, html) {
  for (const [drawn, approved] of APPROVED_WORDING[artboard] ?? []) {
    // A whole element's text, found exactly once: never a part of another sentence.
    const parts = html.split(`>${drawn}<`);
    if (parts.length !== 2) {
      throw new Error(`${artboard}: expected one "${drawn}", found ${parts.length - 1}.`);
    }
    html = parts.join(`>${approved}<`);
  }
  return html;
}
