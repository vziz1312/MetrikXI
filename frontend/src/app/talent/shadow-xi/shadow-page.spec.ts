import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { SavedPlayer, ShadowXi } from './shadow-types';
import { PITCHES } from './pitch';

// Every person, ID and number here is invented.
const SCOUT: Account = {
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const ADMIN: Account = { ...SCOUT, role: 'admin', scout_verified: false };
const ADDRESS = '/scout/shadow-xi';
const XI = '/api/scout/shadow-xi';

const player = (id: string, name: string): SavedPlayer => ({
  public_id: id,
  display_name: name,
  position: 'CB',
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
});

const squad = (): ShadowXi => ({
  source: 'Self-reported',
  formation: '4-3-3',
  fit_caption: 'What the percentage is.',
  slots: PITCHES['4-3-3'].map(([slot]) => ({
    slot,
    player: slot === 'LCB' ? player('a', 'Ana Invented') : null,
    fit: slot === 'LCB' ? 70 : null,
  })),
  shortlist: [player('b', 'Bea Invented')],
  stats: { filled: 1, average_age: 22, left_footed: 1 },
});

type Opened = Awaited<ReturnType<typeof openPage>>;
const clean = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function show(me: Account = SCOUT, xi = squad()) {
  const t = await openPage(ADDRESS, me);
  await t.reply(XI, xi);
  return t;
}

async function press(t: Opened, selector: string) {
  t.q<HTMLButtonElement>(selector)!.click();
  await t.refresh();
}

describe('Shadow XI: who may open it', () => {
  it('sends a visitor to Log in, and back afterwards', async () => {
    const back = `/login?returnUrl=${encodeURIComponent(ADDRESS)}`;
    const t = await openPage(ADDRESS);
    await t.until(back);
    expect(t.router.url).toBe(back);
  });

  it('sends a player home, and reads nothing', async () => {
    const t = await openPage(ADDRESS, { ...SCOUT, role: 'player' });
    expect(t.router.url).toBe('/');
    await t.expectNoRequest(XI);
  });

  it('asks an unconfirmed scout to confirm the email', async () => {
    const t = await openPage(ADDRESS, { ...SCOUT, email_verified: false });

    expect(t.q('mx-confirm-email')).not.toBeNull();
    await t.expectNoRequest(XI);
  });

  it('tells an unverified scout to wait', async () => {
    const t = await openPage(ADDRESS, { ...SCOUT, scout_verified: false });

    expect(t.q('mx-scout-verify')).not.toBeNull();
    await t.expectNoRequest(XI);
  });

  it.each([
    ['email_not_verified', 'mx-confirm-email'],
    ['scout_not_verified', 'mx-scout-verify'],
  ])('shows the card when the API answers 403 %s', async (code, card) => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(XI, { detail: [{ loc: ['account'], code, msg: 'x' }] }, 403);
    await t.answerMe();
    await t.refresh();

    expect(t.q(card)).not.toBeNull();
    expect(t.q('mx-shadow-view')).toBeNull();
  });

  it('opens for an admin', async () => {
    const t = await show(ADMIN);

    expect(t.q('mx-shadow-view')).not.toBeNull();
  });

  it('asks search engines not to list it', async () => {
    const t = await show();

    // The app writes the robots tag from this (app.ts).
    expect(t.router.routerState.snapshot.root.firstChild!.data['layout'].noindex).toBe(true);
    expect(document.title).toBe('Shadow XI · MetrikXI');
  });
});

describe('Shadow XI: reading the squad', () => {
  it('waits, then draws the pitch, the numbers and the shortlist', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    expect(clean(t.q('h1'))).toBe('Half-time…');

    await t.reply(XI, squad());

    expect(clean(t.q('h1'))).toBe('Shadow XI.');
    expect(clean(t.q('.stats'))).toBe('1/11 SLOTS FILLED22.0AVERAGE AGE1LEFT-FOOTED');
    expect(t.q('[data-slot="LCB"]')!.getAttribute('aria-label')).toBe('Ana Invented, CB');
    expect(t.page.querySelectorAll('.circle--empty')).toHaveLength(10);
    expect(clean(t.q('.panel'))).toContain('Bea I.');
  });

  it('says so for an empty squad', async () => {
    const empty = squad();
    empty.slots = empty.slots.map((slot) => ({ ...slot, player: null, fit: null }));
    empty.shortlist = [];
    empty.stats = { filled: 0, average_age: null, left_footed: 0 };

    const t = await show(SCOUT, empty);

    expect(clean(t.q('.panel'))).toContain('No one saved yet.');
    expect(clean(t.q('.stats'))).toContain('—AVERAGE AGE');
  });

  it('offers another try when the squad cannot be read', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(XI, { detail: 'busy' }, 503);
    expect(clean(t.q('h1'))).toBe('Injury break.');

    await press(t, '.retry');
    await t.reply(XI, squad());
    expect(clean(t.q('h1'))).toBe('Shadow XI.');
  });

  it('goes to Log in when the session has ended', async () => {
    const t = await openPage(ADDRESS, SCOUT);
    await t.reply(XI, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(ADDRESS)}&expired=1`);
    expect(t.router.url).toContain('expired=1');
  });
});
