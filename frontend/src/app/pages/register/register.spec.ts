import { openPage } from '../../auth/page-harness';

// Every person and password here is invented.
const PASSWORD = 'a-made-up-passphrase';
const DETAILS = {
  email: 'ana@example.com',
  password: PASSWORD,
  role: 'player',
  display_name: 'Ana Invented',
  date_of_birth: '1990-01-31',
};

async function fillIn(t: Awaited<ReturnType<typeof openPage>>, birth = '1990-01-31') {
  t.q<HTMLInputElement>('input[value="player"]')!.click();
  await t.fill('#register-name', ' Ana Invented ');
  await t.fill('#register-email', 'ana@example.com');
  await t.fill('#register-password', PASSWORD);
  await t.fill('#register-birth', birth);
}

const checked = (t: Awaited<ReturnType<typeof openPage>>) =>
  Array.from(t.page.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .filter((r) => r.checked)
    .map((r) => r.value);

describe('Sign up page', () => {
  afterEach(() => vi.restoreAllMocks());

  it('offers exactly two sides, and no admin', async () => {
    const t = await openPage('/register');
    const values = Array.from(
      t.page.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      (r) => r.value,
    );
    expect(values).toEqual(['player', 'scout']);
    expect(checked(t)).toEqual([]);
    expect(t.q('legend')?.textContent).toContain('playing on the pitch');
    expect(t.page.textContent).toContain('aged 18 and over');
    expect(t.q<HTMLInputElement>('#register-password')?.type).toBe('password');
    expect(t.q('#register-password')?.getAttribute('autocomplete')).toBe('new-password');
    expect(t.q<HTMLInputElement>('#register-birth')?.type).toBe('date');
  });

  it.each([
    ['scout', ['scout']],
    ['player', ['player']],
    ['admin', []],
    ['', []],
  ])('?role=%s preselects %j', async (role, expected) => {
    const t = await openPage(`/register?role=${role}`);
    expect(checked(t)).toEqual(expected);
  });

  it('asks for everything and sends nothing when the form is empty', async () => {
    const t = await openPage('/register');
    const event = await t.submit();
    expect(event.defaultPrevented).toBe(true);
    const notes = Array.from(t.page.querySelectorAll('.note-error, .note--error'), (n) =>
      n.textContent?.trim(),
    );
    expect(notes).toEqual([
      'Choose how you will use MetrikXI.',
      'Enter your name.',
      'Enter your email address.',
      'Choose a password.',
      'Enter your date of birth.',
    ]);
    await t.expectNoRequest('/api/auth/register');
  });

  it('checks the password length and the age before sending', async () => {
    const t = await openPage('/register');
    await fillIn(t, '2015-06-01');
    await t.fill('#register-password', 'short');
    await t.submit();
    const notes = Array.from(t.page.querySelectorAll('.note--error'), (n) => n.textContent?.trim());
    expect(notes).toEqual([
      'Use at least 10 characters.',
      'MetrikXI is for people aged 18 and over for now.',
    ]);
    await t.expectNoRequest('/api/auth/register');
  });

  it('sends the sign-up in the body, then goes straight to Log in', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    const request = await t.reply(
      '/api/auth/register',
      { message: 'If this address can be used, check your inbox to confirm it. You can log in now.' },
      202,
    );
    expect(request.body).toEqual(DETAILS);
    expect(request.urlWithParams).toBe('/api/auth/register');
    await t.until('/login?registered=1');
    expect(t.router.url).toBe('/login?registered=1');
    expect(t.q('h2')?.textContent).toBe('Log in');
    expect(t.q('[role="status"]')?.textContent).toContain('Check your inbox to confirm your email');
  });

  it('puts the server’s message next to its field and never repeats the password', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    await t.reply(
      '/api/auth/register',
      {
        detail: [
          {
            loc: ['body', 'password'],
            msg: 'That password is too common. Choose another one.',
            type: 'value_error',
          },
        ],
      },
      422,
    );
    expect(t.q('#register-password-note')?.textContent).toContain('too common');
    expect(t.q('#register-password')?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(t.q('#register-password'));
    expect(t.page.innerHTML).not.toContain(PASSWORD); // not in any message or attribute
    expect(t.router.url).toBe('/register');
  });

  it('clears a server message once the person edits that field', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    await t.reply(
      '/api/auth/register',
      { detail: [{ loc: ['body', 'email'], msg: 'Enter a valid email address.' }] },
      422,
    );
    expect(t.q('#register-email-note')?.textContent).toContain('valid email');
    await t.fill('#register-email', 'ana2@example.com');
    expect(t.q('#register-email')?.getAttribute('aria-invalid')).toBeNull();
  });

  it('says how long to wait after too many sign-ups', async () => {
    const t = await openPage('/register');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/register', { detail: 'x' }, 429, { 'Retry-After': '3600' });
    expect(t.q('[role="alert"]')?.textContent).toBe(
      'Too many attempts. Try again in about 60 minutes.',
    );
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
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/register', { message: 'ok' }, 202);
    expect(set).not.toHaveBeenCalled();
  });
});
