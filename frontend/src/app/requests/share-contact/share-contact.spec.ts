// The sharing step inside the inbox, through the real app.
import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { InboxItem } from '../request-types';

// Every person, address and number here is invented.
const PLAYER: Account = {
  display_name: 'Ana Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
};
const ADDRESS = '/open-talent/requests';
const LIST = '/api/talents/me/requests';
const ID = '11111111-1111-1111-1111-111111111111';
const CONTACT = `${LIST}/${ID}/contact`;

const request = (over: Partial<InboxItem> = {}): InboxItem => ({
  request_id: ID,
  scout_name: 'Sam Invented Club',
  reason: 'trial',
  note: 'Come and train with us.',
  status: 'accepted',
  created_at: '2026-12-01T10:00:00Z',
  decided_at: '2026-12-02T10:00:00Z',
  has_contact: false,
  ...over,
});

const inbox = (item: InboxItem) => ({
  items: [item],
  counts: {
    pending: item.status === 'pending' ? 1 : 0,
    accepted: item.status === 'accepted' ? 1 : 0,
    declined: 0,
  },
});

type Opened = Awaited<ReturnType<typeof openPage>>;
const clean = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();
const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => clean(e));

async function press(t: Opened, selector: string, index = 0) {
  t.page.querySelectorAll<HTMLElement>(selector)[index].click();
  await t.refresh();
}

/** The inbox on the "Accepted" filter, with one request accepted before. */
async function accepted(over: Partial<InboxItem> = {}) {
  const t = await openPage(ADDRESS, PLAYER);
  await t.reply(LIST, inbox(request(over)));
  await press(t, '[data-filter="accepted"]');
  return t;
}

/** The same, with the form opened from its button. */
async function form() {
  const t = await accepted();
  await press(t, '.open');
  return t;
}

/** A request accepted a moment ago, on this page. */
async function justAccepted() {
  const t = await openPage(ADDRESS, PLAYER);
  await t.reply(LIST, inbox(request({ status: 'pending', decided_at: null })));
  await press(t, '.accept');
  await t.reply(`${LIST}/${ID}/accept`, request());
  return t;
}

const boxes = (t: Opened) => Array.from(t.page.querySelectorAll<HTMLInputElement>('.box'));
const values = (t: Opened) => boxes(t).map((box) => box.value);

async function type(t: Opened, index: number, value: string) {
  const box = boxes(t)[index];
  box.value = value;
  box.dispatchEvent(new Event('input'));
  await t.refresh();
}

const kind = (t: Opened, item: number, value: string) =>
  press(t, `.item:nth-of-type(${item + 1}) input[value="${value}"]`);

const send = (t: Opened) => press(t, '.send');

describe('Sharing a contact: the form', () => {
  it('is folded on a request accepted before, behind "Share contact"', async () => {
    const t = await accepted();

    expect(t.q('mx-share-contact form')).toBeNull();
    expect(all(t, 'mx-share-contact button')).toEqual(['Share contact']);
    expect(all(t, 'mx-share-contact p')).toEqual([]);
    expect(document.activeElement).not.toBe(t.q('.open'));
  });

  it('opens from the button, with the approved words, and takes the focus', async () => {
    const t = await form();

    expect(clean(t.q('.step h3'))).toBe('Share a contact');
    expect(all(t, '.step .line')).toEqual([
      'We show it to this scout only. We do not email it.',
      'They can see it only while your profile is published and their account stays verified.',
    ]);
    expect(all(t, '.item .chip')).toEqual(['Email', 'Phone', 'Link', 'Other']);
    expect(boxes(t)[0].type).toBe('email');
    expect(values(t)).toEqual(['']);
    expect(clean(t.q('.send'))).toBe('Share contact');
    expect(clean(t.q('.close'))).toBe('Skip for now');
    expect(document.activeElement).toBe(t.q('.step h3'));
  });

  it('is open straight after Accept, with the focus', async () => {
    const t = await justAccepted();

    expect(t.q('mx-share-contact form')).not.toBeNull();
    expect(document.activeElement).toBe(t.q('.step h3'));
  });

  it('is folded again once the card is left and come back to', async () => {
    const t = await justAccepted();

    await press(t, '[data-filter="declined"]');
    await press(t, '[data-filter="accepted"]');

    expect(t.q('mx-share-contact form')).toBeNull();
    expect(clean(t.q('.open'))).toBe('Share contact');
  });

  it('holds one to three boxes', async () => {
    const t = await form();
    expect(t.q('.remove')).toBeNull();

    await press(t, '.add');
    await press(t, '.add');
    expect(boxes(t).length).toBe(3);
    expect(t.q('.add')).toBeNull();

    await type(t, 0, 'one@example.com');
    await type(t, 2, 'three@example.com');
    await press(t, '.remove', 1);
    expect(values(t)).toEqual(['one@example.com', 'three@example.com']);
    expect(t.q('.add')).not.toBeNull();
  });

  it('changes the box to the kind picked, and offers the account email only for Email', async () => {
    const t = await form();

    await kind(t, 0, 'phone');
    expect(boxes(t)[0].type).toBe('tel');
    expect(t.q('.own')).toBeNull();
    await kind(t, 0, 'text');
    expect(boxes(t)[0].getAttribute('maxlength')).toBe('120');
    expect(boxes(t)[0].getAttribute('aria-label')).toBe('Other');
  });

  it('fills the account email when asked, and sends nothing', async () => {
    const t = await form();
    expect(values(t)).toEqual(['']);

    await press(t, '.own');
    await t.reply('/api/auth/me', { ...PLAYER, email: 'ana@example.com' });

    expect(values(t)).toEqual(['ana@example.com']);
    await t.expectNoRequest(CONTACT);
  });

  it('drops the words on "Skip for now" and folds into one button', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');

    await press(t, '.close');
    expect(t.q('form')).toBeNull();
    expect(clean(t.q('.open'))).toBe('Share contact');
    expect(document.activeElement).toBe(t.q('.open'));

    await press(t, '.open');
    expect(values(t)).toEqual(['']);
    expect(document.activeElement).toBe(t.q('.step h3'));
    await t.expectNoRequest(CONTACT);
  });

  it('keeps what was typed while the report box is open and closed again', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');

    await press(t, '.link');
    expect(t.q('mx-share-contact')!.hidden).toBe(true);
    await press(t, '.panel .cancel');

    expect(t.q('mx-share-contact')!.hidden).toBe(false);
    expect(values(t)).toEqual(['ana@example.com']);
    expect(document.activeElement).toBe(t.q('.link'));
  });
});

describe('Sharing a contact: sending', () => {
  it('sends the whole list once, then keeps none of it', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');
    await press(t, '.add');
    await kind(t, 1, 'phone');
    await type(t, 1, '+216 00 000 000');

    await send(t);
    await send(t);
    const sent = await t.reply(CONTACT, { items: [] });

    expect(sent.method).toBe('PUT');
    expect(sent.body).toEqual({
      items: [
        { kind: 'email', value: 'ana@example.com' },
        { kind: 'phone', value: '+216 00 000 000' },
      ],
    });
    expect(clean(t.q('.step .strong'))).toBe('You are sharing a contact with this scout.');
    expect(document.activeElement).toBe(t.q('.step .strong'));
    expect(t.page.innerHTML).not.toContain('ana@example.com');

    await press(t, '.change');
    expect(values(t)).toEqual(['']);
  });

  it('puts each refusal under its own box', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');
    await press(t, '.add');
    await kind(t, 1, 'link');
    await type(t, 1, 'not a link');

    await send(t);
    const msg = 'Enter a full link that starts with https://.';
    await t.reply(
      CONTACT,
      {
        detail: [
          { loc: ['body', 'items', 1, 'value'], type: 'value_error', code: 'invalid_link', msg },
        ],
      },
      422,
    );

    const items = t.page.querySelectorAll('.item');
    expect(items[0].querySelector('.error')).toBeNull();
    expect(clean(items[1].querySelector('.error'))).toBe(msg);
    expect(boxes(t)[1].getAttribute('aria-invalid')).toBe('true');
    expect(values(t)).toEqual(['ana@example.com', 'not a link']);

    await press(t, '.remove', 0);
    expect(clean(t.q('.item .error'))).toBe(msg);
  });

  it.each([
    [
      409,
      {
        detail: [
          {
            loc: ['request'],
            type: 'conflict',
            code: 'not_accepted',
            msg: 'Accept this request before you share a contact.',
          },
        ],
      },
      {},
      'Accept this request before you share a contact.',
    ],
    [
      429,
      { detail: 'x' },
      { 'Retry-After': '600' },
      'Too many attempts. Try again in about 10 minutes.',
    ],
  ])('says why after a %i, and keeps the words', async (status, body, headers, sentence) => {
    const t = await form();
    await type(t, 0, 'ana@example.com');

    await send(t);
    await t.reply(CONTACT, body, status, headers as Record<string, string>);

    expect(clean(t.q('.step > .error'))).toBe(sentence);
    expect(values(t)).toEqual(['ana@example.com']);
    await t.expectNoRequest(LIST);
  });

  it('after a 404 reads the list again and says why', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');

    await send(t);
    await t.reply(CONTACT, { detail: 'Request not found.' }, 404);
    await t.reply(LIST, { items: [], counts: { pending: 0, accepted: 0, declined: 0 } });

    expect(clean(t.q('.error'))).toBe('This request is no longer available.');
    expect(t.q('mx-request-card')).toBeNull();
  });

  it('goes to Log in when the session ended', async () => {
    const t = await form();
    await type(t, 0, 'ana@example.com');

    await send(t);
    await t.reply(CONTACT, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});

describe('Sharing a contact: what is already shared', () => {
  it('says so, without showing what', async () => {
    const t = await accepted({ has_contact: true });

    expect(clean(t.q('.step .strong'))).toBe('You are sharing a contact with this scout.');
    expect(all(t, '.step button')).toEqual(['Change', 'Stop sharing']);
    expect(t.q('form')).toBeNull();
  });

  it('changes from an empty form, and Cancel goes back', async () => {
    const t = await accepted({ has_contact: true });

    await press(t, '.change');
    expect(values(t)).toEqual(['']);
    expect(all(t, '.step .line')).toContain('Saving replaces what you shared before.');
    expect(clean(t.q('.close'))).toBe('Cancel');
    expect(document.activeElement).toBe(t.q('.step h3'));

    await press(t, '.close');
    expect(t.q('form')).toBeNull();
    expect(document.activeElement).toBe(t.q('.change'));
    await t.expectNoRequest(CONTACT);
  });

  it('stops sharing, says a copy may remain and offers to share again', async () => {
    const t = await accepted({ has_contact: true });

    await press(t, '.stop');
    const sent = await t.reply(CONTACT, null, 204);

    expect(sent.method).toBe('DELETE');
    expect(clean(t.q('.step .strong'))).toBe(
      'Sharing stopped. A scout who already saw it may have kept a copy.',
    );
    expect(document.activeElement).toBe(t.q('.step .strong'));

    await press(t, '.open');
    expect(values(t)).toEqual(['']);
  });

  it('says how long to wait when stopping is refused with a 429', async () => {
    const t = await accepted({ has_contact: true });

    await press(t, '.stop');
    await t.reply(CONTACT, { detail: 'x' }, 429, { 'Retry-After': '600' });

    expect(clean(t.q('.step .error'))).toBe('Too many attempts. Try again in about 10 minutes.');
    expect(clean(t.q('.step .strong'))).toBe('You are sharing a contact with this scout.');
  });
});
