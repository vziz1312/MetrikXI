import { openPage } from '../../auth/page-harness';

const ANSWER = 'If that address has an account, we have emailed it a link to reset the password.';

describe('Forgot password page', () => {
  it('asks for an email and sends nothing without one', async () => {
    const t = await openPage('/forgot-password');
    await t.submit();
    expect(t.q('.note--error')?.textContent).toContain('Enter your email address.');
    await t.fill('#forgot-email', 'nope');
    await t.submit();
    expect(t.q('.note--error')?.textContent).toContain('valid email');
    await t.expectNoRequest('/api/auth/password-reset/request');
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
