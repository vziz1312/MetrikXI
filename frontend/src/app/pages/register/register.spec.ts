import { openPage } from '../../auth/page-harness';
import { PRIVACY_VERSION } from '../privacy/privacy-notice';
import { OLD_PAGE } from './register';

// Every person and password here is invented.
const PASSWORD = 'a-made-up-passphrase';
const DETAILS = {
  email: 'ana@example.com',
  password: PASSWORD,
  role: 'player',
  display_name: 'Ana Invented',
  date_of_birth: '1990-01-31',
  consent_version: PRIVACY_VERSION, // the one constant of the notice, never a copy of its text
};
const REPLY =
  'Your request was received. Email is not switched on yet, so no confirmation link was sent. You can log in now.';

type Opened = Awaited<ReturnType<typeof openPage>>;

const side = (t: Opened, name: 'player' | 'scout') =>
  t.q<HTMLButtonElement>(`.side[data-side="${name}"]`)!;

const picked = (t: Opened) =>
  Array.from(
    t.page.querySelectorAll<HTMLElement>('.side[aria-pressed="true"]'),
    (b) => b.dataset['side'],
  );

const errors = (t: Opened) =>
  Array.from(t.page.querySelectorAll('.notice--error'), (n) => n.textContent?.trim());

async function choose(t: Opened, name: 'player' | 'scout') {
  side(t, name).click();
  await t.refresh();
}

async function agree(t: Opened) {
  t.q<HTMLInputElement>('input[type="checkbox"]')!.click();
  await t.refresh();
}

/** Everything but the side and the tick. */
async function type(t: Opened, birth = '31/01/1990', email = 'ana@example.com') {
  await t.fill('#register-name', ' Ana Invented ');
  await t.fill('#register-email', email);
  await t.fill('#register-password', PASSWORD);
  await t.fill('#register-birth', birth);
}

async function fillIn(t: Opened, birth?: string, email?: string) {
  await choose(t, 'player');
  await type(t, birth, email);
  await agree(t);
}

/** Fills in, sends and answers with this. */
async function send(
  t: Opened,
  body: object | string | null,
  status: number,
  headers: Record<string, string> = {},
) {
  await fillIn(t);
  await t.submit();
  return t.reply('/api/auth/register', body, status, headers);
}

describe('Sign up page', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says what core/SignUp says, with the approved changes', async () => {
    const t = await openPage('/register');
    const words = t.page.textContent!.replace(/\s+/g, ' ');
    for (const said of [
      'Pick your side.',
      'Show your skills and get found. Free.',
      'Find players who fit. Verified accounts only.',
      'You must be 18 or over to use MetrikXI.',
      'At least 10 characters. Avoid common passwords.',
      'Private. We use it to check you are 18 or over and to show a player’s age. Format: DD/MM/YYYY.',
      'Already on the pitch?',
    ]) {
      expect(words).toContain(said);
    }
    expect(words).not.toMatch(/Step 1|Under 18|guardian|Free, always|for now/);
    expect(t.q('button[type="submit"]')?.textContent?.trim()).toBe('Create my account');
  });

  it('offers two sides, no admin, and picks neither on arrival', async () => {
    const t = await openPage('/register');
    const sides = Array.from(
      t.page.querySelectorAll<HTMLElement>('.side'),
      (b) => b.dataset['side'],
    );
    expect(sides).toEqual(['player', 'scout']);
    expect(picked(t)).toEqual([]);

    await choose(t, 'scout');
    expect(picked(t)).toEqual(['scout']);
    await choose(t, 'player');
    expect(picked(t)).toEqual(['player']);
  });

  it.each([
    ['talent', ['player']],
    ['player', ['player']], // Home's links
    ['scout', ['scout']],
    ['admin', []],
    ['toString', []],
    ['', []],
  ])('?role=%s picks %j', async (role, expected) => {
    const t = await openPage(`/register?role=${role}`);
    expect(picked(t)).toEqual(expected);
  });

  it('starts with empty boxes and no tick, with the right keyboard and autofill', async () => {
    const t = await openPage('/register');
    for (const [box, type, autocomplete, inputmode] of [
      ['#register-name', 'text', 'name', null],
      ['#register-email', 'email', 'email', 'email'],
      ['#register-password', 'password', 'new-password', null],
      ['#register-birth', 'text', 'bday', 'numeric'],
    ] as const) {
      const input = t.q<HTMLInputElement>(box)!;
      expect(input.value).toBe('');
      expect(input.type).toBe(type);
      expect(input.getAttribute('autocomplete')).toBe(autocomplete);
      expect(input.getAttribute('inputmode')).toBe(inputmode);
    }
    expect(t.q('#register-birth')?.getAttribute('placeholder')).toBe('DD/MM/YYYY');
    expect(t.q<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
  });

  it('asks to confirm the age with the tick, and links each page in a new tab (SU10)', async () => {
    const t = await openPage('/register');
    expect(t.q('.agree')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'I am 18 or over and I agree to the Rules and the Privacy notice',
    );
    const links = Array.from(t.page.querySelectorAll<HTMLAnchorElement>('.agree a'));
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target')])).toEqual([
      ['Rules', '/rules', '_blank'],
      ['Privacy notice', '/privacy', '_blank'],
    ]);
    // Inside one span with the words, or the flex row splits the sentence in two.
    for (const link of links) expect(link.parentElement!.matches('.agree > span')).toBe(true);
    // The old wording is gone.
    expect(t.page.textContent).not.toContain('Privacy and rules');
  });

  it('sends the notice version 2026-12-16, from the constant', async () => {
    expect(PRIVACY_VERSION).toBe('2026-12-16');
    const t = await openPage('/register');
    const request = await send(t, { message: REPLY }, 202);
    expect(request.body.consent_version).toBe('2026-12-16');
  });

  it('sends nothing, not even the version, while the box is unticked', async () => {
    const t = await openPage('/register');
    await choose(t, 'player');
    await type(t);
    await t.submit();
    await t.expectNoRequest('/api/auth/register');
  });

  it('says in plain words that the page is out of date when the API refuses the version', async () => {
    const t = await openPage('/register');
    await send(
      t,
      {
        detail: [
          { loc: ['body', 'consent_version'], msg: 'Reload the page and try again.', code: 'invalid_value' },
        ],
      },
      422,
    );
    const alert = t.q('[role="alert"]')!;
    expect(alert.textContent?.trim()).toBe(OLD_PAGE);
    expect(OLD_PAGE).toBe(
      'The privacy notice has changed since this page opened. Reload the page, then try again.',
    );
    expect(alert.textContent).not.toContain('Something went wrong');
    expect(document.activeElement).toBe(alert);
    // Nothing the person typed is lost, and no box is marked wrong.
    expect(t.q<HTMLInputElement>('#register-email')?.value).toBe('ana@example.com');
    expect(t.page.querySelectorAll('[aria-invalid="true"]').length).toBe(0);
    expect(t.router.url).toBe('/register');
  });

  it('asks for everything and sends nothing when the form is empty', async () => {
    const t = await openPage('/register');
    const event = await t.submit();
    expect(event.defaultPrevented).toBe(true);
    expect(errors(t)).toEqual([
      'Choose how you will use MetrikXI.',
      'Enter your name.',
      'Enter your email address.',
      'Choose a password.',
      'Enter your date of birth.',
      'Tick the box to create your account.',
    ]);
    expect(document.activeElement).toBe(side(t, 'player'));
    await t.expectNoRequest('/api/auth/register');
  });

  it('says clearly when no side is picked', async () => {
    const t = await openPage('/register');
    await type(t);
    await agree(t);
    await t.submit();
    expect(errors(t)).toEqual(['Choose how you will use MetrikXI.']);
    expect(side(t, 'player').getAttribute('aria-describedby')).toBe('register-role-note');
    await t.expectNoRequest('/api/auth/register');

    await choose(t, 'scout');
    expect(errors(t)).toEqual([]);
  });

  it('needs the box ticked', async () => {
    const t = await openPage('/register');
    await choose(t, 'player');
    await type(t);
    await t.submit();
    expect(errors(t)).toEqual(['Tick the box to create your account.']);
    expect(document.activeElement).toBe(t.q('input[type="checkbox"]'));
    await t.expectNoRequest('/api/auth/register');
  });

  it.each([
    ['31-01-1990', 'Write the date as DD/MM/YYYY, for example 14/03/2007.'],
    ['4/3/2007', 'Write the date as DD/MM/YYYY, for example 14/03/2007.'],
    ['31/01/90', 'Write the date as DD/MM/YYYY, for example 14/03/2007.'],
    ['1990-01-31', 'Write the date as DD/MM/YYYY, for example 14/03/2007.'],
    ['31/02/1990', 'Enter a valid date of birth.'],
    ['01/01/2090', 'Enter a valid date of birth.'],
    ['01/01/1900', 'Enter a valid date of birth.'],
    ['01/06/2015', 'You must be 18 or over to use MetrikXI.'],
  ])('answers the date %s with "%s"', async (birth, message) => {
    const t = await openPage('/register');
    await fillIn(t, birth);
    await t.submit();
    expect(t.q('#register-birth-note')?.textContent?.trim()).toBe(message);
    expect(t.q('#register-birth')?.getAttribute('aria-invalid')).toBe('true');
    await t.expectNoRequest('/api/auth/register');
  });

  it('says the age rule once: the line goes while the under-18 error says it', async () => {
    const t = await openPage('/register');
    const rule = 'You must be 18 or over to use MetrikXI.';
    const times = () => t.page.textContent!.split(rule).length - 1;
    expect(t.q('.adults')?.textContent).toBe(rule);

    await fillIn(t, '01/06/2015');
    await t.submit();
    expect(t.q('.adults')).toBeNull();
    expect(times()).toBe(1);

    // Another date error says something else, so the line is back.
    await fillIn(t, '31/02/1990');
    await t.submit();
    expect(t.q('.adults')?.textContent).toBe(rule);
    expect(times()).toBe(1);
  });

  /** One edit of the date box, as a browser reports it. */
  async function edit(t: Opened, value: string, inputType: string, caret = value.length) {
    const box = t.q<HTMLInputElement>('#register-birth')!;
    box.value = value;
    box.setSelectionRange(caret, caret);
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    await t.refresh();
    return box;
  }

  it('adds the slashes while typing, and Backspace gets past one', async () => {
    const t = await openPage('/register');
    const box = t.q<HTMLInputElement>('#register-birth')!;
    for (const key of '14032007') await edit(t, box.value + key, 'insertText');
    expect(box.value).toBe('14/03/2007');
    await edit(t, box.value + '9', 'insertText');
    expect(box.value).toBe('14/03/2007');

    // The caret is just after the first slash.
    await edit(t, '1403/2007', 'deleteContentBackward', 2);
    expect(box.value).toBe('10/32/007');
    expect(box.selectionStart).toBe(1);
  });

  it.each(['14032007', '14/03/2007', ' 14/03/2007 '])('sends a pasted %j', async (text) => {
    const t = await openPage('/register');
    await fillIn(t);
    expect((await edit(t, text, 'insertFromPaste')).value).toBe('14/03/2007');
    await t.submit();
    const request = await t.reply('/api/auth/register', { message: REPLY }, 202);
    expect(request.body).toEqual({ ...DETAILS, date_of_birth: '2007-03-14' });
  });

  it('refuses a pasted 2007-03-14 without converting it', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    const box = await edit(t, '2007-03-14', 'insertFromPaste');
    await t.submit();
    expect(box.value).toBe('2007-03-14');
    expect(t.q('#register-birth-note')?.textContent?.trim()).toBe(
      'Write the date as DD/MM/YYYY, for example 14/03/2007.',
    );
    await t.expectNoRequest('/api/auth/register');
  });

  it('checks the password length before sending', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.fill('#register-password', 'short');
    await t.submit();
    expect(errors(t)).toEqual(['Use at least 10 characters.']);
    await t.expectNoRequest('/api/auth/register');
  });

  it('shows and hides the password on request', async () => {
    const t = await openPage('/register');
    const peek = t.q<HTMLButtonElement>('.peek')!;
    peek.click();
    await t.refresh();
    expect(t.q<HTMLInputElement>('#register-password')?.type).toBe('text');
    expect(peek.getAttribute('aria-pressed')).toBe('true');
  });

  it('sends the date the way the API writes it, never the tick, then opens Log in', async () => {
    const t = await openPage('/register');
    const request = await send(t, { message: REPLY }, 202);
    expect(request.body).toEqual(DETAILS);
    expect(request.urlWithParams).toBe('/api/auth/register');
    await t.until('/login?registered=1');
    expect(t.router.url).toBe('/login?registered=1');
    expect(t.q('[role="status"]')?.textContent).toBe(
      'Your request was received. You can log in now. Email is not switched on yet, so no confirmation link was sent.',
    );
  });

  // The API replies the same for a new and a taken address (backend tests). The
  // page must add nothing that tells them apart, and never shows the reply.
  it('ends up the same whatever the 202 says, and never names the address', async () => {
    const t = await openPage('/register');
    const seen: string[] = [];
    for (const message of [REPLY, 'Something else entirely.']) {
      await t.harness.navigateByUrl('/register');
      await t.refresh();
      await send(t, { message }, 202);
      await t.until('/login?registered=1');
      expect(t.page.textContent).not.toContain('ana@example.com');
      seen.push(t.page.textContent!);
    }
    expect(seen[1]).toBe(seen[0]);
  });

  it.each([
    ['email', '#register-email', 'Enter a valid email address.'],
    ['password', '#register-password', 'That password is too common. Choose another one.'],
    ['display_name', '#register-name', 'Use a shorter name.'],
    ['date_of_birth', '#register-birth', 'Enter a valid date of birth.'],
  ])('puts the server’s message about %s next to its box', async (name, box, msg) => {
    const t = await openPage('/register');
    await send(t, { detail: [{ loc: ['body', name], msg }] }, 422);
    expect(t.q(`${box}-note`)?.textContent?.trim()).toBe(msg);
    expect(t.q(box)?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(t.q(box));
    expect(t.page.innerHTML).not.toContain(PASSWORD); // not in any message or attribute
    expect(t.router.url).toBe('/register');
  });

  it('clears a server message once the person edits that box', async () => {
    const t = await openPage('/register');
    await send(
      t,
      { detail: [{ loc: ['body', 'email'], msg: 'Enter a valid email address.' }] },
      422,
    );
    await t.fill('#register-email', 'ana2@example.com');
    expect(t.q('#register-email')?.getAttribute('aria-invalid')).toBeNull();
    expect(errors(t)).toEqual([]);
  });

  it.each([
    [500, null, 'Something went wrong. Try again.'],
    [503, null, "We're busy. Try again in a moment."],
    [422, { detail: 'x' }, 'Check the form and try again.'],
  ])('says so after a %i, and keeps what was typed', async (status, body, message) => {
    const t = await openPage('/register');
    await send(t, body, status);
    const alert = t.q('[role="alert"]')!;
    expect(alert.textContent?.trim()).toBe(message);
    expect(document.activeElement).toBe(alert);
    expect(t.q<HTMLInputElement>('#register-email')?.value).toBe('ana@example.com');
    expect(t.q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });

  it('says so when the API cannot be reached', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    t.http.expectOne('/api/auth/register').error(new ProgressEvent('error'));
    await t.refresh();
    expect(t.q('[role="alert"]')?.textContent?.trim()).toBe(
      "Can't connect. Check your connection and try again.",
    );
  });

  it('says how long to wait after too many sign-ups', async () => {
    const t = await openPage('/register');
    await send(t, { detail: 'x' }, 429, { 'Retry-After': '3600' });
    expect(t.q('[role="alert"]')?.textContent?.trim()).toBe(
      'Too many attempts. Try again in about 60 minutes.',
    );
  });

  it('cannot be sent twice at once', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    await t.submit();
    t.http.expectOne('/api/auth/register');
    const button = t.q<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.disabled).toBe(true);
    expect(button.textContent?.trim()).toBe('Working…');
  });

  it('leaves a new scout at the wait card once they log in and look for players', async () => {
    const t = await openPage('/register?role=scout');
    await type(t);
    await agree(t);
    await t.submit();
    const request = await t.reply('/api/auth/register', { message: REPLY }, 202);
    expect(request.body).toEqual({ ...DETAILS, role: 'scout' });
    await t.until('/login?registered=1');

    const scout = {
      display_name: 'Ana',
      role: 'scout',
      email_verified: true,
      scout_verified: false,
    };
    await t.fill('#login-email', 'ana@example.com');
    await t.fill('#login-password', PASSWORD);
    await t.submit();
    await t.reply('/api/auth/login', scout);
    await t.until('/');
    await t.harness.navigateByUrl('/open-talent');
    await t.refresh();
    t.http
      .expectOne((asked) => asked.url === '/api/talents')
      .flush(null, { status: 403, statusText: 'Forbidden' });
    await t.refresh();
    await t.reply('/api/auth/me', scout);
    expect(t.q('h1')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Waiting for verification.');
  });

  it('sends someone already signed in Home', async () => {
    const t = await openPage('/register', {
      display_name: 'A',
      role: 'player',
      email_verified: true,
      scout_verified: false,
    });
    expect(t.router.url).toBe('/');
  });

  it('keeps nothing in localStorage or sessionStorage', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const t = await openPage('/register');
    await send(t, { message: 'ok' }, 202);
    expect(set).not.toHaveBeenCalled();
  });
});
