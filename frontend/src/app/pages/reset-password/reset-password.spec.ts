import { openPage } from '../../auth/page-harness';

// Invented. A real token has 43 characters like these.
const TOKEN = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v';
const PASSWORD = 'a-made-up-new-passphrase';
const LINK_FAILED = 'This link has expired or has already been used.';

describe('Reset password page', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the token from the address, then removes it from the address bar', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    expect(t.router.url).toBe('/reset-password');
    expect(t.router.url).not.toContain(TOKEN);
    expect(t.q('form')).not.toBeNull();
  });

  it('has empty boxes, the hint under the box and a way back to Log in', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    expect(t.q('h1')?.textContent?.trim()).toBe('A fresh start.');
    expect(t.q('.lead')?.textContent?.trim()).toBe('Choose a new password.');
    const box = t.q<HTMLInputElement>('#reset-password')!;
    expect(box.value).toBe('');
    expect(box.getAttribute('placeholder')).toBeNull();
    expect(t.q('#reset-password-note')?.textContent?.trim()).toBe(
      'At least 10 characters. Avoid common passwords.',
    );
    expect(t.q('a[href="/login"]')?.textContent?.trim()).toBe('Back to Log in');
  });

  it('never shows the token on the page', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    expect(t.page.innerHTML).not.toContain(TOKEN);
  });

  it('sends the token and the new password in the body, then goes to Log in', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    await t.fill('#reset-password', PASSWORD);
    await t.submit();
    const request = await t.reply('/api/auth/password-reset/confirm', {
      message: 'Password changed.',
    });
    expect(request.body).toEqual({ token: TOKEN, password: PASSWORD });
    expect(request.urlWithParams).toBe('/api/auth/password-reset/confirm');
    await t.answerMe(); // Log in asks who is signed in before it opens
    await t.until('/login?reset=1');
    expect(t.router.url).toBe('/login?reset=1');
    expect(t.q('[role="status"]')?.textContent).toBe(
      'Password changed. Log in with your new password.',
    );
  });

  it('keeps the link usable after a weak password, and never repeats the password', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    await t.fill('#reset-password', 'password123');
    await t.submit();
    await t.reply(
      '/api/auth/password-reset/confirm',
      {
        detail: [
          { loc: ['body', 'password'], msg: 'That password is too common. Choose another one.' },
        ],
      },
      422,
    );
    expect(t.q('#reset-password-note')?.textContent).toContain('too common');
    expect(t.page.innerHTML).not.toContain('password123');
    expect(t.q('form')).not.toBeNull();

    await t.fill('#reset-password', PASSWORD);
    await t.submit();
    const request = await t.reply('/api/auth/password-reset/confirm', { message: 'ok' });
    expect(request.body).toEqual({ token: TOKEN, password: PASSWORD }); // the same link, still held
  });

  it('checks the length before sending', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    await t.fill('#reset-password', 'short');
    await t.submit();
    expect(t.q('.notice--error')?.textContent).toContain('Use at least 10 characters.');
    await t.expectNoRequest('/api/auth/password-reset/confirm');
  });

  it('offers a new link when this one is spent', async () => {
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    await t.fill('#reset-password', PASSWORD);
    await t.submit();
    await t.reply('/api/auth/password-reset/confirm', { detail: LINK_FAILED }, 400);
    expect(t.q('[role="alert"]')?.textContent?.trim()).toBe(LINK_FAILED);
    expect(t.q('form')).toBeNull();
    expect(t.q('a[href="/forgot-password"]')).not.toBeNull();
    expect(t.page.innerHTML).not.toContain(PASSWORD);
  });

  it.each([
    ['no token', '/reset-password'],
    ['an empty token', '/reset-password#token='],
    ['a token that is too short', '/reset-password#token=abc'],
    [
      'a token with odd characters',
      '/reset-password#token=<script>alert(1)</script>aaaaaaaaaaaaaaaa',
    ],
    ['another fragment', '/reset-password#something'],
  ])('asks for a new link when there is %s, and sends nothing', async (_name, url) => {
    const t = await openPage(url);
    expect(t.q('[role="alert"]')?.textContent?.trim()).toBe(
      'This link is not complete. Ask for a new one.',
    );
    expect(t.q('form')).toBeNull();
    expect(t.q('a[href="/forgot-password"]')).not.toBeNull();
    expect(t.router.url).toBe('/reset-password');
    await t.expectNoRequest('/api/auth/password-reset/confirm');
  });

  it('keeps nothing in storage', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const t = await openPage(`/reset-password#token=${TOKEN}`);
    await t.fill('#reset-password', PASSWORD);
    await t.submit();
    await t.reply('/api/auth/password-reset/confirm', { message: 'ok' });
    expect(set).not.toHaveBeenCalled();
  });
});
