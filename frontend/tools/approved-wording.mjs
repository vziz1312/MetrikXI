// Sentences the owner changed (design/APPROVED-DIFFERENCES.md, "Approved wording").
// The design check puts the new sentence into its own copy of the artboard, then
// compares as strictly as ever: any other word, or any other place, still fails.
// The artboard files are never edited. Add a line here only once it is approved.
const FOOTER = ['Scout the pros. Or get scouted.', 'Scout talent. Or get scouted.'];

export const APPROVED_WORDING = {
  'core/Home': [
    [
      'Post your profile, your skills and your best clips. Verified scouts search, find and reach out. Free for every player, at every level.',
      'Post your profile, your skills and links to your best clips. Free for every player aged 18 and over, at every level.',
    ],
    [
      'Position, foot, skills and highlight links in ten minutes.',
      'Position, foot, skills and highlight links, all in one place.',
    ],
    ['Accept a request, chat safely, book your trial.', 'Coming later: scout requests and chat.'],
    FOOTER,
  ],
  'core/HowItWorks': [
    [
      'Sign up as a talent. Under 18? A parent says yes first.',
      'Sign up as a talent. For people aged 18 and over, for now.',
    ],
    [
      'Set your signal and share your trial card.',
      'Set your signal, confirm your email, then publish.',
    ],
    [
      'Accept or decline. Chat stays inside MetrikXI.',
      'Coming later: accept or decline, and chat inside MetrikXI.',
    ],
    ['Get verified', 'Sign up'],
    [
      'Tell us your club or academy. VAR check takes under a day.',
      'Create a scout account. MetrikXI checks each scout by hand before they can search.',
    ],
    ['Drop talents into your Shadow XI.', 'Coming later: save talents to your Shadow XI.'],
    [
      'Send a request with a clear reason, like a trial invite.',
      'Coming later: send a request with a clear reason, like a trial invite.',
    ],
    [
      'Yes, for every talent. No fees to post, share or receive requests.',
      'Yes, for every talent. No fees to build or publish your profile.',
    ],
    [
      'Verified scouts, and anyone with your link if you share it. You choose what is visible.',
      'Nobody until you publish. Then verified scouts, MetrikXI admins and anyone with your link. You can turn the link off.',
    ],
    [
      'Yes. A parent or guardian approves your account and is copied on every scout request.',
      'Not yet. MetrikXI is for people aged 18 and over, for now.',
    ],
    [
      'Every scout goes through a VAR check: club or academy, role and an official contact.',
      'MetrikXI checks each scout by hand: the club, academy or agency they say they work for. Until then they cannot search.',
    ],
    FOOTER,
  ],
  'core/Rules': [
    [
      'Name, position, foot, age, city, skills, clips and your signal. Nothing else.',
      'Your name, age, city, country, positions, foot, height, club, skills, clips, signal and what you write about yourself. Not your quiz answer, which only you see.',
    ],
    [
      'Your phone number, email and exact address. Contact happens inside MetrikXI.',
      'Your email and date of birth. We do not ask for your phone number or address.',
    ],
    ['Scouts are checked', 'Scouts are checked by hand'],
    [
      'Every scout passes a VAR check: club or academy, role and official contact.',
      'MetrikXI checks each scout before they can search. A check is not a guarantee: be careful with anyone who contacts you.',
    ],
    [
      'A guardian approves the account and is copied on every request.',
      'MetrikXI is for people aged 18 and over, for now.',
    ],
    [
      'No scout may ask you for money. Report it and they get a red card.',
      'No scout may ask you for money. If one does, do not pay, and report it.',
    ],
    [
      'Fake profiles, harassment or money requests mean a permanent ban.',
      'Fake profiles, harassment or money requests are not allowed and can get an account closed.',
    ],
    [
      'Report a profile or a message. We review every report within 24 hours.',
      'Report a profile or a problem.',
    ],
    FOOTER,
  ],
  'features/Main-TalentTwins': [
    ['Scout view · built on the Orbit similarity model', 'Scout view · self-rated skills'],
    [
      'Like one player? Find the ones who play like him. We compare skills, position, foot and form across every talent profile on MetrikXI.',
      'Like one player? Find others with close ratings. We compare self-rated skills between players in the same position group.',
    ],
    ['You liked', 'Compared with'],
    ['His talent twins', 'Their talent twins'],
  ],
  'features/Quiz': [
    [
      'No wrong answers. We use this to place you on the pitch and fill in your profile for you.',
      'No wrong answers. We use this to place you on the pitch and help you fill in your position.',
    ],
  ],
  'features/Signal': [
    [
      'Tell scouts where you stand, so the right ones reach out at the right time. You can change it any day.',
      'Tell scouts where you stand. You can change it any day.',
    ],
    // These two cards come from the artboard's script, filled in before this.
    ['Invite me to a trial or a training session.', 'I want a trial or a training session.'],
    [
      'Keep my profile visible, but no requests for now.',
      'Keep my profile visible. I am not looking right now.',
    ],
  ],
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
