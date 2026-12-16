import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { SentDetail, SentItem } from '../request-types';

// Every person, address and number here is invented.
const SCOUT: Account = {
  display_name: 'Sam Invented',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const ADDRESS = '/scout/requests';
const LIST = '/api/scout/requests';
const ID = '11111111-1111-1111-1111-111111111111';
const ONE = `${LIST}/${ID}`;

const sent = (over: Partial<SentItem> = {}): SentItem => ({
  request_id: ID,
  talent_name: 'Amine Invented',
  reason: 'trial',
  note: 'Come and train with us.',
  status: 'accepted',
  created_at: '2027-03-14T12:00:00Z',
  has_contact: true,
  ...over,
});

const CONTACTS = [
  { kind: 'email', value: 'amine@example.com' },
  { kind: 'phone', value: '+216 00 000 000' },
  { kind: 'link', value: 'https://example.com/clips' },
  { kind: 'text', value: '<b>Ask at the gate</b>' },
] as const;

const detail = (contact: SentDetail['contact']): SentDetail => ({ ...sent(), contact });

type Opened = Awaited<ReturnType<typeof openPage>>;
const clean = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();
const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => clean(e));

async function show(...items: SentItem[]) {
  const t = await openPage(ADDRESS, SCOUT);
  await t.reply(LIST, { items });
  return t;
}

async function press(t: Opened, selector = '.toggle') {
  t.q<HTMLButtonElement>(selector)!.click();
  await t.refresh();
}

async function shown() {
  const t = await show(sent());
  await press(t);
  await t.reply(ONE, detail([...CONTACTS]));
  return t;
}

describe('Your requests: who may open it', () => {
  it('sends a visitor to Log in, and back afterwards', async () => {
    const back = `/login?returnUrl=${encodeURIComponent(ADDRESS)}`;
    const t = await openPage(ADDRESS);
    await t.until(back);
    expect(t.router.url).toBe(back);
  });

  it.each(['player', 'admin'])('sends a %s home, and reads nothing', async (role) => {
    const t = await openPage(ADDRESS, { ...SCOUT, role });
    expect(t.router.url).toBe('/');
    await t.expectNoRequest(LIST);
  });

  it('asks an unconfirmed scout to confirm the email', async () => {
    const t = await openPage(ADDRESS, { ...SCOUT, email_verified: false });

    expect(clean(t.q('mx-confirm-email'))).toContain(
      'Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request.',
    );
    await t.expectNoRequest(LIST);
  });

  it('tells an unverified scout to wait', async () => {
    const t = await openPage(ADDRESS, { ...SCOUT, scout_verified: false });

    expect(t.q('mx-scout-verify')).not.toBeNull();
    await t.expectNoRequest(LIST);
  });

  it.each([
    ['email_not_verified', 'mx-confirm-email'],
    ['scout_not_verified', 'mx-scout-verify'],
  ])('shows the card when the API answers 403 %s', async (code, card) => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(LIST, { detail: [{ loc: ['account'], code, msg: 'x' }] }, 403);
    await t.answerMe();
    await t.refresh();

    expect(t.q(card)).not.toBeNull();
    expect(t.q('mx-sent-view')).toBeNull();
  });
});

describe('Your requests: the list', () => {
  it('has the headline and one plain row for each request', async () => {
    const t = await show(
      sent({ has_contact: false }),
      sent({ request_id: 'b', talent_name: null, status: 'pending', reason: 'more_clips' }),
      sent({ request_id: 'c', status: 'declined', reason: 'watch_match' }),
      sent({ request_id: 'd', status: 'expired', reason: 'hello' }),
    );

    expect(clean(t.q('h1'))).toBe('Your requests.');
    expect(all(t, '.name')).toEqual([
      'Amine Invented',
      'Profile not available',
      'Amine Invented',
      'Amine Invented',
    ]);
    expect(all(t, '.line')).toEqual([
      'Trial invite · sent 14 March',
      'More clips · sent 14 March',
      'Watch a match · sent 14 March',
      'Say hello · sent 14 March',
    ]);
    expect(all(t, '.status')).toEqual(['Accepted', 'Waiting', 'Declined', 'Expired']);
    expect(t.page.querySelector('mx-sent-view a')).toBeNull(); // no link to a profile
    // Only an accepted request has a contact line.
    expect(t.page.querySelectorAll('mx-shown-contact').length).toBe(1);
    expect(clean(t.q('mx-shown-contact'))).toBe('Contact not available now');
    expect(t.q('.toggle')).toBeNull();
  });

  it('says so when nothing was sent', async () => {
    const t = await show();

    expect(clean(t.q('.empty'))).toBe('You have not sent a request yet.');
    expect(t.page.querySelector('li')).toBeNull();
  });

  it('offers another try when the list cannot be read', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(LIST, { detail: 'busy' }, 503);
    expect(clean(t.q('h1'))).toBe('Injury break.');

    await press(t, '.retry');
    await t.reply(LIST, { items: [] });
    expect(clean(t.q('h1'))).toBe('Your requests.');
  });

  it('goes to Log in when the session has ended', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(LIST, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});

describe('Your requests: a shared contact', () => {
  it('is not asked for until "Show contact", and only once', async () => {
    const t = await show(sent());
    expect(clean(t.q('.toggle'))).toBe('Show contact');
    await t.expectNoRequest(ONE);

    await press(t);
    await press(t);
    await t.reply(ONE, detail([...CONTACTS]));

    expect(clean(t.q('.toggle'))).toBe('Hide contact');
    expect(all(t, '.kind')).toEqual(['Email', 'Phone', 'Link', 'Other']);
    expect(all(t, '.value')).toEqual(CONTACTS.map((c) => c.value));
  });

  it('makes only an https link clickable, in a new tab', async () => {
    const t = await shown();

    const links = t.page.querySelectorAll('mx-shown-contact a');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/clips');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(t.page.querySelector('mx-shown-contact b')).toBeNull(); // words, not HTML
  });

  it.each(['http://example.com', 'javascript:alert(1)', 'example.com'])(
    'does not make a link of %s',
    async (value) => {
      const t = await show(sent());
      await press(t);
      await t.reply(ONE, detail([{ kind: 'link', value }]));

      expect(t.q('mx-shown-contact a')).toBeNull();
      expect(clean(t.q('.value'))).toBe(value);
    },
  );

  it('is gone after "Hide contact", and asked for again next time', async () => {
    const t = await shown();

    await press(t);
    expect(t.page.innerHTML).not.toContain('example.com');
    expect(t.page.querySelector('.value')).toBeNull();

    await press(t);
    t.http.expectOne(ONE);
  });

  it('is not kept after leaving the page', async () => {
    const t = await shown();

    await t.router.navigateByUrl('/rules');
    await t.refresh();
    expect(t.page.innerHTML).not.toContain('amine@example.com');
    await t.router.navigateByUrl(ADDRESS);
    await t.reply(LIST, { items: [sent()] });

    expect(clean(t.q('.toggle'))).toBe('Show contact');
    expect(t.page.innerHTML).not.toContain('amine@example.com');
    await t.expectNoRequest(ONE);
  });

  it('is dropped when the browser puts the page away', async () => {
    const t = await shown();

    window.dispatchEvent(new Event('pagehide'));
    await t.refresh();

    expect(t.page.innerHTML).not.toContain('amine@example.com');
    expect(clean(t.q('.toggle'))).toBe('Show contact');
  });

  it('says "not available" when the API gives none', async () => {
    const t = await show(sent());
    await press(t);
    await t.reply(ONE, detail(null));

    expect(clean(t.q('mx-shown-contact'))).toBe('Contact not available now');
  });

  it('says on the row how long to wait after a 429', async () => {
    const t = await show(sent());
    await press(t);
    await t.reply(ONE, { detail: 'x' }, 429, { 'Retry-After': '600' });

    expect(clean(t.q('mx-shown-contact .error'))).toBe(
      'Too many attempts. Try again in about 10 minutes.',
    );
    expect(clean(t.q('.toggle'))).toBe('Show contact');
  });

  it('after a 404 reads the list again and says why', async () => {
    const t = await show(sent());
    await press(t);
    await t.reply(ONE, { detail: 'Request not found.' }, 404);
    await t.reply(LIST, { items: [] });

    expect(clean(t.q('.error'))).toBe('This request is no longer available.');
    expect(document.activeElement).toBe(t.q('.error'));
  });

  it('shows the waiting card when the scout is no longer verified', async () => {
    const t = await show(sent());
    await press(t);
    await t.reply(
      ONE,
      { detail: [{ loc: ['account'], code: 'scout_not_verified', msg: 'x' }] },
      403,
    );
    await t.answerMe();
    await t.refresh();

    expect(t.q('mx-scout-verify')).not.toBeNull();
  });
});
