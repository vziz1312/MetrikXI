import { ANA, openPage } from '../../auth/page-harness';

const TOKEN = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v';
const LINK_FAILED = 'This link has expired or has already been used.';
const CONFIRM = '/api/auth/email-verification/confirm';
const ASK = '/api/auth/email-verification/request';
// The API's own words, the same for every address (backend: VERIFICATION_REQUESTED).
const ASKED = 'Request received. Email is not switched on yet, so no link was sent to your inbox.';

describe('Verify email page', () => {
  afterEach(() => vi.restoreAllMocks());

  it('confirms the address from the link, and clears the token from the address bar', async () => {
    const t = await openPage(`/verify-email#token=${TOKEN}`);
    expect(t.router.url).toBe('/verify-email');
    const request = await t.reply(CONFIRM, { message: 'Email address confirmed.' });
    expect(request.body).toEqual({ token: TOKEN });
    await t.answerMe();
    await t.refresh();
    expect(t.q('[role="status"]')?.textContent?.trim()).toBe('Email address confirmed.');
    expect(t.page.innerHTML).not.toContain(TOKEN);
    expect(t.router.url).not.toContain(TOKEN);
  });

  it('offers Log in after confirming from a browser that is not signed in', async () => {
    const t = await openPage(`/verify-email#token=${TOKEN}`);
    await t.reply(CONFIRM, { message: 'ok' });
    await t.answerMe();
    await t.refresh();
    expect(t.q('a[href="/login"]')?.textContent).toBe('Log in');
  });

  it('refreshes who is signed in, so the account shows as confirmed', async () => {
    const t = await openPage(`/verify-email#token=${TOKEN}`, ANA);
    await t.reply(CONFIRM, { message: 'ok' });
    await t.reply('/api/auth/me', { ...ANA, email_verified: true }); // the second look
    expect(t.q('a[href="/"]')?.textContent).toBe('Continue');
  });

  it('says so when the link is spent, and does not retry', async () => {
    const t = await openPage(`/verify-email#token=${TOKEN}`);
    await t.reply(CONFIRM, { detail: LINK_FAILED }, 400);
    await t.answerMe();
    await t.refresh();
    const alert = t.q('[role="alert"]')!;
    expect(alert.textContent?.trim()).toBe(LINK_FAILED);
    expect(document.activeElement).toBe(alert);
    expect(t.q('a[href="/login"]')?.textContent).toContain('Log in for a new link');
    await t.expectNoRequest(CONFIRM);
  });

  it('does not call the API for a link with no usable token', async () => {
    const t = await openPage('/verify-email#token=oops');
    expect(t.q('[role="alert"]')?.textContent?.trim()).toBe(
      'This link is not complete. Ask for a new one.',
    );
    expect(t.router.url).toBe('/verify-email');
    await t.expectNoRequest(CONFIRM);
  });

  it('with no link at all, asks signed-out visitors to log in', async () => {
    const t = await openPage('/verify-email');
    expect(t.q('h1')?.textContent?.trim()).toBe('One more step.');
    expect(t.q('.lead')?.textContent?.trim()).toBe('Confirm your email address.');
    expect(t.page.textContent).toContain(
      'Email is not switched on yet, so MetrikXI cannot send you a confirmation link.',
    );
    expect(t.page.textContent).not.toContain('inbox');
    expect(t.q('a[href="/login"]')).not.toBeNull();
    expect(t.q('button')).toBeNull();
  });

  it('lets a signed-in person ask for a new email', async () => {
    const t = await openPage('/verify-email', ANA);
    const resend = t.q<HTMLButtonElement>('button')!;
    expect(resend.textContent?.trim()).toBe('Ask for a new link');
    resend.click();
    await t.refresh();
    const request = await t.reply(
      ASK,
      { message: ASKED },
      202,
    );
    expect(request.body).toEqual({});
    expect(t.q('[role="status"]')?.textContent).toBe(ASKED);
    expect(t.q('a[href="/login"]')).not.toBeNull();
  });

  it('shows the wait after too many resends', async () => {
    const t = await openPage('/verify-email', ANA);
    t.q<HTMLButtonElement>('button')!.click();
    await t.refresh();
    await t.reply(ASK, { detail: 'x' }, 429, { 'Retry-After': '3600' });
    expect(t.q('[role="alert"]')?.textContent).toBe(
      'Too many attempts. Try again in about 60 minutes.',
    );
  });

  it('does not offer a resend to someone already confirmed', async () => {
    const t = await openPage('/verify-email', { ...ANA, email_verified: true });
    expect(t.page.textContent).toContain('Your address is already confirmed.');
    expect(t.q('button')).toBeNull();
  });

  it('keeps nothing in storage', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const t = await openPage(`/verify-email#token=${TOKEN}`);
    await t.reply(CONFIRM, { message: 'ok' });
    await t.answerMe();
    expect(set).not.toHaveBeenCalled();
  });
});
