import { HttpRequest } from '@angular/common/http';
import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { VERIFICATION_ADDRESS } from '../../site-config';
import { TalentCard } from '../talent-types';

// Every person, ID and number here is invented.
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const UNCONFIRMED: Account = { ...SCOUT, email_verified: false };
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const ADMIN: Account = { display_name: 'Alex Admin', role: 'admin', email_verified: false, scout_verified: false };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

const ZIAD: TalentCard = {
  source: 'Self-reported',
  public_id: ID,
  display_name: 'Ziad Invented',
  position: 'CAM',
  secondary_positions: [],
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  open_to_trials: true,
  has_clip: true,
};

type Opened = Awaited<ReturnType<typeof openPage>>;
const list = (request: HttpRequest<unknown>) => request.url === '/api/talents';
const settle = () => new Promise<void>((done) => setTimeout(done));

/** Answers the list request waiting now, and says what it asked for. */
async function answer(
  t: Opened,
  items: TalentCard[] | null = [ZIAD],
  { status = 200, has_next = false } = {},
) {
  await settle();
  const request = t.http.expectOne(list);
  request.flush(items && { items, has_next }, {
    status,
    statusText: status === 200 ? 'OK' : 'Error',
  });
  await t.refresh();
  return Object.fromEntries(
    request.request.params.keys().map((key) => [key, request.request.params.get(key)]),
  );
}

const ASKED =
  'Request received. Email is not switched on yet, so no link was sent to your inbox.';
const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => e.textContent!.replace(/\s+/g, ' ').trim());
const button = (t: Opened, label: string) =>
  Array.from(t.page.querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!;
const press = async (t: Opened, label: string) => {
  button(t, label).click();
  await t.refresh();
};
const type = async (t: Opened, name: string, value: string) => {
  const box = t.q<HTMLInputElement>(`[name="${name}"]`)!;
  box.value = value;
  box.dispatchEvent(new Event('change', { bubbles: true }));
  await t.refresh();
};

describe('Who gets the Talents list', () => {
  it('sends a visitor to Log in, to come back after', async () => {
    const t = await openPage('/open-talent');

    expect(t.router.url).toBe('/login?returnUrl=%2Fopen-talent');
    t.http.expectNone(list);
  });

  it('sends a player Home', async () => {
    const t = await openPage('/open-talent', PLAYER);

    expect(t.router.url).toBe('/');
    t.http.expectNone(list);
  });

  it.each([
    ['a scout', SCOUT],
    ['an admin', ADMIN],
  ])('shows it to %s', async (_who, me) => {
    const t = await openPage('/open-talent', me);
    await answer(t);

    expect(all(t, '.talent .name')).toEqual(['Ziad Invented']);
  });

  it('goes to Log in with Final whistle when the session has ended', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t, null, { status: 401 });
    const expired = '/login?returnUrl=%2Fopen-talent&expired=1';
    await t.until(expired);

    expect(t.router.url).toBe(expired);
    expect(t.q('[role="status"] .title')?.textContent).toBe('Final whistle.');
  });
});

describe('The cards', () => {
  it('show only what the API says, and open the profile', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);

    const card = t.q<HTMLAnchorElement>('a.talent')!;
    expect(card.getAttribute('href')).toBe(`/open-talent/${ID}`);
    expect(card.querySelector('.line')?.textContent).toBe('AM · left · 22 · Sfax');
    expect(all(t, '.talent .chip')).toEqual(['Trials']);
    expect(card.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Has a clip');
    expect(t.q('.fit, .talent--top')).toBeNull();
  });

  it('say so when there is no clip', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t, [{ ...ZIAD, has_clip: false, open_to_trials: false }]);

    expect(t.q('.clip--none')?.textContent).toBe('No clip yet');
    expect(t.q('.talent svg, .talent .chip')).toBeNull();
  });

  it('have no total, one sort and none of the features that do not exist', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);

    expect(t.q('.results__title')?.textContent).toBe('Talents that fit');
    expect(all(t, '.sorts .chip')).toEqual(['Newest']);
    expect(t.q('.top .label')?.textContent).toBe('Discover · self-reported');
    for (const words of [
      'Best fit',
      'Most viewed',
      'Coach',
      'Form logged',
      'Abroad',
      'radar',
      '%',
    ]) {
      expect(t.page.textContent).not.toContain(words);
    }
  });
});

describe('The match-day states of the list', () => {
  it('show beside the filters, which stay', async () => {
    const t = await openPage('/open-talent', SCOUT);
    expect(t.q('.results [role="status"] .title')?.textContent).toBe('Half-time…');
    expect(t.q('aside')).not.toBeNull();

    await answer(t, []);
    expect(t.q('.results .title')?.textContent).toBe('Empty pitch.');
    expect(t.q('aside')).not.toBeNull();
    expect(t.q('h1')?.textContent).toBe('Find your next one.');
  });

  it.each([503, 429])('offer another try after %i', async (status) => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t, null, { status });
    expect(t.q('[role="alert"] .title')?.textContent).toBe('Injury break.');

    await press(t, 'Try again');
    await answer(t);
    expect(all(t, '.talent .name')).toEqual(['Ziad Invented']);
  });
});

describe('Filtering', () => {
  it('asks with what the address says', async () => {
    const t = await openPage('/open-talent?position=LW&age_min=20&country=TN&page=2', SCOUT);

    expect(await answer(t)).toEqual({
      position: 'LW',
      age_min: '20',
      country: 'TN',
      page: '2',
    });
    expect(button(t, 'LW').getAttribute('aria-pressed')).toBe('true');
    expect(t.q<HTMLSelectElement>('select')!.value).toBe('TN');
  });

  it('puts each choice in the address and asks again', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);

    await press(t, 'LW');
    expect(await answer(t)).toEqual({ position: 'LW' });
    await press(t, 'Left');
    expect(await answer(t)).toEqual({ position: 'LW', foot: 'left' });
    await press(t, 'Video');
    expect(await answer(t)).toEqual({ position: 'LW', foot: 'left', has_clip: 'true' });
    // One position at a time; pressing the chosen one takes it off.
    await press(t, 'DM');
    expect((await answer(t))['position']).toBe('CDM');
    await press(t, 'DM');
    expect(await answer(t)).toEqual({ foot: 'left', has_clip: 'true' });
    expect(t.router.url).toBe('/open-talent?foot=left&has_clip=true');
  });

  it('filters on "Open to trials", and takes it off again', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);

    await press(t, 'Open to trials');
    expect(await answer(t)).toEqual({ open_to_trials: 'true' });
    expect(button(t, 'Open to trials').getAttribute('aria-pressed')).toBe('true');
    await press(t, 'Open to trials');
    expect(await answer(t)).toEqual({});
  });

  it('searches by name, city and country, and offers the whole region', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);
    expect(button(t, 'Whole region')).toBeUndefined();

    t.q<HTMLInputElement>('[name="q"]')!.value = 'ziad';
    await t.submit();
    expect(await answer(t)).toEqual({ q: 'ziad' });
    await type(t, 'city', 'Sfax');
    expect(await answer(t)).toEqual({ q: 'ziad', city: 'Sfax' });
    await type(t, 'country', 'TN');
    await answer(t);
    await press(t, 'Whole region');
    expect(await answer(t)).toEqual({ q: 'ziad', city: 'Sfax', country: 'TN', area: 'region' });
  });

  it('says why an age outside 18 to 60 is not used', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t);

    await type(t, 'age_min', '16');

    expect(t.q('#age-error')?.textContent).toBe('Ages go from 18 to 60.');
    t.http.match(list).forEach((request) => expect(request.request.params.keys()).toEqual([]));
  });

  it('turns pages with Previous and Next', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await answer(t, [ZIAD], { has_next: true });
    expect(button(t, 'Previous')).toBeUndefined();

    await press(t, 'Next');
    expect(await answer(t)).toEqual({ page: '2' });
    expect(t.q('.pager span')?.textContent).toBe('Page 2');
    expect(button(t, 'Next')).toBeUndefined();
    await press(t, 'Previous');
    expect(await answer(t)).toEqual({});
  });
});

describe('A scout who has not confirmed their email', () => {
  async function refused() {
    const t = await openPage('/open-talent', UNCONFIRMED);
    await answer(t, null, { status: 403 });
    await t.reply('/api/auth/me', UNCONFIRMED);
    return t;
  }

  it('is told why, and can have the link sent again', async () => {
    const t = await refused();
    expect(t.q('h1')?.textContent).toBe('Confirm your email.');
    expect(t.q('.line')?.textContent?.trim()).toBe(
      'Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Searching also needs MetrikXI to verify you.',
    );
    expect(t.q('aside, mx-discover-view')).toBeNull();

    await press(t, 'Ask for a new link');
    await t.reply('/api/auth/email-verification/request', { message: ASKED }, 202);
    expect(t.q('.reply')?.textContent).toBe(ASKED);
  });

  it('says so when it is still not confirmed', async () => {
    const t = await refused();

    await press(t, 'I’ve confirmed it');
    await t.reply('/api/auth/me', UNCONFIRMED);

    expect(t.q('.reply')?.textContent).toBe('Your email is not confirmed yet.');
  });

  it('gets the list once the address is confirmed', async () => {
    const t = await refused();

    await press(t, 'I’ve confirmed it');
    await t.reply('/api/auth/me', SCOUT);
    await answer(t);

    expect(all(t, '.talent .name')).toEqual(['Ziad Invented']);
  });
});

describe('A scout whom MetrikXI has not verified yet', () => {
  const WAITING: Account = { ...SCOUT, scout_verified: false };

  async function refused() {
    const t = await openPage('/open-talent', WAITING);
    await answer(t, null, { status: 403 });
    await t.reply('/api/auth/me', WAITING);
    return t;
  }

  it('sees a clear page where the list would be, with no promise about time', async () => {
    const t = await refused();

    expect(t.q('h1')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Waiting for verification.');
    expect(t.page.textContent).toContain('MetrikXI checks each scout by hand');
    expect(t.page.textContent).toContain('There is no set time for it.');
    expect(t.page.textContent).not.toMatch(/under a day|within|hours|days|VAR/i);
    expect(all(t, '.step__name')).toEqual([
      'Account created',
      'Email confirmed',
      'Review by MetrikXI',
    ]);
    expect(t.q('mx-discover-view')).toBeNull();
  });

  it('is not told to confirm an email it has already confirmed', async () => {
    const t = await refused();

    expect(t.page.textContent).not.toContain('Confirm your email');
  });

  it('says so when it is still not verified, and gets the list once it is', async () => {
    const t = await refused();

    await press(t, 'Check again');
    await t.reply('/api/auth/me', WAITING);
    expect(t.q('.reply')?.textContent).toBe('You are not verified yet.');

    await press(t, 'Check again');
    await t.reply('/api/auth/me', SCOUT);
    await answer(t);
    expect(all(t, '.talent .name')).toEqual(['Ziad Invented']);
  });

  it('has a link that opens an email to MetrikXI', async () => {
    const t = await refused();

    const link = t.q<HTMLAnchorElement>('a.button')!;
    expect(link.textContent?.trim()).toBe('Email MetrikXI');
    const [to, query] = link.getAttribute('href')!.split('?');
    expect(to).toBe(`mailto:${VERIFICATION_ADDRESS}`);
    expect(query).toMatch(/^subject=Scout%20verification&body=/);
    expect(t.page.textContent).not.toContain('not open yet');
  });

  it('is asked for the email first when both are missing', async () => {
    const t = await openPage('/open-talent', { ...UNCONFIRMED, scout_verified: false });
    await answer(t, null, { status: 403 });
    await t.reply('/api/auth/me', { ...UNCONFIRMED, scout_verified: false });

    expect(t.q('h1')?.textContent).toBe('Confirm your email.');
  });
});
