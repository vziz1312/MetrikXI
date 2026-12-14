/** "Save to Shadow XI" on a profile: the real app with a fake API behind it. */
import { TestBed } from '@angular/core/testing';
import { Account, AuthSession } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { TalentProfile } from '../talent-types';
import { PITCHES, Slot } from './pitch';
import { ShadowSaves } from './shadow-saves';
import { SavedPlayer, ShadowXi } from './shadow-types';

// Every person, ID and number here is invented.
const SCOUT: Account = {
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const ADMIN: Account = { ...SCOUT, role: 'admin', scout_verified: false };
const PLAYER: Account = { ...SCOUT, role: 'player', scout_verified: false };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PROFILE = `/api/talents/${ID}`;
const XI = '/api/scout/shadow-xi';
const SAVE = `${XI}/players/${ID}`;
const FULL = 'Your Shadow XI is full. Remove a player to save another.';

const ZIAD: TalentProfile = {
  source: 'Self-reported',
  public_id: ID,
  display_name: 'Ziad Invented',
  position: 'LW',
  secondary_positions: [],
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  height_cm: null,
  pace: 80,
  dribbling: 80,
  passing: 80,
  finishing: 80,
  physical: 80,
  bio: null,
  signal: { status: 'trials', play_areas: [], available_from: null, open_to_trials: true },
  clips: [],
};

const saved = (id: string): SavedPlayer => ({
  public_id: id,
  display_name: 'Someone Invented',
  position: 'LW',
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
});

/** `pitch` is the slot Ziad is in, if any. */
function squad({ pitch = null as Slot | null, shortlist = [] as string[] } = {}): ShadowXi {
  return {
    source: 'Self-reported',
    formation: '4-3-3',
    fit_caption: 'x',
    slots: PITCHES['4-3-3'].map(([slot]) => ({
      slot,
      player: slot === pitch ? saved(ID) : null,
      fit: null,
    })),
    shortlist: shortlist.map(saved),
    stats: { filled: pitch ? 1 : 0, average_age: null, left_footed: 0 },
  };
}

type Opened = Awaited<ReturnType<typeof openPage>>;
const clean = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const toggle = (t: Opened) => t.q<HTMLButtonElement>('mx-shadow-save .toggle');
const alerts = (t: Opened) => Array.from(t.page.querySelectorAll('[role="alert"]'), clean);

async function profile(me: Account | null) {
  const t = await openPage(`/open-talent/${ID}`, me);
  await t.reply(PROFILE, ZIAD);
  return t;
}

async function withSquad(xi = squad(), me = SCOUT) {
  const t = await profile(me);
  await t.reply(XI, xi);
  return t;
}

async function press(t: Opened, selector = 'mx-shadow-save .toggle') {
  t.q<HTMLButtonElement>(selector)!.click();
  await t.refresh();
}

describe('Save to Shadow XI: who has it', () => {
  it.each([
    ['the owner', { ...PLAYER, display_name: 'Ziad Invented' }],
    ['a player', PLAYER],
    ['a signed-out visitor', null],
    ['an unconfirmed scout', { ...SCOUT, email_verified: false, scout_verified: false }],
    ['an unverified scout', { ...SCOUT, scout_verified: false }],
  ])('is not for %s, and no squad is read', async (_who, me) => {
    const t = await profile(me);

    expect(t.q('h1')).not.toBeNull();
    expect(t.q('mx-shadow-save')).toBeNull();
    expect(t.page.textContent).not.toMatch(/Shadow XI|Saved/);
    await t.expectNoRequest(XI);
  });

  it.each([
    ['a verified scout', SCOUT],
    ['an admin', ADMIN],
  ])('is for %s, once the squad is read, and it is read once', async (_who, me) => {
    const t = await profile(me);
    expect(toggle(t)).toBeNull(); // it never guesses

    await t.reply(XI, squad());

    expect(clean(toggle(t))).toBe('Save to Shadow XI');
    expect(toggle(t)!.getAttribute('aria-label')).toBe('Save to Shadow XI: Ziad Invented');
    await t.expectNoRequest(XI);
  });

  it('says nothing about telling the player', async () => {
    const t = await withSquad();

    expect(t.page.textContent).not.toMatch(/told|notif|will see|let them know/i);
  });
});

describe('Save to Shadow XI: saving and removing', () => {
  it('saves to the shortlist and becomes "Saved", off until the answer', async () => {
    const t = await withSquad();

    await press(t);
    expect(toggle(t)!.getAttribute('aria-disabled')).toBe('true');
    await press(t); // a second press does nothing
    const request = await t.reply(SAVE, null, 204);

    expect(request.method).toBe('PUT');
    expect(clean(toggle(t))).toBe('Saved');
    expect(toggle(t)!.classList).toContain('button--saved');
    expect(toggle(t)!.getAttribute('aria-disabled')).toBeNull();
    await t.expectNoRequest(XI); // not read again
  });

  it('removes a shortlisted player at once', async () => {
    const t = await withSquad(squad({ shortlist: [ID] }));
    expect(clean(toggle(t))).toBe('Saved');

    await press(t);
    const request = await t.reply(SAVE, null, 204);

    expect(request.method).toBe('DELETE');
    expect(clean(toggle(t))).toBe('Save to Shadow XI');
  });

  it('asks before removing a player on the pitch', async () => {
    const t = await withSquad(squad({ pitch: 'LW' }));

    await press(t);
    expect(clean(t.q('mx-shadow-save'))).toContain('Remove Ziad Invented from your Shadow XI?');
    expect(document.activeElement).toBe(t.q('mx-shadow-save .keep'));
    await t.expectNoRequest(SAVE);

    await press(t, 'mx-shadow-save .keep');
    expect(clean(toggle(t))).toBe('Saved');

    await press(t);
    await press(t, 'mx-shadow-save .remove');
    expect((await t.reply(SAVE, null, 204)).method).toBe('DELETE');
    expect(clean(toggle(t))).toBe('Save to Shadow XI');
  });

  it('is off, with why, for a new player when 50 are saved', async () => {
    const fifty = Array.from({ length: 50 }, (_, n) => `p${n}`);
    const t = await withSquad(squad({ shortlist: fifty }));

    expect(toggle(t)!.disabled).toBe(true);
    expect(clean(t.q('mx-shadow-save'))).toContain(FULL);
    await press(t);
    await t.expectNoRequest(SAVE);
  });

  it('can still remove a saved player when 50 are saved', async () => {
    const fifty = [ID, ...Array.from({ length: 49 }, (_, n) => `p${n}`)];
    const t = await withSquad(squad({ shortlist: fifty }));

    expect(toggle(t)!.disabled).toBe(false);
    expect(clean(t.q('mx-shadow-save'))).not.toContain(FULL);
  });
});

describe('Save to Shadow XI: failures', () => {
  it.each([
    [404, {}, {}, 'This profile is no longer available.'],
    [500, {}, {}, 'Something went wrong. Try again.'],
    [429, {}, { 'Retry-After': '1800' }, 'Too many attempts. Try again in about 30 minutes.'],
  ])('says why after a %i, by the button', async (status, body, headers, words) => {
    const t = await withSquad();

    await press(t);
    await t.reply(SAVE, body, status, headers);

    expect(alerts(t)).toEqual([words]);
    expect(clean(toggle(t))).toBe('Save to Shadow XI');
    await t.expectNoRequest(SAVE);
  });

  it('turns off after a 409, saying it once', async () => {
    const t = await withSquad();
    const detail = [{ loc: ['shadow_xi'], code: 'shadow_xi_full', msg: 'x' }];

    await press(t);
    await t.reply(SAVE, { detail }, 409);

    expect(toggle(t)!.disabled).toBe(true);
    expect(clean(t.q('mx-shadow-save')).split(FULL)).toHaveLength(2);
  });

  it('says why the squad could not be read, and tries again on request', async () => {
    const t = await profile(SCOUT);
    await t.reply(XI, { detail: 'x' }, 429, { 'Retry-After': '30' });

    expect(alerts(t)).toEqual(['Too many attempts. Try again in about 1 minute.']);
    expect(toggle(t)).toBeNull();

    await press(t, 'mx-shadow-saves-note .retry');
    await t.reply(XI, squad());
    expect(clean(toggle(t))).toBe('Save to Shadow XI');
    expect(alerts(t)).toEqual([]);
  });

  it('goes to Log in when the session has ended', async () => {
    const t = await withSquad();

    await press(t);
    await t.reply(SAVE, { detail: 'Not signed in.' }, 401);
    await t.until(`/login?returnUrl=${encodeURIComponent(`/open-talent/${ID}`)}&expired=1`);

    expect(t.router.url).toContain('expired=1');
  });
});

describe('What the buttons remember', () => {
  it('is not shown to another account', async () => {
    const t = await withSquad(squad({ shortlist: [ID] }));
    const saves = TestBed.inject(ShadowSaves);
    expect(saves.state(ID)?.saved).toBe(true);

    TestBed.inject(AuthSession).forget();

    expect(saves.state(ID)).toBeNull();
    await t.refresh();
    expect(t.q('mx-shadow-save')).toBeNull();
  });

  it('serves the same profile again only when asked to reuse', async () => {
    const t = await withSquad();
    const saves = TestBed.inject(ShadowSaves);

    saves.open(ID, true);
    await t.expectNoRequest(XI);
    saves.open(ID, false);
    await t.reply(XI, squad());

    saves.forget();
    expect(saves.state(ID)).toBeNull();
  });
});
