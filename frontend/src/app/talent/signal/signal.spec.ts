import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { COUNTRIES } from '../countries';
import { OwnProfile, Signal } from '../talent-types';
import {
  areaChoices,
  monthPassed,
  monthText,
  monthValue,
  ownRegion,
  signalRows,
  statusChoices,
} from './signal-model';

// Every person and ID here is invented. Months far from today keep these true.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const ME = '/api/talents/me';
const SAVE = '/api/talents/me/profile';
const SIGNAL = '/api/talents/me/signal';
const PAGE = '/open-talent/profile/signal';
const EDIT = '/open-talent/profile/edit';

const NONE: Signal = {
  status: null,
  play_areas: [],
  available_from: null,
  open_to_trials: false,
};

const profile = (changes: Partial<OwnProfile> = {}): OwnProfile => ({
  source: 'Self-reported',
  public_id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  status: 'draft',
  display_name: 'Ziad H.',
  position: 'CAM',
  position_group: 'Midfield',
  secondary_positions: [],
  strong_foot: 'left',
  age: 19,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  height_cm: null,
  pace: null,
  dribbling: null,
  passing: null,
  finishing: null,
  physical: null,
  bio: null,
  public_link: true,
  published_at: null,
  updated_at: '2026-01-01T00:00:00Z',
  email_verified: true,
  missing: [],
  signal: NONE,
  clips: [],
  ...changes,
});

type Opened = Awaited<ReturnType<typeof openPage>>;

async function open(mine: OwnProfile | null = profile()) {
  const t = await openPage(PAGE, PLAYER);
  await t.until(PAGE);
  await t.reply(ME, { profile: mine });
  return t;
}

const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => e.textContent!.replace(/\s+/g, ' ').trim());
const button = (t: Opened, label: string) =>
  Array.from(t.page.querySelectorAll('button')).find((b) =>
    b.textContent!.replace(/\s+/g, ' ').trim().startsWith(label),
  )!;
const press = async (t: Opened, label: string) => {
  button(t, label).click();
  await t.refresh();
};

describe('Your signal', () => {
  it('has nothing chosen and no badge until the player chooses', async () => {
    const t = await open();

    expect(all(t, '.choice__title')).toEqual([
      'Open to trials',
      'Open to clubs abroad',
      'Not right now',
    ]);
    expect(t.q('[aria-pressed="true"]')).toBeNull();
    expect(t.q('.badge')).toBeNull();
    expect(t.q('.preview .line')!.textContent).toBe('AM · 19 · Sfax');
    expect(all(t, '.chip')).toEqual([
      'Sfax',
      'Anywhere in Tunisia',
      'North Africa',
      'Europe',
      'Gulf',
    ]);
  });

  it('shows the choice to the player as scouts will see it', async () => {
    const t = await open();

    await press(t, 'Not right now');

    expect(t.q('.badge')!.textContent!.trim()).toBe('Not right now');
    expect(t.q('.badge--quiet')).not.toBeNull();
  });

  it('saves the whole signal on Next, then opens Review', async () => {
    const t = await open();
    await press(t, 'Open to clubs abroad');
    await press(t, 'Europe');
    await t.fill('#available_from', ' march 2099 ');
    await press(t, 'Next: review');
    const request = await t.reply(SIGNAL, {
      status: 'abroad',
      play_areas: ['europe'],
      available_from: '2099-03-01',
      open_to_trials: true,
    });
    await t.until(`${EDIT}?step=review`);

    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({
      status: 'abroad',
      play_areas: ['europe'],
      available_from: '2099-03',
    });
    expect(t.router.url).toBe(`${EDIT}?step=review`);
  });

  it('sends nothing when nothing changed', async () => {
    const t = await open();
    await press(t, 'Back');
    await t.until(`${EDIT}?step=highlights`);

    await t.expectNoRequest(SIGNAL);
    await t.expectNoRequest(SAVE);
  });

  it('saves the club through the profile, and no signal', async () => {
    const t = await open();
    await t.fill('#current_club', 'AS Invented');
    await press(t, 'Next: review');
    const request = await t.reply(SAVE, { profile: profile({ current_club: 'AS Invented' }) });
    await t.until(`${EDIT}?step=review`);

    expect(request.body).toEqual({ current_club: 'AS Invented' });
    await t.expectNoRequest(SIGNAL);
  });

  it('starts a profile first for a player who has none', async () => {
    const t = await open(null);
    await press(t, 'Open to trials');
    await press(t, 'Next: review');
    const first = await t.reply(SAVE, { profile: profile() });
    await t.reply(SIGNAL, { ...NONE, status: 'trials', open_to_trials: true });

    expect(first.body).toEqual({});
  });

  it('stays, and says why, when the month is not one', async () => {
    const t = await open();
    await t.fill('#available_from', 'soon');
    await press(t, 'Next: review');

    expect(t.router.url).toBe(PAGE);
    expect(t.q('#available_from')!.parentElement!.textContent).toContain(
      'Enter a month like January 2027.',
    );
    await t.expectNoRequest(SIGNAL);
  });

  it("stays, with the API's reason by the box", async () => {
    const t = await open();
    await t.fill('#available_from', 'January 2001');
    await press(t, 'Next: review');
    await t.reply(
      SIGNAL,
      {
        detail: [
          {
            loc: ['body', 'available_from'],
            code: 'month_in_past',
            msg: 'Choose this month or a later one.',
          },
        ],
      },
      422,
    );

    expect(t.router.url).toBe(PAGE);
    expect(t.q('#available_from')!.parentElement!.textContent).toContain(
      'Choose this month or a later one.',
    );
  });

  it('opens a passed month as empty, and does not send it back', async () => {
    const signal: Signal = { ...NONE, available_from: '2001-01-01' };
    const t = await open(profile({ signal }));

    expect(t.q<HTMLInputElement>('#available_from')!.value).toBe('');
    expect(t.page.textContent).toContain('January 2001 has passed.');

    await press(t, 'Open to trials');
    await press(t, 'Next: review');
    const request = await t.reply(SIGNAL, { ...NONE, status: 'trials', open_to_trials: true });
    expect(request.body).toEqual({ status: 'trials', play_areas: [], available_from: null });
  });
});

describe('The editor and the Signal step', () => {
  it('opens the Signal page from Highlights, and ticks it once chosen', async () => {
    const t = await openPage(`${EDIT}?step=highlights`, PLAYER);
    await t.until(`${EDIT}?step=highlights`);
    await t.reply(ME, { profile: profile() });

    await press(t, 'Next: signal');
    await t.until(PAGE);

    expect(t.router.url).toBe(PAGE);
  });

  it.each([
    [null, false],
    ['not' as const, true],
  ])('with %s saved has a tick: %s', async (status, ticked) => {
    const t = await openPage(`${EDIT}?step=review`, PLAYER);
    await t.until(`${EDIT}?step=review`);
    await t.reply(ME, { profile: profile({ signal: { ...NONE, status } }) });

    expect(all(t, '.step--done').some((step) => step.includes('Signal'))).toBe(ticked);
    expect(t.q('a[aria-label="Change signal"]')!.getAttribute('href')).toBe(PAGE);
  });
});

describe('What a profile shows of the signal', () => {
  const place = { city: 'Sfax', country: 'TN' };
  const signal: Signal = {
    status: 'abroad',
    play_areas: ['city', 'europe'],
    available_from: '2099-01-01',
    open_to_trials: true,
  };

  it('names the places and the month', () => {
    expect(signalRows(signal, place)).toEqual([
      { label: 'Can play in', value: 'Sfax, Europe' },
      { label: 'Available from', value: 'January 2099' },
    ]);
  });

  it('shows neither for "Not right now", and never a passed month', () => {
    expect(signalRows({ ...signal, status: 'not' }, place)).toEqual([]);
    expect(signalRows({ ...signal, available_from: '2001-01-01' }, place)).toEqual([
      { label: 'Can play in', value: 'Sfax, Europe' },
    ]);
  });

  it.each([
    ['FR', 'europe'],
    ['QA', 'gulf'],
  ] as const)('offers the region of %s only once', (country, area) => {
    const values = areaChoices({ city: null, country }).map((choice) => choice.value);

    expect(values).toEqual(['country', 'europe', 'gulf']);
    expect(ownRegion(['region', area], country)).toEqual([area]);
  });

  it('offers only Europe and Gulf to a player with no city or country', () => {
    expect(areaChoices({ city: null, country: null }).map((choice) => choice.label)).toEqual([
      'Europe',
      'Gulf',
    ]);
    expect(statusChoices(null)[1].line).toContain('outside your country too');
  });

  it('writes "the" before exactly the countries that take it', () => {
    const written = (code: string) => areaChoices({ city: null, country: code })[0].label;
    const withThe = COUNTRIES.filter(([code]) => written(code).startsWith('Anywhere in the '));

    expect(withThe.map(([, name]) => name).sort()).toEqual(
      [
        'Åland Islands',
        'Bahamas',
        'British Virgin Islands',
        'Cayman Islands',
        'Central African Republic',
        'Cocos (Keeling) Islands',
        'Comoros',
        'Congo',
        'Cook Islands',
        'DR Congo',
        'Dominican Republic',
        'Falkland Islands',
        'Faroe Islands',
        'Gambia',
        'Isle of Man',
        'Maldives',
        'Marshall Islands',
        'Netherlands',
        'Northern Mariana Islands',
        'Philippines',
        'Pitcairn Islands',
        'Seychelles',
        'Solomon Islands',
        'Turks and Caicos Islands',
        'U.S. Virgin Islands',
        'United Arab Emirates',
        'United Kingdom',
        'United States',
      ].sort(),
    );
    expect(written('AE')).toBe('Anywhere in the United Arab Emirates');
    expect(written('TN')).toBe('Anywhere in Tunisia');
    expect(statusChoices('NL')[1].line).toContain('outside the Netherlands too');
  });

  it('says on the third card that new requests stop', () => {
    expect(statusChoices('TN')[2].line).toBe(
      'Keep my profile visible, but no new requests for now.',
    );
  });

  it('turns months into words and back', () => {
    expect(monthText('2027-01-01')).toBe('January 2027');
    expect(monthValue('December 2027')).toBe('2027-12');
    expect(monthValue('')).toBeNull();
    for (const wrong of ['2027-01', 'Janu 2027', 'January', 'January 27']) {
      expect(monthValue(wrong)).toBeUndefined();
    }
    const today = new Date(2030, 5, 15);
    expect(monthPassed('2030-05-01', today)).toBe(true);
    expect(monthPassed('2030-06-01', today)).toBe(false);
  });
});
