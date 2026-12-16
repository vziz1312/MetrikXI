// Screenshots of states no artboard draws, for the owner to approve: the real app
// (run `npm run build` first) with invented answers in place of the API, at 1280px
// and at 375px (1920px too, scaled). Every person, message and number here is made up, and adult.
//
//   node tools/screenshots.mjs        -> dist/screenshots/ (ignored by Git)
//   node tools/screenshots.mjs account  -> only the shots whose name starts so
//
// Shadow XI, at the end, also needs the design build (`npm run design:check`).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from './browser.mjs';

const only = process.argv[2]; // a name to start with, to take only some shots
const frontend = fileURLToPath(new URL('..', import.meta.url));
const app = join(frontend, 'dist/frontend/browser');
const out = join(frontend, 'dist/screenshots');
if (!existsSync(join(app, 'index.html'))) throw new Error('Run `npm run build` first.');

const SCOUT = {
  display_name: 'Sami Invented',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
  email: 'sami@example.com',
};
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PLAYER = {
  public_id: ID,
  display_name: 'Ziad Invented',
  position: 'LW',
  strong_foot: 'left',
  age: 24,
  city: 'Tunis',
};
const NOTE = 'We saw your clips and would like to watch you play on 14 March.';
const refusal = (status, code, msg, loc) => ({
  status,
  body: { detail: [{ loc, code, msg }] },
});

/** Fills the form in the page, then presses "Send request". */
const send = ({ reason, note }) => `(async () => {
  ${reason ? `document.querySelector('input[value="${reason}"]').click();` : ''}
  const box = document.querySelector('textarea');
  box.value = ${JSON.stringify(note)};
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((done) => setTimeout(done, 100));
  document.querySelector('button[type="submit"]').click();
})()`;

const REQUEST_PAGE = `/open-talent/${ID}/request`;

// --- The scout's own requests ---

const SENT_PAGE = '/scout/requests';
const mine = (number, talent_name, reason, status, day, has_contact = false) => ({
  request_id: `00000000-0000-4000-9000-00000000000${number}`,
  talent_name,
  reason,
  note: 'We would like to see more of you.',
  status,
  created_at: `2027-03-${String(day).padStart(2, '0')}T12:00:00Z`,
  has_contact,
});
const ROWS = {
  waiting: mine(1, 'Amine Invented', 'trial', 'pending', 14),
  shared: mine(2, 'Sana Invented', 'more_clips', 'accepted', 12, true),
  unshared: mine(3, 'Youssef Invented', 'watch_match', 'accepted', 10),
  declined: mine(4, 'Nadia Invented', 'hello', 'declined', 6),
  expired: mine(5, 'Karim Invented', 'trial', 'expired', 2),
  unnamed: mine(6, null, 'trial', 'pending', 1),
};
const SHARED_CONTACT = [
  { kind: 'email', value: 'sana.invented@example.com' },
  { kind: 'phone', value: '+216 00 000 000' },
  { kind: 'link', value: 'https://example.com/sana-invented/clips' },
];

// --- The talent's inbox ---

const TALENT = {
  display_name: 'Amine Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
  email: 'amine@example.com',
};
const INBOX_PAGE = '/open-talent/requests';
const LIST = '/api/talents/me/requests';
const asked = (number, scout_name, reason, note, status = 'pending') => ({
  request_id: `00000000-0000-4000-8000-00000000000${number}`,
  scout_name,
  reason,
  note,
  status,
  created_at: '2026-12-01T10:00:00Z',
  decided_at: status === 'pending' ? null : '2026-12-02T10:00:00Z',
  has_contact: false,
});
const WAITING = [
  asked(
    1,
    'Invented Coastal Academy',
    'trial',
    'We would like you to join a trial session on 14 March.',
  ),
  asked(
    2,
    'Sami Invented',
    'more_clips',
    'Good clips. Could you add a full half of a recent match?',
  ),
];
const ANSWERED = [
  asked(
    3,
    'Invented North Club',
    'watch_match',
    'We would like to watch your next match.',
    'accepted',
  ),
  asked(4, 'Nadia Invented', 'hello', 'I saw your profile and wanted to say hello.', 'declined'),
];
const inbox = (items) => {
  const count = (status) => items.filter((item) => item.status === status).length;
  return {
    items,
    counts: { pending: count('pending'), accepted: count('accepted'), declined: count('declined') },
  };
};
const FULL = inbox([...WAITING, ...ANSWERED]);

// --- The Shadow XI page, a working squad ---

const player = (number, display_name, position, age, strong_foot = 'right') => ({
  public_id: `00000000-0000-4000-a000-0000000000${String(number).padStart(2, '0')}`,
  display_name,
  position,
  strong_foot,
  age,
  city: 'Sfax',
});
const PITCHED = {
  GK: player(1, 'Walid Invented', 'GK', 23),
  LCB: player(2, 'Skander Invented', 'CB', 21),
  RCB: player(3, 'Nizar Invented', 'CB', 26),
  RB: player(4, 'Hatem Invented', 'RB', 20),
  LCM: player(5, 'Elyes Invented', 'CM', 22, 'left'),
  CM: player(6, 'Fares Invented', 'CM', 24),
  LW: player(7, 'Ziad Invented', 'LW', 19, 'left'),
  RW: player(8, 'Ines Invented', 'RW', 21),
};
const FITS = { LCB: 74, RCB: 71, RB: 68, LCM: 77, CM: 72, LW: 81 };
const SLOTS = ['GK', 'LB', 'LCB', 'RCB', 'RB', 'LCM', 'CM', 'RCM', 'LW', 'ST', 'RW'];
const SQUAD = {
  source: 'Self-reported',
  formation: '4-3-3',
  fit_caption: '% is the average of three self-rated skills for this position.',
  slots: SLOTS.map((slot) => ({ slot, player: PITCHED[slot] ?? null, fit: FITS[slot] ?? null })),
  shortlist: [
    player(9, 'Malek Invented', 'ST', 25),
    player(10, 'Aymen Invented', 'LB', 20, 'left'),
  ],
  stats: { filled: 8, average_age: 22.0, left_footed: 2 },
};
const SUGGESTED = [
  { ...player(11, 'Seif Invented', 'LB', 22, 'left'), fit: 73 },
  { ...player(12, 'Omar Invented', 'LB', 24), fit: null },
];

const click = (selector) => `document.querySelector('${selector}').click()`;
const pause = 'await new Promise((done) => setTimeout(done, 100));';
/** Presses these one after the other. */
const press = (...selectors) =>
  `(async () => { ${selectors.map((one) => `${click(one)}; ${pause}`).join(' ')} })()`;
/** Opens "Report" on the first card, writes, and presses these. */
const report = (words, ...then) =>
  `(async () => {
    ${click('mx-request-card .link')}; ${pause}
    const box = document.querySelector("textarea");
    box.value = ${JSON.stringify(words)};
    box.dispatchEvent(new Event("input"));
    ${['.panel button[type=submit]', ...then].map((one) => `${click(one)}; ${pause}`).join(' ')}
  })()`;
const REPORTED = 'Asked me to pay a fee for the trial.';
const filter = (status) => press(`[data-filter="${status}"]`);
/** On "Accepted": fills the sharing form with these [kind, value] pairs, then presses. */
const sharing = (items, ...then) =>
  `(async () => {
    ${click('[data-filter="accepted"]')}; ${pause}
    if (document.querySelector(".open")) { ${click('.open')}; ${pause} }
    for (const [place, [kind, value]] of ${JSON.stringify(items)}.entries()) {
      if (place) { ${click('.add')}; ${pause} }
      const item = document.querySelectorAll(".item")[place];
      item.querySelector('input[value="' + kind + '"]').click(); ${pause}
      const box = item.querySelector(".box");
      box.value = value;
      box.dispatchEvent(new Event("input"));
    }
    ${then.map((one) => `${click(one)}; ${pause}`).join(' ')}
  })()`;
const SHARED = inbox([...WAITING, { ...ANSWERED[0], has_contact: true }, ANSWERED[1]]);
const ONE = [['email', 'amine@example.com']];

// `path` is the page (the request form if not said), `me` is who is signed in,
// `inbox` the talent's list (`then`, the second time it is read, is `again`),
// `post` what sending or answering is answered, `act` what is done on
// the page and `ready` what to wait for after it.
const SHOTS = [
  { name: 'shadow-xi-page', path: '/scout/shadow-xi', ready: 'mx-shadow-view .row' },
  // The Rules page as anyone sees it, for the sentence in card 02.
  { name: 'rules-02', path: '/rules', visitor: true, ready: 'mx-rules .report' },
  // The Rules page with its "Your data" card, and the privacy notice, at 1280, 375 and 320.
  { name: 'rules-page', path: '/rules', visitor: true, account: true, ready: 'mx-rules .data__button' },
  { name: 'privacy', path: '/privacy', visitor: true, account: true, ready: 'mx-privacy .card' },
  // The sign-up consent box (PR 5, SU10): its two links, at 1280, 375 and 320.
  { name: 'signup-consent', path: '/register', visitor: true, account: true, ready: 'mx-register .agree' },
  { name: 'request-empty', ready: 'mx-request-view textarea' },
  {
    name: 'request-reason-missing',
    ready: 'mx-request-view textarea',
    act: send({ note: NOTE }),
    then: '#reason-error',
  },
  {
    name: 'request-contact-details',
    ready: 'mx-request-view textarea',
    post: refusal(422, 'contact_details', 'Do not put contact details in your message.', [
      'body',
      'note',
    ]),
    act: send({ reason: 'trial', note: 'Write to me at sami@example.com about a trial.' }),
    then: '#note-error',
  },
  {
    name: 'request-too-many',
    ready: 'mx-request-view textarea',
    // The scout's fourth try in an hour: the API says when to come back.
    post: { status: 429, body: { detail: 'Too many attempts.' }, retryAfter: 2400 },
    act: send({ reason: 'trial', note: NOTE }),
    then: 'p[role="alert"]',
  },
  {
    name: 'request-sent',
    ready: 'mx-request-view textarea',
    post: { status: 201, body: { request_id: ID, status: 'pending' } },
    act: send({ reason: 'trial', note: NOTE }),
    then: '.sent',
  },
  {
    name: 'confirm-email-card',
    me: { ...SCOUT, email_verified: false, scout_verified: false },
    ready: 'mx-confirm-email .card',
  },
  {
    name: 'waiting-card',
    me: { ...SCOUT, scout_verified: false },
    ready: 'mx-scout-verify .card',
  },
  ...[
    { name: 'scout-requests-empty', sent: [] },
    { name: 'scout-requests-waiting', sent: [ROWS.waiting] },
    { name: 'scout-requests-accepted-no-contact', sent: [ROWS.unshared] },
    {
      name: 'scout-requests-contact-shown',
      sent: [ROWS.shared],
      detail: { status: 200, body: { ...ROWS.shared, contact: SHARED_CONTACT } },
      act: press('mx-shown-contact .toggle'),
      then: 'mx-shown-contact li',
    },
    { name: 'scout-requests-declined', sent: [ROWS.declined] },
    { name: 'scout-requests-expired', sent: [ROWS.expired] },
    { name: 'scout-requests-no-name', sent: [ROWS.unnamed] },
    { name: 'scout-requests-all', sent: Object.values(ROWS) },
    {
      name: 'scout-requests-429',
      sent: [ROWS.shared],
      detail: { status: 429, body: { detail: 'Too many attempts.' }, retryAfter: 600 },
      act: press('mx-shown-contact .toggle'),
      then: 'mx-shown-contact .error',
    },
    {
      name: 'scout-requests-confirm-email',
      me: { ...SCOUT, email_verified: false },
      ready: 'mx-confirm-email',
    },
    {
      name: 'scout-requests-unverified',
      me: { ...SCOUT, scout_verified: false },
      ready: 'mx-scout-verify .card',
    },
  ].map((one) => ({ path: SENT_PAGE, ready: 'mx-sent-view .card', ...one })),
  ...[
    { name: 'inbox-new' },
    { name: 'inbox-accepted', act: filter('accepted'), then: '.status' },
    { name: 'inbox-declined', act: filter('declined'), then: '.status' },
    { name: 'inbox-confirm-decline', act: press('.decline'), then: '.confirm' },
    {
      name: 'inbox-just-accepted',
      post: { status: 200, body: { ...WAITING[0], status: 'accepted' } },
      act: press('.accept'),
      then: '.status',
    },
    { name: 'inbox-empty-new', inbox: inbox(ANSWERED) },
    {
      name: 'inbox-empty-accepted',
      inbox: inbox(WAITING),
      act: filter('accepted'),
      then: '.empty',
    },
    {
      name: 'inbox-empty-declined',
      inbox: inbox(WAITING),
      act: filter('declined'),
      then: '.empty',
    },
    { name: 'inbox-none', inbox: inbox([]) },
    {
      name: 'inbox-429',
      post: { status: 429, body: { detail: 'Too many attempts.' }, retryAfter: 600 },
      act: press('.accept'),
      then: '[role="alert"]',
    },
    {
      // The request went away between reading the list and answering it.
      name: 'inbox-404-reload',
      post: { status: 404, body: { detail: 'Request not found.' } },
      again: inbox([WAITING[1], ...ANSWERED]),
      act: press('.accept'),
      then: '[role="alert"]',
    },
    { name: 'inbox-report-form', act: press('mx-request-card .link'), then: '.panel textarea' },
    { name: 'inbox-report-empty', act: report(''), then: '.panel .error' },
    { name: 'inbox-report-confirm', act: report(REPORTED), then: '.confirm' },
    {
      name: 'inbox-report-429',
      post: { status: 429, body: { detail: 'Too many attempts.' }, retryAfter: 600 },
      act: report(REPORTED, '.yes'),
      then: '.confirm .error',
    },
    {
      name: 'inbox-report-sent',
      post: { status: 202, body: { message: 'Received.' } },
      again: inbox([{ ...WAITING[0], status: 'declined' }, WAITING[1], ...ANSWERED]),
      act: report(REPORTED, '.yes'),
      then: '.done',
    },
    { name: 'inbox-report-accepted', act: filter('accepted'), then: '.status' },
    { name: 'inbox-share-form', act: sharing([]), then: '.send' },
    {
      name: 'inbox-share-item-error',
      post: {
        status: 422,
        body: {
          detail: [
            {
              loc: ['body', 'items', 1, 'value'],
              code: 'invalid_link',
              msg: 'Enter a full link that starts with https://.',
            },
          ],
        },
      },
      act: sharing([...ONE, ['link', 'example.com/my-clips']], '.send'),
      then: '.item .error',
    },
    {
      name: 'inbox-share-three',
      act: sharing([...ONE, ['phone', '+216 00 000 000'], ['link', 'https://example.com/clips']]),
      then: '.item:nth-of-type(3)',
    },
    { name: 'inbox-share-folded', act: filter('accepted'), then: '.open' },
    { name: 'inbox-share-shared', inbox: SHARED, act: filter('accepted'), then: '.change' },
    { name: 'inbox-share-changing', inbox: SHARED, act: sharing([], '.change'), then: '.send' },
    {
      name: 'inbox-share-stopped',
      inbox: SHARED,
      post: { status: 204 },
      act: sharing([], '.stop'),
      then: '.open',
    },
    {
      name: 'inbox-share-429',
      post: { status: 429, body: { detail: 'Too many attempts.' }, retryAfter: 600 },
      act: sharing(ONE, '.send'),
      then: '.step > .error',
    },
  ].map((one) => ({
    path: INBOX_PAGE,
    me: TALENT,
    ready: 'mx-inbox-view .safety',
    ...one,
  })),
];

// Forgot password, Reset password, Confirm email and the Log in card after sign-up.
// Invented token and address. Each is also taken at 320px, the narrowest screen.
const TOKEN = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v';
const EMAIL_OFF = 'Request received. Email is not switched on yet, so no link was sent to your inbox.';
const askReset = `(async () => {
  const box = document.querySelector('#forgot-email');
  box.value = 'ana@example.com';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  ${pause}
  document.querySelector('button[type="submit"]').click();
})()`;
const tooShort = `(async () => {
  const box = document.querySelector('#reset-password');
  box.value = 'short';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  ${pause}
  document.querySelector('button[type="submit"]').click();
})()`;
SHOTS.push(
  ...[
    { name: 'account-forgot', path: '/forgot-password', ready: 'mx-forgot-password .card' },
    {
      name: 'account-forgot-sent',
      path: '/forgot-password',
      ready: 'mx-forgot-password .card',
      post: { status: 202, body: { message: EMAIL_OFF } },
      act: askReset,
      then: '.notice--status',
    },
    {
      name: 'account-reset',
      path: `/reset-password#token=${TOKEN}`,
      ready: 'mx-reset-password form',
    },
    {
      name: 'account-reset-too-short',
      path: `/reset-password#token=${TOKEN}`,
      ready: 'mx-reset-password form',
      act: tooShort,
      then: '.notice--error',
    },
    { name: 'account-reset-no-link', path: '/reset-password', ready: 'mx-reset-password .card' },
    { name: 'account-confirm-signed-out', path: '/verify-email', ready: 'mx-verify-email .submit' },
    // The public Talents explainer (a visitor), at 1280, 375 and 320.
    { name: 'talents-explainer', path: '/talents', ready: 'mx-talents .card', account: true },
    {
      name: 'account-confirm-signed-in',
      path: '/verify-email',
      me: { ...SCOUT, email_verified: false, scout_verified: false },
      ready: 'mx-verify-email button.submit',
    },
    {
      name: 'account-confirm-asked',
      path: '/verify-email',
      me: { ...SCOUT, email_verified: false, scout_verified: false },
      ready: 'mx-verify-email button.submit',
      post: { status: 202, body: { message: EMAIL_OFF } },
      act: press('mx-verify-email button.submit'),
      then: '.notice--status',
    },
    { name: 'account-login-registered', path: '/login?registered=1', ready: 'mx-login .notice' },
  ].map((one) => ({ visitor: !one.me, account: true, ...one })),
);

let shot; // the one being taken: the invented API answers for it
let reads; // how often it has read the inbox
function api(request, response) {
  const path = new URL(request.url, 'http://local').pathname;
  const answer = (status, body, headers = {}) => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  };
  if (path === '/api/auth/me' && shot.visitor) return answer(401, { detail: 'Not signed in.' });
  if (path === '/api/auth/me') return answer(200, shot.me ?? SCOUT);
  if (path === `/api/talents/${ID}` && request.method === 'GET') return answer(200, PLAYER);
  if (path === '/api/scout/shadow-xi') return answer(200, SQUAD);
  if (path === '/api/scout/shadow-xi/suggestions') {
    return answer(200, {
      source: 'Self-reported',
      slot: 'LB',
      fit_caption: SQUAD.fit_caption,
      items: SUGGESTED,
    });
  }
  if (path === '/api/scout/requests') return answer(200, { items: shot.sent ?? [] });
  if (path.startsWith('/api/scout/requests/')) {
    const { status, body, retryAfter } = shot.detail;
    return answer(status, body, retryAfter ? { 'retry-after': String(retryAfter) } : {});
  }
  if (path === LIST && request.method === 'GET') {
    return answer(200, (reads++ && shot.again) || (shot.inbox ?? FULL));
  }
  if (request.method !== 'GET' && shot.post) {
    const { status, body, retryAfter } = shot.post;
    return answer(status, body, retryAfter ? { 'retry-after': String(retryAfter) } : {});
  }
  return answer(404, { detail: 'Not invented.' });
}

mkdirSync(out, { recursive: true });
const server = await serve({ app, spec: join(frontend, '../design/canvas-spec'), api });
const browser = await openBrowser();
try {
  for (shot of SHOTS.filter((one) => !only || one.name.startsWith(only))) {
    // 1920 is the desktop scale (difference 13). MX_ZOOM=0.8 tries another scale for one run.
    for (const width of shot.account ? [1280, 1920, 375, 320] : [1280, 1920, 375]) {
      const height = width >= 1280 ? 900 : 812;
      reads = 0;
      // A page that differs only by its #fragment is not loaded again: leave it first.
      if (shot.path?.includes('#')) await browser.open(server.url + '/rules', { width, height, ready: 'main' });
      await browser.open(server.url + (shot.path ?? REQUEST_PAGE), {
        width,
        height,
        ready: shot.ready,
      });
      if (shot.act) {
        await browser.evaluate(shot.act);
        await browser.waitFor(shot.then);
      }
      if (process.env.MX_ZOOM) {
        await browser.evaluate(`document.documentElement.style.setProperty('--mx-zoom', '${Number(process.env.MX_ZOOM)}')`);
      }
      const size = await browser.measure('body');
      // The focus ring of a moved-to element is kept: it is part of what a person sees.
      const png = await browser.screenshot({
        x: 0,
        y: 0,
        width,
        height: Math.max(height, size.pageHeight),
      });
      writeFileSync(join(out, `${shot.name}-${width}${process.env.MX_ZOOM ? `-zoom${process.env.MX_ZOOM}` : ''}.png`), png);
      const sideways = size.pageWidth > width ? `  SCROLLS SIDEWAYS: ${size.pageWidth}px` : '';
      console.log(`${shot.name}-${width}${process.env.MX_ZOOM ? `-zoom${process.env.MX_ZOOM}` : ''}.png  ${size.pageWidth}x${size.pageHeight}${sideways}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}

if (only) process.exit(0); // the Shadow XI shots below are for the full run

// --- Shadow XI, every state ---
// The design build's fixtures (src/app/canvas/shadow-xi): run `npm run design:check`
// first. Their header is the artboard's: shadow-xi-page above has the site's.

const design = join(frontend, 'dist/design/browser');
if (!existsSync(join(design, 'index.html'))) throw new Error('Run `npm run design:check` first.');

const SHADOW = [
  '433',
  '442',
  '352',
  'empty',
  'full',
  'list-full',
  'card',
  'card-unknown',
  'card-move',
  'card-remove',
  'failed',
  'card-shortlist',
  'moved',
];

/** Pairs of cards on the pitch that touch, and cards that leave it. */
const CROWDED = `(() => {
  const pitch = document.querySelector('.pitch').getBoundingClientRect();
  const cards = [...document.querySelectorAll('.spot')].map((one) => [
    one.dataset.slot, one.getBoundingClientRect()]);
  const found = cards
    .filter(([, a]) => a.left < pitch.left || a.right > pitch.right
      || a.top < pitch.top || a.bottom > pitch.bottom)
    .map(([slot]) => slot + ' leaves the pitch');
  cards.forEach(([one, a], i) => cards.slice(i + 1).forEach(([other, b]) => {
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
      found.push(one + ' touches ' + other);
    }
  }));
  return found;
})()`;

const drawn = await serve({ app: design, spec: join(frontend, '../design/canvas-spec') });
const second = await openBrowser();
try {
  for (const state of SHADOW) {
    // 320px is only checked, not kept.
    for (const width of [1280, 375, 320]) {
      const height = width === 1280 ? 900 : 812;
      await second.open(`${drawn.url}/__design/shadow-xi?state=${state}`, {
        width,
        height,
        ready: 'mx-shadow-view .pitch',
      });
      const size = await second.measure('body');
      const crowded = await second.evaluate(CROWDED);
      const name = `shadow-${state}-${width}.png`;
      if (width !== 320) {
        const png = await second.screenshot({
          x: 0,
          y: 0,
          width,
          height: Math.max(height, size.pageHeight),
        });
        writeFileSync(join(out, name), png);
      }
      const sideways = size.pageWidth > width ? `  SCROLLS SIDEWAYS: ${size.pageWidth}px` : '';
      console.log(
        `${width === 320 ? `(checked at 320) ${state}` : name}  ` +
          `${size.pageWidth}x${size.pageHeight}${sideways}` +
          (crowded.length ? `  CROWDED: ${crowded.join(', ')}` : ''),
      );
    }
  }
} finally {
  await second.close();
  await drawn.close();
}
console.log(`\nSaved in ${out}`);
