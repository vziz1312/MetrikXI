import { ANA, openPage } from '../../auth/page-harness';

// Every person and password here is invented.
const PASSWORD = 'a-made-up-passphrase';

async function fillIn(t: Awaited<ReturnType<typeof openPage>>, email = 'ana@example.com') {
  await t.fill('#login-email', email);
  await t.fill('#login-password', PASSWORD);
}

describe('Login page', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has labelled fields, a password that is hidden, and links to the other pages', async () => {
    const t = await openPage('/login');
    expect(t.q('h1')?.textContent).toBe('Log in');
    expect(t.q<HTMLLabelElement>('label[for="login-email"]')?.textContent).toBe('Email');
    expect(t.q<HTMLInputElement>('#login-password')?.type).toBe('password');
    expect(t.q('#login-email')?.getAttribute('autocomplete')).toBe('email');
    expect(t.q('#login-password')?.getAttribute('autocomplete')).toBe('current-password');
    const links = Array.from(t.page.querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(links).toEqual(expect.arrayContaining(['/register', '/forgot-password']));
  });

  it('says what core/LogIn says, with the approved line and no "Keep me logged in"', async () => {
    const t = await openPage('/login');
    const words = t.page.textContent!.replace(/\s+/g, ' ');
    expect(t.q('.hero__brand')?.textContent).toBe('MetrikXI');
    expect(words).toContain('Back onthe pitch.'); // a line break, not a space
    expect(words).toContain('Log in to pick up where you left off.');
    expect(words).toContain('New here? Pick your side');
    expect(words).not.toContain('Keep me logged in');
    expect(t.q('input[type="checkbox"]')).toBeNull();
  });

  it('starts with empty boxes: the drawn ones are only for the design check', async () => {
    const t = await openPage('/login');
    for (const box of ['#login-email', '#login-password']) {
      expect(t.q<HTMLInputElement>(box)?.value).toBe('');
      expect(t.q(box)?.getAttribute('placeholder')).toBeNull();
    }
  });

  it('shows and hides the password on request', async () => {
    const t = await openPage('/login');
    const peek = t.q<HTMLButtonElement>('.peek')!;
    peek.click();
    await t.refresh();
    expect(t.q<HTMLInputElement>('#login-password')?.type).toBe('text');
    expect(peek.getAttribute('aria-pressed')).toBe('true');
    peek.click();
    await t.refresh();
    expect(t.q<HTMLInputElement>('#login-password')?.type).toBe('password');
  });

  it('asks for both fields and sends nothing when they are empty', async () => {
    const t = await openPage('/login');
    const event = await t.submit();
    expect(event.defaultPrevented).toBe(true); // never left to the browser: it would put the password in the address
    const notes = Array.from(t.page.querySelectorAll('.notice--error'), (n) =>
      n.textContent?.trim(),
    );
    expect(notes).toEqual(['Enter your email address.', 'Enter your password.']);
    expect(document.activeElement).toBe(t.q('#login-email')); // the first field to fix
    expect(t.q('#login-email')?.getAttribute('aria-invalid')).toBe('true');
    await t.expectNoRequest('/api/auth/login');
  });

  it('refuses an email that is not one, without sending it', async () => {
    const t = await openPage('/login');
    await fillIn(t, 'not-an-email');
    await t.submit();
    expect(t.q('.notice--error')?.textContent).toContain('Enter a valid email address.');
    await t.expectNoRequest('/api/auth/login');
  });

  it('sends the details in the body, then opens the page the person came from', async () => {
    const t = await openPage('/login?returnUrl=%2Frules');
    await fillIn(t, '  ana@example.com ');
    await t.submit();
    const request = await t.reply('/api/auth/login', { ...ANA });
    expect(request.body).toEqual({ email: 'ana@example.com', password: PASSWORD });
    expect(request.urlWithParams).toBe('/api/auth/login');
    await t.until('/rules');
    expect(t.router.url).toBe('/rules');
  });

  it('goes Home when there is nowhere to return to', async () => {
    const t = await openPage('/login');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { ...ANA });
    expect(t.router.url).toBe('/');
  });

  it.each(['https://evil.example/', '//evil.example', '/\\evil.example'])(
    'ignores a returnUrl that leaves the site: %s',
    async (target) => {
      const t = await openPage(`/login?returnUrl=${encodeURIComponent(target)}`);
      await fillIn(t);
      await t.submit();
      await t.reply('/api/auth/login', { ...ANA });
      expect(t.router.url).toBe('/');
    },
  );

  it('says so after a wrong password, empties the password and never repeats it', async () => {
    const t = await openPage('/login');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { detail: 'Wrong email or password.' }, 401);

    expect(t.q('[role="alert"]')?.textContent).toBe('Wrong email or password.');
    expect(t.page.querySelector('.field .notice--error')).toBeNull(); // no 'Enter your password.' on top
    expect(t.q<HTMLInputElement>('#login-password')?.value).toBe('');
    expect(t.page.innerHTML).not.toContain(PASSWORD);
    expect(t.router.url).toBe('/login');
    expect(document.activeElement).toBe(t.q('#login-password')); // ready to try again
  });

  it('tells the person how long to wait after too many attempts', async () => {
    const t = await openPage('/login');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { detail: 'Too many attempts.' }, 429, {
      'Retry-After': '900',
    });
    expect(t.q('[role="alert"]')?.textContent).toBe(
      'Too many attempts. Try again in about 15 minutes.',
    );
  });

  // The API answers an unknown email and a wrong password alike (backend tests).
  // The page must add nothing of its own that tells them apart.
  it.each([
    [401, { detail: 'Wrong email or password.' }, {}, 'Wrong email or password.'],
    [
      429,
      { detail: 'Too many attempts. Try again later.' },
      { 'Retry-After': '60' },
      'Too many attempts. Try again in about a minute.',
    ],
  ] as const)(
    'answers %i the same way whatever the email was',
    async (status, body, headers, said) => {
      const t = await openPage('/login');
      const seen: string[] = [];
      for (const email of ['ana@example.com', 'nobody@example.com']) {
        await fillIn(t, email);
        await t.submit();
        await t.reply('/api/auth/login', body, status, { ...headers });
        expect(t.q('[role="alert"]')?.textContent).toBe(said);
        expect(t.page.textContent).not.toContain(email);
        seen.push(t.page.textContent!);
      }
      expect(seen[1]).toBe(seen[0]);
      expect(document.activeElement).toBe(t.q('#login-password'));
    },
  );

  it('keeps the return address through a failed try', async () => {
    const t = await openPage('/login?returnUrl=%2Frules');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { detail: 'Wrong email or password.' }, 401);
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { ...ANA });
    await t.until('/rules');
    expect(t.router.url).toBe('/rules');
  });

  it('returns to the page whose session ended', async () => {
    const t = await openPage('/login?returnUrl=%2Frules&expired=1');
    expect(t.q('mx-matchday-card')).not.toBeNull();
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { ...ANA });
    await t.until('/rules');
    expect(t.router.url).toBe('/rules');
  });

  it('lets in someone who has not confirmed their email', async () => {
    const t = await openPage('/login?registered=1');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { ...ANA, email_verified: false });
    await t.until('/');
    expect(t.router.url).toBe('/');
  });

  it.each([
    [false, false, 'Confirm your email.'],
    [true, false, 'Waiting for verification.'],
  ])(
    'shows a scout the right wait card after logging in (confirmed %s, verified %s)',
    async (email_verified, scout_verified, heading) => {
      const t = await openPage('/login?returnUrl=%2Fopen-talent');
      await fillIn(t);
      await t.submit();
      const scout = { display_name: 'Sam Scout', role: 'scout', email_verified, scout_verified };
      await t.reply('/api/auth/login', scout);
      await t.until('/open-talent');
      // The API refuses such a scout the list, and the app asks who they are again.
      t.http
        .expectOne((request) => request.url === '/api/talents')
        .flush(null, { status: 403, statusText: 'Forbidden' });
      await t.refresh();
      await t.reply('/api/auth/me', scout);
      expect(t.q('h1')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(heading);
    },
  );

  it('cannot be sent twice at once', async () => {
    const t = await openPage('/login');
    await fillIn(t);
    await t.submit();
    await t.submit();
    t.http.expectOne('/api/auth/login'); // only one request, and no error from a second
    expect(t.q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });

  it.each([
    [
      'registered=1',
      'Your request was received. You can log in now. Email is not switched on yet, so no confirmation link was sent.',
    ],
    ['reset=1', 'Password changed. Log in with your new password.'],
  ])('explains why the person is here: %s', async (query, text) => {
    const t = await openPage(`/login?${query}`);
    expect(t.q('[role="status"]')?.textContent).toBe(text);
  });

  it('shows Final whistle when the session ended', async () => {
    const t = await openPage('/login?expired=1');
    const card = t.q('[role="status"] mx-matchday-card')!;
    expect(card.querySelector('.label')?.textContent).toBe('Session ended');
    expect(card.querySelector('.title')?.textContent).toBe('Final whistle.');
    expect(card.querySelector('.line')?.textContent).toBe(
      'You were logged out to keep your account safe. Log in to play on.',
    );
    expect(t.q('form')?.contains(card)).toBe(true);
  });

  it('shows no match-day card otherwise', async () => {
    const t = await openPage('/login');
    expect(t.q('mx-matchday-card')).toBeNull();
  });

  it('sends someone already signed in Home', async () => {
    const t = await openPage('/login', ANA);
    expect(t.router.url).toBe('/');
  });

  it('keeps nothing in localStorage or sessionStorage', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const t = await openPage('/login');
    await fillIn(t);
    await t.submit();
    await t.reply('/api/auth/login', { ...ANA });
    expect(set).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});
