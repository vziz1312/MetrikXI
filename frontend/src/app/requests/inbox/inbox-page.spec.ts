import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { InboxItem } from '../request-types';

// Every person, ID and message here is invented.
const PLAYER: Account = {
  display_name: 'Ana Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
};
const ADDRESS = '/open-talent/requests';
const LIST = '/api/talents/me/requests';
const FIRST = '11111111-1111-1111-1111-111111111111';
const SECOND = '22222222-2222-2222-2222-222222222222';
const OLD = '33333333-3333-3333-3333-333333333333';

const request = (id: string, over: Partial<InboxItem> = {}): InboxItem => ({
  request_id: id,
  scout_name: 'Sam Invented Club',
  reason: 'trial',
  note: 'Come and train with us.',
  status: 'pending',
  created_at: '2026-12-01T10:00:00Z',
  decided_at: null,
  has_contact: false,
  ...over,
});

const inbox = (...items: InboxItem[]) => ({
  items,
  counts: {
    pending: items.filter((i) => i.status === 'pending').length,
    accepted: items.filter((i) => i.status === 'accepted').length,
    declined: items.filter((i) => i.status === 'declined').length,
  },
});

const THREE = () =>
  inbox(
    request(FIRST),
    request(SECOND, { scout_name: 'Invented Academy', reason: 'more_clips' }),
    request(OLD, { status: 'declined', note: 'Old one.' }),
  );

type Opened = Awaited<ReturnType<typeof openPage>>;
const clean = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();
const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => clean(e));
const names = (t: Opened) => all(t, 'mx-request-card h2');
const chips = (t: Opened) => all(t, '.filter');

async function show(list: object = THREE()) {
  const t = await openPage(ADDRESS, PLAYER);
  await t.reply(LIST, list);
  return t;
}

async function press(t: Opened, selector: string) {
  t.q<HTMLButtonElement>(selector)!.click();
  await t.refresh();
}

const refused = (code: string, msg: string) => ({
  detail: [{ loc: ['request'], type: 'conflict', code, msg }],
});

describe('Requests: who may open them', () => {
  it('sends a visitor to Log in, and back afterwards', async () => {
    const back = `/login?returnUrl=${encodeURIComponent(ADDRESS)}`;
    const t = await openPage(ADDRESS);
    await t.until(back);
    expect(t.router.url).toBe(back);
  });

  it.each(['scout', 'admin'])('sends a %s home, and reads nothing', async (role) => {
    const t = await openPage(ADDRESS, { ...PLAYER, role });
    expect(t.router.url).toBe('/');
    await t.expectNoRequest(LIST);
  });
});

describe('Requests: the list', () => {
  it('shows the new ones first, with real counts', async () => {
    const t = await show();

    expect(clean(t.q('h1'))).toBe('Scouts want you.');
    expect(clean(t.q('.lead'))).toBe(
      'Accept, then choose what to share. Decline and the scout sees “Declined”. A scout sees a contact only if you share it.',
    );
    expect(chips(t)).toEqual(['New · 2', 'Accepted · 0', 'Declined · 1']);
    expect(t.q('[data-filter="pending"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(names(t)).toEqual(['Sam Invented Club', 'Invented Academy']);
    expect(all(t, '.sub')[0]).toBe('Name as given by the scout · Verified scout');
    expect(all(t, 'mx-request-card .chip')).toEqual(['Trial invite', 'More clips']);
    expect(t.q('.note')!.textContent).toBe('“Come and train with us.”');
    expect(clean(t.q('.safety'))).toContain('MetrikXI never asks you for money.');
  });

  it('offers Report on every card, and nothing that is not built', async () => {
    const t = await show();

    expect(all(t, 'mx-request-card .link')).toEqual(['Report', 'Report']);
    expect(t.q('.link')!.getAttribute('aria-describedby')).toBe(`from-${FIRST}`);
    await press(t, '[data-filter="declined"]');
    expect(all(t, 'mx-request-card .link')).toEqual(['Report']);
    for (const words of ['Share a contact', 'chat']) {
      expect(all(t, 'mx-request-card button, mx-request-card a')).not.toContain(words);
    }
  });

  it('filters in the browser, and says when a filter is empty', async () => {
    const t = await show();

    await press(t, '[data-filter="declined"]');
    expect(names(t)).toEqual(['Sam Invented Club']);
    expect(clean(t.q('.status'))).toBe('Declined');

    await press(t, '[data-filter="accepted"]');
    expect(names(t)).toEqual([]);
    expect(clean(t.q('.empty'))).toBe('No accepted requests.');
    await t.expectNoRequest(LIST);
  });

  it('says there is nothing, without claiming that scouts want anyone', async () => {
    const t = await show(inbox());

    expect(clean(t.q('h1'))).toBe('Scout requests.');
    expect(chips(t)).toEqual(['New · 0', 'Accepted · 0', 'Declined · 0']);
    expect(clean(t.q('.empty'))).toBe('No new requests.');
  });

  it('offers another try when the list cannot be read', async () => {
    const t = await openPage(ADDRESS, PLAYER);
    await t.reply(LIST, { detail: 'busy' }, 503);
    expect(clean(t.q('h1'))).toBe('Injury break.');

    await press(t, '.retry');
    await t.reply(LIST, inbox());
    expect(clean(t.q('h1'))).toBe('Scout requests.');
  });

  it('goes to Log in when the session has ended', async () => {
    const t = await openPage(ADDRESS, PLAYER);
    await t.reply(LIST, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});

describe('Requests: answering', () => {
  it('accepts, keeps the card where it is until the filter changes, and moves focus', async () => {
    const t = await show();

    await press(t, '.accept');
    const sent = await t.reply(`${LIST}/${FIRST}/accept`, request(FIRST, { status: 'accepted' }));
    expect(sent.body).toEqual({});

    expect(names(t)).toEqual(['Sam Invented Club', 'Invented Academy']);
    expect(chips(t)).toEqual(['New · 1', 'Accepted · 1', 'Declined · 1']);
    expect(clean(t.q('.status'))).toBe('Accepted');
    expect(document.activeElement).toBe(t.q('.step h3'));

    await press(t, '[data-filter="pending"]');
    expect(names(t)).toEqual(['Invented Academy']);
    await press(t, '[data-filter="accepted"]');
    expect(names(t)).toEqual(['Sam Invented Club']);
  });

  it('asks before a Decline, and Cancel goes back without sending', async () => {
    const t = await show();

    await press(t, '.decline');
    expect(clean(t.q('.confirm h3'))).toBe('Decline this request?');
    expect(clean(t.q('.confirm p'))).toBe(
      'This scout account cannot send you a new request for 90 days. You cannot undo this.',
    );
    expect(document.activeElement).toBe(t.q('.confirm h3'));
    await t.expectNoRequest(`${LIST}/${FIRST}/decline`);

    await press(t, '.cancel');
    expect(t.q('.confirm')).toBeNull();
    expect(document.activeElement).toBe(t.q('.decline'));
    await t.expectNoRequest(`${LIST}/${FIRST}/decline`);
  });

  it('declines after "Yes, decline", once', async () => {
    const t = await show();

    await press(t, '.decline');
    await press(t, '.yes');
    await press(t, '.yes');
    await t.reply(`${LIST}/${FIRST}/decline`, request(FIRST, { status: 'declined' }));

    expect(chips(t)).toEqual(['New · 1', 'Accepted · 0', 'Declined · 2']);
    expect(clean(t.q('.status'))).toBe('Declined');
    expect(document.activeElement).toBe(t.q('.status'));
  });

  it.each([
    [404, { detail: 'Request not found.' }, 'This request is no longer available.'],
    [
      409,
      refused('not_pending', 'This request can no longer be answered.'),
      'This request can no longer be answered.',
    ],
  ])('after a %i reads the list again and says why', async (status, body, sentence) => {
    const t = await show();

    await press(t, '.accept');
    await t.reply(`${LIST}/${FIRST}/accept`, body, status);
    await t.reply(LIST, inbox(request(SECOND, { scout_name: 'Invented Academy' })));

    expect(clean(t.q('.error'))).toBe(sentence);
    expect(document.activeElement).toBe(t.q('.error'));
    expect(names(t)).toEqual(['Invented Academy']);
    expect(chips(t)).toEqual(['New · 1', 'Accepted · 0', 'Declined · 0']);
  });

  it('says on the card how long to wait after a 429, and keeps the question open', async () => {
    const t = await show();

    await press(t, '.decline');
    await press(t, '.yes');
    await t.reply(`${LIST}/${FIRST}/decline`, { detail: 'x' }, 429, { 'Retry-After': '600' });

    const card = t.q('mx-request-card')!;
    expect(clean(card.querySelector('.error'))).toBe(
      'Too many attempts. Try again in about 10 minutes.',
    );
    expect(card.querySelector('.confirm')).not.toBeNull();
    expect(t.page.querySelectorAll('.error').length).toBe(1);
    await t.expectNoRequest(LIST);
  });

  it('goes to Log in when the session ended before the answer', async () => {
    const t = await show();

    await press(t, '.accept');
    await t.reply(`${LIST}/${FIRST}/accept`, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});

/** Opens the box on the first card, writes in it and presses "Send report". */
async function writeReport(t: Opened, words = 'Asked me for money.') {
  await press(t, '.link');
  const box = t.q<HTMLTextAreaElement>('textarea')!;
  box.value = words;
  box.dispatchEvent(new Event('input'));
  await press(t, '.panel button[type="submit"]');
}

const REPORT = `${LIST}/${FIRST}/report`;
const AFTER = () =>
  inbox(
    request(FIRST, { status: 'declined' }),
    request(SECOND, { scout_name: 'Invented Academy', reason: 'more_clips' }),
  );

describe('Requests: reporting', () => {
  it('opens a box in the card, in place of the buttons, and Cancel closes it', async () => {
    const t = await show();

    await press(t, '.link');
    const card = t.q('mx-request-card')!;
    expect(clean(card.querySelector('.panel h3'))).toBe('Report this request');
    expect(clean(card.querySelector('label'))).toBe('What is wrong?');
    expect(clean(card.querySelector('.line'))).toBe('The scout will see this request as declined.');
    expect(card.querySelector('textarea')!.getAttribute('maxlength')).toBe('300');
    expect(card.querySelector('.accept')).toBeNull();
    expect(document.activeElement).toBe(card.querySelector('.panel h3'));

    await press(t, '.panel .cancel');
    expect(card.querySelector('textarea')).toBeNull();
    expect(card.querySelector('.accept')).not.toBeNull();
    expect(document.activeElement).toBe(card.querySelector('.link'));
    await t.expectNoRequest(REPORT);
  });

  it('asks for words before it asks to confirm', async () => {
    const t = await show();

    await writeReport(t, '   ');
    expect(clean(t.q('.panel .error'))).toBe('Say what is wrong.');
    expect(t.q('.confirm')).toBeNull();
    expect(document.activeElement).toBe(t.q('textarea'));
    await t.expectNoRequest(REPORT);
  });

  it('asks before it blocks, and Cancel keeps what was written', async () => {
    const t = await show();

    await writeReport(t);
    expect(clean(t.q('.confirm h3'))).toBe('Report and block?');
    expect(clean(t.q('.confirm .line'))).toBe(
      'This scout account can never send you another request. Contacts you shared with this scout are removed. You cannot undo this.',
    );
    expect(document.activeElement).toBe(t.q('.confirm h3'));
    await t.expectNoRequest(REPORT);

    await press(t, '.confirm .cancel');
    expect(t.q<HTMLTextAreaElement>('textarea')!.value).toBe('Asked me for money.');
    expect(document.activeElement).toBe(t.q('.panel button[type="submit"]'));
    await t.expectNoRequest(REPORT);
  });

  it('sends once, shows the request declined and reads the list again', async () => {
    const t = await show();

    await writeReport(t);
    await press(t, '.yes');
    await press(t, '.yes');
    const sent = await t.reply(REPORT, { message: 'Received.' }, 202);
    expect(sent.body).toEqual({ note: 'Asked me for money.' });
    await t.reply(LIST, AFTER());

    const card = t.q('mx-request-card')!;
    expect(clean(card.querySelector('.done'))).toBe(
      'Report sent. MetrikXI will review this request.',
    );
    expect(document.activeElement).toBe(card.querySelector('.done'));
    expect(clean(card.querySelector('.status'))).toBe('Declined');
    expect(card.querySelector('.link')).toBeNull();
    expect(names(t)).toEqual(['Sam Invented Club', 'Invented Academy']);
    expect(chips(t)).toEqual(['New · 1', 'Accepted · 0', 'Declined · 1']);
  });

  it('can report a request accepted just before, without taking focus back', async () => {
    const t = await show();

    await press(t, '.accept');
    await t.reply(`${LIST}/${FIRST}/accept`, request(FIRST, { status: 'accepted' }));
    await press(t, '.link');
    await press(t, '.panel .cancel');

    expect(clean(t.q('.status'))).toBe('Accepted');
    expect(document.activeElement).toBe(t.q('.link'));
  });

  it('shows the API sentence under the box for a refused note', async () => {
    const t = await show();

    await writeReport(t, '<b>');
    await press(t, '.yes');
    const msg = 'Do not use < or >.';
    await t.reply(
      REPORT,
      { detail: [{ loc: ['body', 'note'], type: 'value_error', code: 'html_characters', msg }] },
      422,
    );

    expect(clean(t.q('.panel .error'))).toBe(msg);
    expect(document.activeElement).toBe(t.q('textarea'));
  });

  it('says how long to wait after a 429, on the question', async () => {
    const t = await show();

    await writeReport(t);
    await press(t, '.yes');
    await t.reply(REPORT, { detail: 'x' }, 429, { 'Retry-After': '600' });

    expect(clean(t.q('.confirm .error'))).toBe('Too many attempts. Try again in about 10 minutes.');
    await t.expectNoRequest(LIST);
  });

  it('after a 404 reads the list again and says why', async () => {
    const t = await show();

    await writeReport(t);
    await press(t, '.yes');
    await t.reply(REPORT, { detail: 'Request not found.' }, 404);
    await t.reply(LIST, inbox(request(SECOND, { scout_name: 'Invented Academy' })));

    expect(clean(t.q('.error'))).toBe('This request is no longer available.');
    expect(names(t)).toEqual(['Invented Academy']);
  });

  it('goes to Log in when the session ended before the report', async () => {
    const t = await show();

    await writeReport(t);
    await press(t, '.yes');
    await t.reply(REPORT, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});
