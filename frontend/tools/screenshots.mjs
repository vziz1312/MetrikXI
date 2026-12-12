// Screenshots of states no artboard draws, for the owner to approve: the real app
// (run `npm run build` first) with invented answers in place of the API, at 1280px
// and at 375px. Every person, message and number here is made up, and adult.
//
//   node tools/screenshots.mjs        -> dist/screenshots/ (ignored by Git)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from './browser.mjs';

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

// `me` is who is signed in, `post` what sending is answered, `act` what is done on
// the page and `ready` what to wait for after it.
const SHOTS = [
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
];

let shot; // the one being taken: the invented API answers for it
function api(request, response) {
  const path = new URL(request.url, 'http://local').pathname;
  const answer = (status, body, headers = {}) => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  };
  if (path === '/api/auth/me') return answer(200, shot.me ?? SCOUT);
  if (path === `/api/talents/${ID}` && request.method === 'GET') return answer(200, PLAYER);
  if (request.method === 'POST' && shot.post) {
    const { status, body, retryAfter } = shot.post;
    return answer(status, body, retryAfter ? { 'retry-after': String(retryAfter) } : {});
  }
  return answer(404, { detail: 'Not invented.' });
}

mkdirSync(out, { recursive: true });
const server = await serve({ app, spec: join(frontend, '../design/canvas-spec'), api });
const browser = await openBrowser();
try {
  for (shot of SHOTS) {
    for (const width of [1280, 375]) {
      const height = width === 375 ? 812 : 900;
      await browser.open(server.url + REQUEST_PAGE, { width, height, ready: shot.ready });
      if (shot.act) {
        await browser.evaluate(shot.act);
        await browser.waitFor(shot.then);
      }
      const size = await browser.measure('body');
      // The focus ring of a moved-to element is kept: it is part of what a person sees.
      const png = await browser.screenshot({
        x: 0,
        y: 0,
        width,
        height: Math.max(height, size.pageHeight),
      });
      writeFileSync(join(out, `${shot.name}-${width}.png`), png);
      const sideways = size.pageWidth > width ? `  SCROLLS SIDEWAYS: ${size.pageWidth}px` : '';
      console.log(`${shot.name}-${width}.png  ${size.pageWidth}x${size.pageHeight}${sideways}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`\nSaved in ${out}`);
