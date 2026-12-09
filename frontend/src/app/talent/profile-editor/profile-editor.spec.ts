import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { OwnProfile } from '../talent-types';

// Every person and ID here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const ME = '/api/talents/me';
const SAVE = '/api/talents/me/profile';
const EDIT = '/open-talent/profile/edit';

const profile = (changes: Partial<OwnProfile> = {}): OwnProfile => ({
  source: 'Self-reported',
  public_id: ID,
  status: 'draft',
  display_name: 'Ziad H.',
  position: 'LW',
  position_group: 'Attack',
  secondary_positions: [],
  strong_foot: 'left',
  age: 19,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  height_cm: null,
  pace: 86,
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
  signal: { status: null, play_areas: [], available_from: null, open_to_trials: false },
  clips: [],
  ...changes,
});

type Opened = Awaited<ReturnType<typeof openPage>>;

async function open(url: string, mine: OwnProfile | null = profile()) {
  const t = await openPage(url, PLAYER);
  await t.until(url);
  await t.reply(ME, { profile: mine });
  return t;
}

const text = (t: Opened) => t.page.textContent!.replace(/\s+/g, ' ');
const button = (t: Opened, label: string) =>
  Array.from(t.page.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent!.trim() === label,
  )!;
const press = async (t: Opened, label: string) => {
  button(t, label).click();
  await t.refresh();
};
const refusal = (field: string, code: string, msg: string, more: object = {}) => ({
  detail: [{ loc: ['body', field], code, msg, type: 'value_error', ...more }],
});

describe('Editor', () => {
  it('starts at Basics, with the six drawn steps', async () => {
    const t = await open(EDIT, null);

    expect(text(t)).toContain('Build your profile · 1 of 6');
    expect(text(t)).toContain('0%');
    expect(t.q('a[href="/open-talent/profile/signal"]')!.textContent).toContain('Signal');
  });

  it('moves on without a request when nothing changed', async () => {
    const t = await open(EDIT);
    await press(t, 'Next: position');
    await t.until(`${EDIT}?step=position`);

    await t.expectNoRequest(SAVE);
    expect(t.q('h1')!.textContent).toContain('Where do you');
  });

  it('saves only what changed, then moves on', async () => {
    const t = await open(EDIT);
    await t.fill('#city', 'Tunis');
    await press(t, 'Next: position');
    const request = await t.reply(SAVE, { profile: profile({ city: 'Tunis' }) });
    await t.until(`${EDIT}?step=position`);

    expect(request.body).toEqual({ city: 'Tunis' });
    expect(t.router.url).toBe(`${EDIT}?step=position`);
  });

  it('keeps the step and puts the API message by its field', async () => {
    const t = await open(EDIT);
    await t.fill('#display_name', 'call 20 123 456');
    await press(t, 'Next: position');
    await t.reply(SAVE, refusal('display_name', 'contact_details', 'No contact details.'), 422);

    expect(t.router.url).toBe(EDIT);
    expect(t.q('#display_name')!.getAttribute('aria-invalid')).toBe('true');
    expect(t.q('#display_name')!.parentElement!.textContent).toContain('No contact details.');
  });

  it('sends AM as CAM', async () => {
    const t = await open(`${EDIT}?step=position`);
    t.q<HTMLButtonElement>('.spot[aria-label="Attacking midfielder"]')!.click();
    await t.refresh();
    await press(t, 'Next: skills');
    const request = await t.reply(SAVE, { profile: profile({ position: 'CAM' }) });

    expect(request.body).toEqual({ position: 'CAM' });
  });

  it('puts a refused clip link by the box it came from', async () => {
    const t = await open(`${EDIT}?step=highlights`);
    await t.fill('#clip2', 'https://example.com/x');
    await press(t, 'Next: signal');
    await t.reply(
      '/api/talents/me/clips',
      { detail: [{ loc: ['body', 'urls', 0], code: 'site_not_allowed', msg: 'Not that site.' }] },
      422,
    );

    expect(t.q('#clip2')!.parentElement!.textContent).toContain('Not that site.');
    expect(t.q('#clip0')!.parentElement!.textContent).not.toContain('Not that site.');
  });
});

describe('Editor: step ticks', () => {
  const ticked = (t: Opened) =>
    Array.from(t.page.querySelectorAll('.step--done'), (step) =>
      step.textContent!.replace('✓', '').trim(),
    );

  it('ticks Skills with one skill saved and the others empty', async () => {
    const t = await open(`${EDIT}?step=review`);

    expect(ticked(t)).toEqual(['Basics', 'Position', 'Skills']);
  });

  it('gives no tick to a step with nothing saved', async () => {
    const t = await open(`${EDIT}?step=review`, profile({ pace: null }));

    expect(ticked(t)).toEqual(['Basics', 'Position']);
  });
});

describe('Editor: Back on the first step', () => {
  async function back(mine: OwnProfile | null) {
    const t = await open(EDIT, mine);
    await press(t, 'Back');
    await t.until('/open-talent/profile');
    await t.reply(ME, { profile: mine });
    return t;
  }

  it('goes to My profile', async () => {
    const t = await back(profile());

    expect(t.router.url).toBe('/open-talent/profile');
    expect(t.q('h1')!.textContent).toContain('Ziad');
  });

  it('goes to "No profile yet" when nothing was ever saved, never a blank page', async () => {
    const t = await back(null);

    expect(t.q('h1')!.textContent).toContain('No profile');
    expect(text(t)).toContain('Build your profile');
  });
});

describe('Editor: publishing', () => {
  const REVIEW = `${EDIT}?step=review`;

  it.each([
    [true, 'Your profile is public.'],
    [false, 'Only signed-in scouts and MetrikXI admins can see your profile.'],
  ])('with the public link %s says "%s"', async (public_link, line) => {
    const t = await open(REVIEW, profile({ status: 'published', public_link }));

    const intro = t.q('.intro p')!.textContent!;
    expect(intro).toContain(line);
    expect(intro.includes('is public')).toBe(public_link);
  });

  it('shows height, club and about you, each with a Change link to its step', async () => {
    const mine = profile({ height_cm: 176, current_club: 'AS Invented', bio: 'Cuts inside.' });
    const t = await open(REVIEW, mine);

    for (const [label, value, step] of [
      ['height', '176 cm', 'position'],
      ['current club', 'AS Invented', 'position'],
      ['about you', 'Cuts inside.', 'basics'],
    ]) {
      const link = t.q(`a[aria-label="Change ${label}"]`)!;
      expect(link.parentElement!.textContent).toContain(value);
      expect(link.getAttribute('href')).toBe(`${EDIT}?step=${step}`);
    }
  });

  it('publishes and shows Goal!', async () => {
    const t = await open(REVIEW);
    await press(t, 'Publish profile');
    await t.reply('/api/talents/me/publish', { profile: profile({ status: 'published' }) });

    expect(text(t)).toContain('Goal!');
    expect(button(t, 'Unpublish')).toBeDefined();
  });

  it('shows every gate the API names, with links to the missing fields', async () => {
    const t = await open(REVIEW, profile({ city: null, missing: ['city'] }));
    await press(t, 'Publish profile');
    await t.reply(
      '/api/talents/me/publish',
      {
        detail: [
          { loc: ['body', 'email'], code: 'email_not_verified', msg: 'Verify your email.' },
          { loc: ['body', 'age'], code: 'not_adult', msg: 'Only 18 or over.' },
          { loc: ['body', 'profile'], code: 'missing_fields', msg: 'Fill in.', fields: ['city'] },
        ],
      },
      422,
    );

    expect(text(t)).toContain('Verify your email.');
    expect(text(t)).toContain('Only 18 or over.');
    expect(button(t, 'Send the link again')).toBeDefined();
    t.q<HTMLAnchorElement>('.chip--link')!.click();
    await t.until(`${EDIT}?step=basics`);
    expect(t.q('#city')!.parentElement!.textContent).toContain('Needed before you can publish.');
  });

  it('unpublishes', async () => {
    const t = await open(REVIEW, profile({ status: 'published' }));
    await press(t, 'Unpublish');
    await t.reply('/api/talents/me/unpublish', { profile: profile() });

    expect(button(t, 'Publish profile')).toBeDefined();
  });

  it('turns the public link off, and shows only what was saved', async () => {
    const t = await open(REVIEW);
    const box = () => t.q<HTMLInputElement>('#public_link')!;
    expect(text(t)).not.toMatch(/verified/i);

    box().click();
    await t.refresh();
    const request = await t.reply(SAVE, { profile: profile({ public_link: false }) });
    expect(request.body).toEqual({ public_link: false });
    expect(box().checked).toBe(false);

    box().click();
    await t.refresh();
    await t.reply(SAVE, null, 503);
    expect(box().checked).toBe(false);
    expect(text(t)).toContain('That did not work.');
  });

  it('says how long to wait when there were too many attempts', async () => {
    const t = await open(REVIEW);
    await press(t, 'Publish profile');
    await t.reply('/api/talents/me/publish', null, 429, { 'Retry-After': '120' });

    expect(text(t)).toContain('Try again in 2 minutes.');
  });
});

describe('My profile', () => {
  const MINE = '/open-talent/profile';

  it('shows a draft from /talents/me, with Unknown for empty skills', async () => {
    const t = await open(MINE, profile({ public_link: false }));

    expect(text(t)).toContain('Draft: only you can see this');
    expect(text(t)).toContain('Talent · self-reported');
    expect(text(t)).toContain('Unknown');
    expect(text(t)).toContain('No clips yet');
    expect(text(t)).not.toMatch(/Request contact|Shadow XI|Form guide|Coach/);
  });

  it('opens clips in a new tab, and never an address from another site', async () => {
    const clips = [
      { url: 'https://youtu.be/1', platform: 'youtube' as const },
      { url: 'https://example.com/1', platform: 'youtube' as const },
    ];
    const t = await open(MINE, profile({ clips }));

    const links = t.page.querySelectorAll('a.tile');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('offers to build a profile when there is none', async () => {
    const t = await open(MINE, null);

    expect(t.q('h1')!.textContent).toContain('No profile');
  });

  it('sends a visitor to Sign up', async () => {
    const visitor = await openPage(MINE);
    await visitor.until('/register');
    expect(visitor.router.url).toBe('/register');
  });

  it('sends a scout home', async () => {
    const t = await openPage(MINE, SCOUT);
    await t.until('/');
    expect(t.router.url).toBe('/');
  });

  // The guard asks /talents/me before the page opens, so start from another page.
  async function visit(path: string) {
    const t = await openPage('/', PLAYER);
    const going = t.router.navigateByUrl(path);
    await t.answerMe();
    return { t, going };
  }

  it('is where a player lands on their own public address', async () => {
    const { t, going } = await visit(`/open-talent/${ID}`);
    await t.reply(ME, { profile: profile({ public_link: false }) });
    await going;
    await t.until(MINE);
    await t.reply(ME, { profile: profile({ public_link: false }) });

    expect(t.router.url).toBe(MINE);
    await t.expectNoRequest(`/api/talents/${ID}`);
  });

  it("leaves a player on someone else's address", async () => {
    const other = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const { t, going } = await visit(`/open-talent/${other}`);
    await t.reply(ME, { profile: profile() });
    await going;
    await t.refresh();

    expect(t.router.url).toBe(`/open-talent/${other}`);
    t.http.expectOne(`/api/talents/${other}`);
  });
});
