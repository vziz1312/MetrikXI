import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';

// Every person and password here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ADMIN: Account = { display_name: 'Alex Admin', role: 'admin', email_verified: true, scout_verified: false };

const URL = '/api/auth/me/delete';
const SECRET = 'kV9#xQ2$pL-fish';

type Page = Awaited<ReturnType<typeof openPage>>;

const text = (page: Page) => page.page.textContent!.replace(/\s+/g, ' ').trim();
const box = (page: Page) => page.q<HTMLInputElement>('#delete-password');
const alerts = (page: Page) =>
  Array.from(page.page.querySelectorAll('[role="alert"]'), (e) => e.textContent!.trim());
const button = (page: Page, label: string) =>
  Array.from(page.page.querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!;
const press = async (page: Page, label: string) => {
  button(page, label).click();
  await page.refresh();
};

/** The page with the password step open and something typed. */
async function ready(me = PLAYER) {
  const page = await openPage('/account', me);
  document.body.append(page.harness.fixture.nativeElement); // so that focus can be checked
  await press(page, 'Delete account');
  await page.fill('#delete-password', SECRET);
  return page;
}

const refuse = (page: Page, status: number, headers: Record<string, string> = {}, body = {}) =>
  page.reply(URL, body, status, headers);

describe('/account', () => {
  afterEach(() => document.body.replaceChildren());

  it.each([PLAYER, SCOUT])('shows a $role the danger zone and nothing else', async (me) => {
    const page = await openPage('/account', me);

    expect(page.router.url).toBe('/account');
    expect(page.q('h1')!.textContent).toBe('Danger zone');
    expect(text(page)).toContain(
      'Delete removes your account and profile for good, at once. This cannot be undone. ' +
        'Backup copies made earlier may still hold your data.',
    );
    expect(Array.from(page.page.querySelectorAll('button'), (b) => b.textContent!.trim())).toEqual([
      'Delete account',
    ]);
    expect(box(page)).toBeNull();
  });

  it('sends a signed-out visitor to Log in, to come back after', async () => {
    const page = await openPage('/account');

    expect(page.router.url).toBe('/login?returnUrl=%2Faccount');
  });

  it('sends an admin Home', async () => {
    const page = await openPage('/account', ADMIN);

    expect(page.router.url).toBe('/');
  });

  it('asks for the password, and Cancel puts it away', async () => {
    const page = await ready();
    expect(text(page)).toContain('Type your password to confirm');
    expect(box(page)!.type).toBe('password');
    expect(box(page)!.autocomplete).toBe('current-password');

    await press(page, 'Cancel');

    expect(box(page)).toBeNull();
    expect(document.activeElement).toBe(button(page, 'Delete account'));
    await press(page, 'Delete account');
    expect(box(page)!.value).toBe('');
    expect(document.activeElement).toBe(box(page));
    await page.expectNoRequest(URL);
  });

  it('sends nothing for an empty box', async () => {
    const page = await ready();
    await page.fill('#delete-password', '');

    const event = await page.submit();

    expect(event.defaultPrevented).toBe(true);
    expect(alerts(page)).toEqual(['Type your password.']);
    await page.expectNoRequest(URL);
  });

  it.each([PLAYER, SCOUT])('deletes a $role account, signs them out and says so', async (me) => {
    const page = await ready(me);
    await page.submit();

    const request = await page.reply(URL, null, 204);

    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ password: SECRET });
    expect(request.url).not.toContain(SECRET);
    expect(page.q('h1')!.textContent).toBe('Your account was deleted.');
    expect(document.activeElement).toBe(page.q('h1'));
    expect(box(page)).toBeNull();
    expect(page.page.querySelector('button')).toBeNull();
    expect(page.q('a')!.getAttribute('href')).toBe('/');
    expect(page.router.url).toBe('/account');
  });

  it('shows a wrong password under the box, and keeps them signed in', async () => {
    const page = await ready();
    await page.submit();

    await refuse(page, 422, {}, { detail: [{ loc: ['body', 'password'], msg: 'Wrong password.' }] });

    expect(alerts(page)).toEqual(['Wrong password.']);
    expect(box(page)!.value).toBe('');
    expect(box(page)!.getAttribute('aria-invalid')).toBe('true');
    expect(box(page)!.getAttribute('aria-describedby')).toBe('delete-wrong');
    expect(document.activeElement).toBe(box(page));
    expect(page.q('h1')!.textContent).toBe('Danger zone');
    await page.fill('#delete-password', 'x');
    expect(alerts(page)).toEqual([]);
  });

  it.each([
    [429, { 'Retry-After': '900' }, 'Too many wrong passwords. Try again in about 15 minutes.'],
    [429, { 'Retry-After': '30' }, 'Too many wrong passwords. Try again in about a minute.'],
    [429, {}, 'Too many wrong passwords. Try again later.'],
    [409, {}, 'Something changed while we were deleting, so nothing was deleted. Reload the page and try again.'],
    [403, {}, 'This account cannot be deleted here.'],
    [503, {}, "We're busy. Try again in a moment."],
    [500, {}, 'Something went wrong. Try again.'],
  ] as [number, Record<string, string>, string][])(
    'says what a %i means',
    async (status, headers, message) => {
      const page = await ready();
      await page.submit();

      await refuse(page, status, headers);

      expect(alerts(page)).toEqual([message]);
      expect(box(page)!.value).toBe('');
      expect(button(page, 'Delete my account').disabled).toBe(false);
      expect(page.q('h1')!.textContent).toBe('Danger zone');
    },
  );

  it('sends an ended session to Log in, to come back after', async () => {
    const page = await ready();
    await page.submit();

    await refuse(page, 401);
    await page.until('/login?returnUrl=%2Faccount&expired=1');

    expect(page.router.url).toBe('/login?returnUrl=%2Faccount&expired=1');
  });

  it('cannot be sent twice, or cancelled, while it is working', async () => {
    const page = await ready();

    await page.submit();
    await page.submit();

    expect(button(page, 'Working…').disabled).toBe(true);
    expect(button(page, 'Cancel').disabled).toBe(true);
    await page.reply(URL, null, 204); // expectOne: there was one request
  });
});
