import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';

// Every person, ID and message here is invented.
const SCOUT: Account = {
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const UNCONFIRMED: Account = { ...SCOUT, email_verified: false, scout_verified: false };
const WAITING: Account = { ...SCOUT, scout_verified: false };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const ADDRESS = `/open-talent/${ID}/request`;
const PROFILE = `/api/talents/${ID}`;
const SEND = `${PROFILE}/requests`;

const PLAYER = {
  public_id: ID,
  display_name: 'Ziad Invented',
  position: 'CDM',
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
};

type Opened = Awaited<ReturnType<typeof openPage>>;
const text = (t: Opened, selector: string) =>
  t.q(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const errors = (t: Opened) =>
  Array.from(t.page.querySelectorAll('.error'), (e) => e.textContent!.replace(/\s+/g, ' ').trim());

async function show() {
  const t = await openPage(ADDRESS, SCOUT);
  await t.reply(PROFILE, PLAYER);
  return t;
}

async function pick(t: Opened, value: string) {
  t.q<HTMLInputElement>(`input[value="${value}"]`)!.click();
  await t.refresh();
}

async function filled(note = 'We would like to watch you play.') {
  const t = await show();
  await pick(t, 'trial');
  await t.fill('textarea', note);
  return t;
}

const problem = (code: string, msg: string, ...loc: string[]) => ({ detail: [{ loc, code, msg }] });

describe('Request contact: who may open it', () => {
  it('sends a visitor to Log in, and back afterwards', async () => {
    const t = await openPage(ADDRESS);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}`);
    expect(t.router.url).toBe(`/login?returnUrl=${encodeURIComponent(ADDRESS)}`);
  });

  it.each(['player', 'admin'])('sends a %s home', async (role) => {
    const t = await openPage(ADDRESS, { ...SCOUT, role, scout_verified: false });
    expect(t.router.url).toBe('/');
  });

  it('asks a scout with an unconfirmed email to confirm it, and loads no profile', async () => {
    const t = await openPage(ADDRESS, UNCONFIRMED);
    await t.refresh();

    expect(text(t, 'h1')).toBe('Confirm your email.');
    expect(text(t, '.line')).toBe('Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request.');
    await t.expectNoRequest(PROFILE);
  });

  it('shows an unverified scout the waiting card, and loads no profile', async () => {
    const t = await openPage(ADDRESS, WAITING);
    await t.refresh();

    expect(text(t, 'h1')).toBe('Waiting for verification.');
    await t.expectNoRequest(PROFILE);
  });

  it('shows the not-found page for a profile that cannot be opened', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(PROFILE, { detail: 'Profile not found.' }, 404);
    await t.answerMe(); // is the session still good?

    expect(text(t, 'h1')).toBe('Offside.');
  });
});

describe('Request contact: the form', () => {
  it('names the player, and starts with nothing picked and an empty message', async () => {
    const t = await show();

    expect(text(t, '.player h2')).toBe('Ziad Invented');
    expect(text(t, '.meta')).toBe('DM · left foot · 22 · Sfax');
    expect(t.page.querySelectorAll('input[type="radio"]').length).toBe(4);
    expect(t.page.querySelector('input:checked')).toBeNull();
    expect(t.q<HTMLTextAreaElement>('textarea')!.value).toBe('');
    expect(t.q('textarea')!.getAttribute('maxlength')).toBe('300');
    expect(t.page.textContent).not.toMatch(/U18|guardian|Date|Time|Place/);
    expect(text(t, '#note-dates')).toBe('Write dates in words, like 14 March, not 14/03/2027.');
    expect(text(t, '#note-contacts')).toBe(
      'Do not include email addresses, phone numbers, links or social media names. They are refused.',
    );
  });

  it('asks for a reason and a message without using up a try', async () => {
    const t = await show();
    await t.submit();

    expect(errors(t)).toEqual(['Choose why you are reaching out.', 'Write a message.']);
    expect(document.activeElement).toBe(t.q('input[value="trial"]'));
    await t.expectNoRequest(SEND);
  });

  it('moves to the message when only that is missing', async () => {
    const t = await show();
    await pick(t, 'hello');
    await t.fill('textarea', '   ');
    await t.submit();

    expect(errors(t)).toEqual(['Write a message.']);
    expect(document.activeElement).toBe(t.q('textarea'));
  });

  it('sends the reason and message once, then says it was sent', async () => {
    const t = await filled();
    await t.submit();
    await t.submit(); // a second press while sending does nothing

    const request = await t.reply(SEND, { request_id: ID, status: 'pending' }, 200);
    expect(request.body).toEqual({ reason: 'trial', note: 'We would like to watch you play.' });
    expect(text(t, '.form h2')).toBe('Request sent.');
    expect(text(t, '.sent')).toBe('If it is not answered within 30 days, it expires.');
    expect(t.q('.form a')?.getAttribute('href')).toBe('/scout/requests');
    expect(document.activeElement).toBe(t.q('.form h2'));
    expect(t.page.querySelector('textarea')).toBeNull();
  });

  it.each([
    [
      422,
      problem('contact_details', 'Do not put contact details in your message.', 'body', 'note'),
      'Do not put contact details in your message.',
    ],
    [404, { detail: 'Profile not found.' }, 'This profile is no longer available.'],
    [
      409,
      problem('request_open', 'You already have an open request to this player.', 'request'),
      'You already have an open request to this player. Your requests',
    ],
    [
      409,
      problem('request_not_possible', 'You cannot send a request to this player now.', 'request'),
      'You cannot send a request to this player now.',
    ],
    [503, { detail: 'busy' }, "We're busy. Try again in a moment."],
  ])('after a %i it says "…" and keeps what was written', async (status, body, sentence) => {
    const t = await filled();
    await t.submit();
    await t.reply(SEND, body, status);

    expect(errors(t)).toEqual([sentence]);
    expect(t.q<HTMLTextAreaElement>('textarea')!.value).toBe('We would like to watch you play.');
    expect(t.q<HTMLInputElement>('input[value="trial"]')!.checked).toBe(true);
    expect(t.q<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('says how long to wait after too many tries', async () => {
    const t = await filled();
    await t.submit();
    await t.reply(SEND, { detail: 'Too many attempts.' }, 429, { 'Retry-After': '2400' });

    expect(errors(t)).toEqual(['Too many attempts. Try again in about 40 minutes.']);
    expect(document.activeElement).toBe(t.q('p.error'));
  });

  it.each([
    ['email_not_verified', 'Confirm your email.'],
    ['scout_not_verified', 'Waiting for verification.'],
  ])('shows the card when the API answers 403 %s', async (code, heading) => {
    const t = await filled();
    await t.submit();
    await t.reply(SEND, problem(code, 'x', 'account'), 403);
    await t.reply('/api/auth/me', {
      ...SCOUT,
      scout_verified: false,
      email_verified: code !== 'email_not_verified',
    });

    expect(text(t, 'h1')).toBe(heading);
  });
});
