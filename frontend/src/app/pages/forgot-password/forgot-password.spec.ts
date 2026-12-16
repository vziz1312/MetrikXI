import { openPage } from '../../auth/page-harness';

// The API's own words. They are the same for every address (backend: RESET_REQUESTED).
const ANSWER = 'Request received. Email is not switched on yet, so no link was sent to your inbox.';

describe('Forgot password page', () => {
  it('asks for an email and sends nothing without one', async () => {
    const t = await openPage('/forgot-password');
    await t.submit();
    expect(t.q('.notice--error')?.textContent).toContain('Enter your email address.');
    await t.fill('#forgot-email', 'nope');
    await t.submit();
    expect(t.q('.notice--error')?.textContent).toContain('valid email');
    await t.expectNoRequest('/api/auth/password-reset/request');
  });

  it('says in the approved words that email is off, with empty boxes and a way back', async () => {
    const t = await openPage('/forgot-password');
    expect(t.q('h1')?.textContent?.trim()).toBe('Lost the ball?');
    expect(t.q('.lead')?.textContent?.trim()).toBe('Reset your password.');
    expect(t.q('form .text')?.textContent?.trim()).toBe(
      'Enter your email address. MetrikXI does not send real email yet, so no link will reach your inbox.',
    );
    const box = t.q<HTMLInputElement>('#forgot-email')!;
    expect(box.value).toBe('');
    expect(box.getAttribute('placeholder')).toBeNull();
    expect(t.q('button[type="submit"]')?.textContent?.trim()).toBe('Ask for a reset link');
    expect(t.q('a[href="/login"]')?.textContent?.trim()).toBe('Back to Log in');
  });

  it('shows the API’s answer, and the same words whatever the address', async () => {
    const t = await openPage('/forgot-password');
    await t.fill('#forgot-email', ' nobody@example.com ');
    await t.submit();
    const request = await t.reply('/api/auth/password-reset/request', { message: ANSWER }, 202);
    expect(request.body).toEqual({ email: 'nobody@example.com' });
    const status = t.q('[role="status"]')!;
    expect(status.textContent).toBe(ANSWER);
    expect(t.page.textContent).not.toContain('nobody@example.com'); // the address is not echoed
    expect(t.q('form')).toBeNull();
    expect(document.activeElement).toBe(status);
    expect(t.page.textContent).toContain('A link, once there is one, works once and lasts 30 minutes.');
    expect(t.q('a[href="/login"]')).not.toBeNull();
  });

  it('tells the person to wait after too many requests', async () => {
    const t = await openPage('/forgot-password');
    await t.fill('#forgot-email', 'ana@example.com');
    await t.submit();
    await t.reply('/api/auth/password-reset/request', { detail: 'x' }, 429, {
      'Retry-After': '3600',
    });
    expect(t.q('[role="alert"]')?.textContent).toBe(
      'Too many attempts. Try again in about 60 minutes.',
    );
    expect(t.q('form')).not.toBeNull(); // they can try again later
  });

  it('keeps nothing in storage', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const t = await openPage('/forgot-password');
    await t.fill('#forgot-email', 'ana@example.com');
    await t.submit();
    await t.reply('/api/auth/password-reset/request', { message: ANSWER }, 202);
    expect(set).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
