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
    expect(t.q('[data-slot="LCB"]')!.getAttribute('aria-label')).toBe('Ana Invented, left CB');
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

const suggestionsFor = (slot: string) => `${XI}/suggestions?slot=${slot}`;
const suggestions = (slot: string, ...items: SavedPlayer[]) => ({
  source: 'Self-reported',
  slot,
  fit_caption: 'What the percentage is.',
  items: items.map((item) => ({ ...item, fit: 80 })),
});
const CAL = player('c', 'Cal Invented');

/** The squad, and the suggestions for its first empty slot, the goalkeeper's. */
async function ready(xi = squad(), ...items: SavedPlayer[]) {
  const t = await show(SCOUT, xi);
  await t.reply(suggestionsFor('GK'), suggestions('GK', ...items));
  return t;
}

/** A change is answered with no body. */
async function answer(t: Opened, url: string) {
  const request = await t.reply(url, null, 204);
  return [request.method, request.body];
}

const heading = (t: Opened) => clean(t.q('.panel h2'));
const chip = (t: Opened, formation: string) =>
  Array.from(t.page.querySelectorAll<HTMLButtonElement>('.formation')).find(
    (button) => clean(button) === formation,
  )!;

/** Every slot filled. */
function full(): ShadowXi {
  const xi = squad();
  xi.slots = xi.slots.map((s) => ({ ...s, player: player(`p-${s.slot}`, `${s.slot} Invented`) }));
  xi.stats.filled = 11;
  return xi;
}

describe('Shadow XI: slots and suggestions', () => {
  it('starts on the first empty slot and asks who fits it', async () => {
    const t = await ready(squad(), CAL);

    expect(heading(t)).toBe('Suggested for GK');
    expect(t.q('[data-slot="GK"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(clean(t.q('.panel'))).toContain('Cal I.');
    expect(clean(t.q('.panel'))).toContain('80%');
  });

  it('asks again for the slot that is pressed, filled or not', async () => {
    const t = await ready();

    await press(t, '[data-slot="LCB"]');
    expect(clean(t.q('.panel'))).not.toContain('No one to suggest'); // not known yet
    await t.reply(suggestionsFor('LCB'), suggestions('LCB'));

    expect(heading(t)).toBe('Suggested for CB');
    expect(clean(t.q('.panel'))).toContain('No one to suggest for this position yet.');
  });

  it('offers a pressed suggestion its profile and nothing else', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.row__open');

    expect(clean(t.q('.chosen h3'))).toBe('Cal Invented');
    expect(t.page.querySelectorAll('.chosen .button')).toHaveLength(1);
    expect(t.q('.chosen a')!.getAttribute('href')).toBe('/open-talent/c');

    await press(t, '[data-slot="LB"]');
    expect(t.q('.chosen')).toBeNull();
  });

  it('selects no slot on a full pitch, until a card is pressed', async () => {
    const t = await show(SCOUT, full());

    expect(clean(t.q('.panel'))).toContain('Choose a position on the pitch to see suggestions.');
    expect(t.q('.add')).toBeNull();
    t.http.expectNone(suggestionsFor('GK'));

    await press(t, '[data-slot="RB"]');
    await t.reply(suggestionsFor('RB'), suggestions('RB'));
    expect(heading(t)).toBe('Suggested for RB');
  });

  it('adds no one new to a full list, and still places the shortlist', async () => {
    const xi = squad();
    xi.shortlist = Array.from({ length: 49 }, (_, n) => player(`s${n}`, `Sam${n} Invented`));
    const t = await ready(xi, CAL);

    const adds = t.page.querySelectorAll<HTMLButtonElement>('.add');
    expect(clean(t.q('.panel'))).toContain('Your Shadow XI is full.');
    expect(adds[0].disabled).toBe(true);
    expect(adds[1].disabled).toBe(false);
  });
});

describe('Shadow XI: placing', () => {
  it('places a suggestion, reads the squad again and moves on to the next empty slot', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    expect(await answer(t, `${XI}/slots/GK`)).toEqual(['PUT', { public_id: 'c' }]);
    const after = squad();
    after.slots[0].player = CAL;
    after.stats.filled = 2;
    await t.reply(XI, after);
    await t.reply(suggestionsFor('LB'), suggestions('LB'));

    expect(t.q('[data-slot="GK"]')!.getAttribute('aria-label')).toBe('Cal Invented, GK');
    expect(heading(t)).toBe('Suggested for LB');
  });

  it('places a shortlist player in the selected slot', async () => {
    const t = await ready();
    await press(t, '[data-slot="ST"]');
    await t.reply(suggestionsFor('ST'), suggestions('ST'));

    await press(t, '.add');

    expect(await answer(t, `${XI}/slots/ST`)).toEqual(['PUT', { public_id: 'b' }]);
  });

  it('takes one change at a time', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    await press(t, '.add');
    chip(t, '4-4-2').click();

    expect(t.http.match(() => true).map((r) => r.request.url)).toEqual([`${XI}/slots/GK`]);
  });

  it.each([
    [404, { detail: 'Profile not found.' }],
    [409, { detail: [{ loc: ['shadow_xi'], code: 'shadow_xi_full', msg: 'x' }] }],
    [429, { detail: 'Too many attempts.' }],
  ])('shows what is saved now when a change is refused with %i', async (status, body) => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    await t.reply(`${XI}/slots/GK`, body, status);
    const now = squad();
    now.shortlist = [];
    await t.reply(XI, now);
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(clean(t.q('.panel'))).not.toContain('Bea I.');
    expect(t.q('[data-slot="GK"] .circle--empty')).not.toBeNull();
  });

  it('shows the error card if the squad cannot be read after a change', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    await answer(t, `${XI}/slots/GK`);
    await t.reply(XI, { detail: 'busy' }, 503);
    await t.reply(XI, { detail: 'busy' }, 503); // the page tries once more

    expect(clean(t.q('h1'))).toBe('Injury break.');
  });

  it('shows the card when a change is refused because the scout is no longer verified', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    const refusal = { loc: ['account'], code: 'scout_not_verified', msg: 'x' };
    await t.reply(`${XI}/slots/GK`, { detail: [refusal] }, 403);
    await t.answerMe();
    await t.refresh();

    expect(t.q('mx-scout-verify')).not.toBeNull();
    t.http.expectNone(XI);
  });
});

describe('Shadow XI: the formation', () => {
  const inFourFourTwo = (): ShadowXi => ({
    ...squad(),
    formation: '4-4-2',
    slots: PITCHES['4-4-2'].map(([slot]) => ({ slot, player: null, fit: null })),
    shortlist: [player('a', 'Ana Invented'), player('b', 'Bea Invented')],
    stats: { filled: 0, average_age: null, left_footed: 0 },
  });

  it('is changed, and says who left the pitch', async () => {
    const t = await ready();

    chip(t, '4-4-2').click();
    await t.refresh();
    expect(await answer(t, `${XI}/formation`)).toEqual(['PUT', { formation: '4-4-2' }]);
    await t.reply(XI, inFourFourTwo());
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(chip(t, '4-4-2').getAttribute('aria-pressed')).toBe('true');
    expect(t.q('[data-slot="RST"]')).not.toBeNull();
    // Ana was on the pitch; Bea was on the shortlist already.
    expect(clean(t.q('.panel'))).toContain('1 player moved to your shortlist.');

    await press(t, '[data-slot="LM"]');
    expect(clean(t.q('.panel'))).not.toContain('moved to your shortlist');
    await t.reply(suggestionsFor('LM'), suggestions('LM'));
  });

  it('asks nothing for the formation that is already chosen', async () => {
    const t = await ready();

    chip(t, '4-3-3').click();
    await t.refresh();

    t.http.expectNone(`${XI}/formation`);
  });
});

const actions = (t: Opened) =>
  Array.from(t.page.querySelectorAll('.chosen .button'), (button) => clean(button));
const button = async (t: Opened, words: string) => {
  Array.from(t.page.querySelectorAll<HTMLElement>('.chosen .button'))
    .find((one) => clean(one) === words)!
    .click();
  await t.refresh();
};

/** The card of the player at left centre-back was pressed. */
async function onCard() {
  const t = await ready();
  await press(t, '[data-slot="LCB"]');
  await t.reply(suggestionsFor('LCB'), suggestions('LCB'));
  return t;
}

/** The squad read again after a change, with Ana where `slot` says. */
function moved(slot: string | null): ShadowXi {
  const xi = squad();
  xi.slots = xi.slots.map((s) => ({
    ...s,
    player: s.slot === slot ? player('a', 'Ana Invented') : null,
    fit: null,
  }));
  if (!slot) xi.shortlist = [player('a', 'Ana Invented'), ...xi.shortlist];
  xi.stats.filled = slot ? 1 : 0;
  return xi;
}

describe('Shadow XI: a placed player', () => {
  it('has the block with the percentage for the slot and the four actions', async () => {
    const t = await onCard();

    expect(clean(t.q('.chosen h3'))).toBe('Ana Invented');
    expect(clean(t.q('.chosen .fit'))).toBe('70% for CB');
    expect(clean(t.q('.chosen .caption'))).toBe('What the percentage is.');
    expect(actions(t)).toEqual(['View profile', 'Move', 'To shortlist', 'Remove']);
    expect(t.q('.chosen a')!.getAttribute('href')).toBe('/open-talent/a');
  });

  it('is moved to the slot pressed after "Move"', async () => {
    const t = await onCard();

    await button(t, 'Move');
    expect(clean(t.q('.chosen'))).toContain('Choose a position on the pitch.');
    t.q<HTMLButtonElement>('[data-slot="CM"]')!.click();
    await t.refresh();
    expect(await answer(t, `${XI}/slots/CM`)).toEqual(['PUT', { public_id: 'a' }]);
    await t.reply(XI, moved('CM'));
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(t.q('[data-slot="CM"]')!.getAttribute('aria-label')).toBe('Ana Invented, CM');
    expect(t.q('.chosen')).toBeNull();
  });

  it.each([
    ['"Cancel"', (t: Opened) => button(t, 'Cancel')],
    ['the slot they are in', (t: Opened) => press(t, '[data-slot="LCB"]')],
  ])('stays where they are after %s', async (_what, leave) => {
    const t = await onCard();
    await button(t, 'Move');

    await leave(t);

    expect(actions(t)).toEqual(['View profile', 'Move', 'To shortlist', 'Remove']);
    t.http.verify();
  });

  it('goes to the shortlist, leaving the slot selected', async () => {
    const t = await onCard();

    await button(t, 'To shortlist');
    expect(await answer(t, `${XI}/slots/LCB`)).toEqual(['DELETE', null]);
    await t.reply(XI, moved(null));
    await t.reply(suggestionsFor('LCB'), suggestions('LCB'));

    expect(t.q('.chosen')).toBeNull();
    expect(clean(t.q('.panel'))).toContain('Ana I.');
    expect(heading(t)).toBe('Suggested for CB');
  });

  it('is removed only after a yes', async () => {
    const t = await onCard();

    await button(t, 'Remove');
    expect(clean(t.q('.chosen'))).toContain('Remove Ana Invented from your Shadow XI?');
    await t.expectNoRequest(`${XI}/players/a`);
    await button(t, 'Cancel');
    expect(actions(t)).toContain('Move');

    await button(t, 'Remove');
    await button(t, 'Remove');
    expect(await answer(t, `${XI}/players/a`)).toEqual(['DELETE', null]);
    const after = moved(null);
    after.shortlist = [];
    await t.reply(XI, after);
    await t.reply(suggestionsFor('LCB'), suggestions('LCB'));

    expect(t.q('.chosen')).toBeNull();
  });
});

describe('Shadow XI: a shortlist player', () => {
  it('has "View profile" and "Remove", which removes at once', async () => {
    const t = await ready();

    await press(t, '.row__open');
    expect(clean(t.q('.chosen h3'))).toBe('Bea Invented');
    expect(actions(t)).toEqual(['View profile', 'Remove']);

    await button(t, 'Remove');
    expect(await answer(t, `${XI}/players/b`)).toEqual(['DELETE', null]);
    const after = squad();
    after.shortlist = [];
    await t.reply(XI, after);
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(t.q('.chosen')).toBeNull();
    expect(clean(t.q('.panel'))).not.toContain('Bea I.');
  });
});

const alerts = (t: Opened) => Array.from(t.page.querySelectorAll('[role="alert"]'), clean);
const refused = (code: string, msg = 'x') => ({ detail: [{ loc: ['x'], code, msg }] });
const NO_PROFILE = 'This profile is no longer available.';
const WRONG = 'Something went wrong. Try again.';
const FULL = 'Your Shadow XI is full. Remove a player to save another.';
const WRONG_SLOT = 'Choose a position from this formation.';

describe('Shadow XI: a change that is refused', () => {
  const cases: [number, object, Record<string, string>, string][] = [
    [404, { detail: 'Profile not found.' }, {}, NO_PROFILE],
    [500, { detail: 'x' }, {}, WRONG],
    [
      429,
      { detail: 'x' },
      { 'Retry-After': '90' },
      'Too many attempts. Try again in about 2 minutes.',
    ],
    [409, refused('shadow_xi_full'), {}, FULL],
    [422, refused('unknown_slot', WRONG_SLOT), {}, WRONG_SLOT],
  ];

  it.each(cases)(
    'with %i says why, once, and reads the squad',
    async (status, body, headers, words) => {
      const t = await ready(squad(), CAL);

      await press(t, '.add');
      await t.reply(`${XI}/slots/GK`, body, status, headers);
      await t.reply(XI, squad());
      await t.reply(suggestionsFor('GK'), suggestions('GK', CAL));

      expect(alerts(t)).toEqual([words]);
      await t.expectNoRequest(`${XI}/slots/GK`); // never tried again by itself

      await press(t, '[data-slot="GK"]');
      expect(alerts(t)).toEqual([]);
    },
  );

  it('keeps the sentence when the player is gone from the list', async () => {
    const t = await ready();

    await press(t, '.add');
    await t.reply(`${XI}/slots/GK`, { detail: 'Profile not found.' }, 404);
    const now = squad();
    now.shortlist = [];
    await t.reply(XI, now);
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(alerts(t)).toEqual([NO_PROFILE]);
    expect(clean(t.q('.panel'))).not.toContain('Bea I.');
  });

  it.each([
    ['To shortlist', `${XI}/slots/LCB`],
    ['Remove', `${XI}/players/a`],
  ])('keeps the block after "%s", with the sentence in it', async (words, url) => {
    const t = await onCard();

    await button(t, words);
    if (words === 'Remove') await button(t, 'Remove');
    await t.reply(url, { detail: 'x' }, 500);
    await t.reply(XI, squad());
    await t.reply(suggestionsFor('LCB'), suggestions('LCB'));

    expect(clean(t.q('.chosen [role="alert"]'))).toBe(WRONG);
    expect(actions(t)).toEqual(['View profile', 'Move', 'To shortlist', 'Remove']);
  });

  it('says why a move was refused', async () => {
    const t = await onCard();

    await button(t, 'Move');
    t.q<HTMLButtonElement>('[data-slot="CM"]')!.click();
    await t.refresh();
    await t.reply(`${XI}/slots/CM`, { detail: 'x' }, 429, { 'Retry-After': '7200' });
    await t.reply(XI, squad());
    await t.reply(suggestionsFor('LCB'), suggestions('LCB'));

    expect(alerts(t)).toEqual(['Too many attempts. Try again in about 2 hours.']);
  });

  it('says why by the formations', async () => {
    const t = await ready();

    chip(t, '4-4-2').click();
    await t.refresh();
    await t.reply(`${XI}/formation`, { detail: 'x' }, 500);
    await t.reply(XI, squad());
    await t.reply(suggestionsFor('GK'), suggestions('GK'));

    expect(clean(t.q('.top + [role="alert"]'))).toBe(WRONG);
  });

  it('marks the control as busy until the squad is read', async () => {
    const t = await ready(squad(), CAL);

    await press(t, '.add');
    expect(t.q('.add')!.getAttribute('aria-busy')).toBe('true');
    await answer(t, `${XI}/slots/GK`);
    await t.reply(XI, squad());

    expect(t.q('[aria-busy]')).toBeNull();
    await t.reply(suggestionsFor('GK'), suggestions('GK'));
  });
});

describe('Shadow XI: suggestions that cannot be read', () => {
  it('says so, and tries again on request only', async () => {
    const t = await show();
    await t.reply(suggestionsFor('GK'), { detail: 'busy' }, 503);

    expect(alerts(t)).toEqual([WRONG]);
    expect(clean(t.q('.panel'))).not.toContain('No one to suggest');
    expect(clean(t.q('.panel'))).toContain('Bea I.');
    await t.expectNoRequest(suggestionsFor('GK'));

    await press(t, '.retry');
    await t.reply(suggestionsFor('GK'), suggestions('GK', CAL));

    expect(alerts(t)).toEqual([]);
    expect(clean(t.q('.panel'))).toContain('Cal I.');
  });

  it('says how long to wait', async () => {
    const t = await show();
    await t.reply(suggestionsFor('GK'), { detail: 'x' }, 429, { 'Retry-After': '40' });

    expect(alerts(t)).toEqual(['Too many attempts. Try again in about 1 minute.']);
  });

  it('reads the squad again when the slot is not in the formation any more', async () => {
    const t = await show();
    await t.reply(suggestionsFor('GK'), refused('unknown_slot', WRONG_SLOT), 422);
    await t.reply(XI, squad());

    expect(alerts(t)).toContain(WRONG_SLOT);
  });
});
