import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { LINKS } from '../../layout/nav/header-view';
import { TalentProfile, Twin, TwinPage } from '../talent-types';

// Every person, ID and number here is invented.
const SCOUT: Account = {
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const ADMIN: Account = {
  display_name: 'Ada Admin',
  role: 'admin',
  email_verified: true,
  scout_verified: false,
};
const UNCONFIRMED: Account = { ...SCOUT, email_verified: false, scout_verified: false };
const WAITING: Account = { ...SCOUT, scout_verified: false };
const PLAYER: Account = {
  display_name: 'Ana Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
};
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const PROFILE = `/api/talents/${ID}`;
const TWINS = `${PROFILE}/twins`;

const AMINE: TalentProfile = {
  source: 'Self-reported',
  public_id: ID,
  display_name: 'Amine Invented',
  position: 'LW',
  secondary_positions: [],
  strong_foot: 'left',
  age: 19,
  city: 'Sfax',
  country: 'TN',
  current_club: null,
  height_cm: null,
  pace: 86,
  dribbling: 88,
  passing: 74,
  finishing: null,
  physical: 64,
  bio: null,
  signal: { status: 'trials', play_areas: [], available_from: null, open_to_trials: true },
  clips: [
    { url: 'https://youtu.be/abc123', platform: 'youtube' },
    { url: 'https://vimeo.com/9', platform: 'vimeo' },
  ],
};

const twin = (changes: Partial<Twin> = {}): Twin => ({
  public_id: OTHER,
  display_name: 'Yassine Invented',
  position: 'CAM',
  strong_foot: 'left',
  age: 21,
  city: 'Tunis',
  similarity: 93,
  skills_compared: 4,
  shared_skills: ['dribbling', 'pace'],
  same_foot: true,
  ...changes,
});

const found = (items: Twin[] = [twin()], changes: Partial<TwinPage> = {}): TwinPage => ({
  source: 'Self-reported',
  state: 'ok',
  total: items.length,
  items,
  ...changes,
});

type Opened = Awaited<ReturnType<typeof openPage>>;
const heading = (t: Opened) => t.q('h1')?.textContent?.trim();
const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
const all = (t: Opened, selector: string) => Array.from(t.page.querySelectorAll(selector), text);
const button = (t: Opened, name: string) =>
  Array.from(t.page.querySelectorAll('button')).find((b) => text(b) === name)!;

async function show(answer: TwinPage = found(), url = `/open-talent/${ID}/twins`, me = SCOUT) {
  const t = await openPage(url, me);
  await t.reply(PROFILE, AMINE);
  await t.reply(url.includes('?') ? TWINS + '?' + url.split('?')[1] : TWINS, answer);
  return t;
}

describe('Talent twins', () => {
  it.each([
    ['a scout', SCOUT],
    ['an admin', ADMIN],
  ])('shows %s the player and the twins, from the API', async (_who, me) => {
    const t = await show(found(), undefined, me);

    expect(heading(t)).toBe('Talent twins.');
    expect(document.title).toBe('Talent twins · MetrikXI');
    expect(text(t.q('.intro .eyebrow')!)).toBe('Scout view · self-rated skills');
    expect(text(t.q('.who h2')!)).toBe('Amine Invented');
    expect(text(t.q('.who__line')!)).toBe('Left winger · left foot · 19 · Sfax');
    expect(all(t, '.skill')).toEqual([
      'PACE86',
      'DRIBBLING88',
      'PASSING74',
      'FINISHINGUnknown',
      'PHYSICAL64',
    ]);
    expect(all(t, '.liked .chip')).toEqual(['Open to trials', '2 clips']);
    expect(text(t.q('.summary__count')!)).toBe('1 twin');
    expect(t.q('.summary svg')!.getAttribute('aria-label')).toBe('93 percent similar');

    expect(text(t.q('.twin h3')!)).toBe('Yassine Invented');
    expect(text(t.q('.twin__line')!)).toBe('AM · left foot · 21 · Tunis');
    expect(all(t, '.twin .chip')).toEqual(['Dribbling', 'Pace', 'Left foot']);
    expect(text(t.q('.twin__compared')!)).toBe('Compared on 4 of 5 skills');
    expect(text(t.q('.score__number')!)).toBe('93%');
    expect(t.q('.twin a')!.getAttribute('href')).toBe(`/open-talent/${OTHER}`);
  });

  it('says what the percentage is, and offers no Save', async () => {
    const t = await show();

    expect(t.page.textContent).toContain(
      "% similar shows how close two players' self-rated skills are.",
    );
    expect(all(t, 'button')).toEqual(['Any region', 'Same age ±2', 'Has clip']);
    for (const words of ['Save', 'Coach', 'Orbit', 'form', 'play like', 'You liked', 'His ']) {
      expect(t.page.textContent).not.toContain(words);
    }
  });

  it('says nothing about skills compared when all five were', async () => {
    const t = await show(found([twin({ skills_compared: 5 })]));

    expect(t.q('.twin__compared')).toBeNull();
  });

  it('counts every twin and says when only the closest are shown', async () => {
    const t = await show(found([twin()], { total: 14 }));

    expect(text(t.q('.summary__count')!)).toBe('14 twins');
    expect(t.page.textContent).toContain('Showing the 1 closest.');
  });

  it('filters with the chips, one request each, and keeps them in the address', async () => {
    const t = await show();

    button(t, 'Any region').click();
    await t.refresh();
    await t.reply(`${TWINS}?same_region=true`, found());
    expect(button(t, 'Same region').getAttribute('aria-pressed')).toBe('true');

    button(t, 'Has clip').click();
    await t.refresh();
    await t.reply(`${TWINS}?same_region=true&has_clip=true`, found([]));
    expect(t.router.url).toBe(`/open-talent/${ID}/twins?region=same&clip=yes`);
    expect(text(t.q('.message')!)).toBe('No twins with these filters. Turn one off to see more.');
    expect(text(t.q('.summary__count')!)).toBe('0 twins');

    button(t, 'Same region').click();
    await t.refresh();
    await t.reply(`${TWINS}?has_clip=true`, found());
    expect(button(t, 'Any region').getAttribute('aria-pressed')).toBe('false');
    await t.expectNoRequest(PROFILE); // the player is not fetched again
  });

  it('starts from the chips in the address', async () => {
    const t = await openPage(`/open-talent/${ID}/twins?age=near`, SCOUT);
    await t.reply(PROFILE, AMINE);
    await t.reply(`${TWINS}?age_near=true`, found());

    expect(button(t, 'Same age ±2').getAttribute('aria-pressed')).toBe('true');
  });

  it.each([
    [
      'no one is close enough',
      found([]),
      'No twins yet. No one in this position group is above 80% similar.',
    ],
    [
      'the player is a goalkeeper',
      found([], { state: 'goalkeeper' }),
      'Goalkeepers have no twins: the five skills say little about keeping.',
    ],
    [
      'too few skills are rated',
      found([], { state: 'not_enough_skills' }),
      'Twins need at least 3 rated skills. This player has not rated enough yet.',
    ],
  ])('says so when %s', async (_why, answer, message) => {
    const t = await show(answer);

    expect(text(t.q('.message')!)).toBe(message);
    expect(t.q('.twin')).toBeNull();
    // With no list to look for, there is no count and nothing to filter.
    expect(t.q('.summary') === null).toBe(answer.state !== 'ok');
    expect(t.q('.filters') === null).toBe(answer.state !== 'ok');
  });

  it('shows Half-time while it loads', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    expect(heading(t)).toBe('Half-time…');

    await t.reply(PROFILE, AMINE);
    expect(text(t.q('.twins')!)).toContain('Half-time…');
    await t.reply(TWINS, found());
    expect(t.page.textContent).not.toContain('Half-time…');
  });

  it('keeps the player and offers another try when the twins cannot be fetched', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    await t.reply(PROFILE, AMINE);
    await t.reply(TWINS, null, 503);

    expect(heading(t)).toBe('Talent twins.');
    expect(t.page.textContent).toContain('Injury break.');
    button(t, 'Try again').click();
    await t.refresh();
    await t.reply(TWINS, found());
    expect(t.q('.twin')).not.toBeNull();
  });

  it('shows Offside when the API answers 404', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    await t.reply(PROFILE, null, 404);
    await t.reply(TWINS, null, 404);
    await t.answerMe();
    await t.refresh();

    expect(heading(t)).toBe('Offside.');
    expect(document.title).toBe('Page not found · MetrikXI');
  });

  it.each([
    ['unconfirmed', UNCONFIRMED, 'Confirm your email.'],
    ['unverified', WAITING, 'Waiting for verification.'],
  ])('shows an %s scout their card, even if the profile opens', async (_who, me, title) => {
    const t = await openPage(`/open-talent/${ID}/twins`, me);
    await t.reply(PROFILE, AMINE); // its public link is on
    await t.reply(TWINS, null, 403);
    await t.answerMe();
    await t.refresh();

    expect(t.page.textContent).toContain(title);
    expect(t.q('.twins')).toBeNull();
  });

  it.each(['scout', 'guest'] as const)('is highlighted in the %s header', (who) => {
    const talents = LINKS[who].find((link) => link.path === '/open-talent')!;

    expect(talents.within!(`/open-talent/${ID}/twins`)).toBe(true);
    expect(talents.within!('/open-talent/profile/edit')).toBe(false);
  });
});

describe('The way to Talent twins, on a profile', () => {
  const link = (t: Opened) => t.q<HTMLAnchorElement>(`a[href="/open-talent/${ID}/twins"]`);

  async function profile(me: Account | null, changes: Partial<TalentProfile> = {}) {
    const t = await openPage(`/open-talent/${ID}`, me);
    await t.reply(PROFILE, { ...AMINE, ...changes });
    return t;
  }

  it.each([
    ['a verified scout', SCOUT],
    ['an admin', ADMIN],
  ])('is there for %s', async (_who, me) => {
    const t = await profile(me);

    expect(text(link(t)!)).toBe('Talent twins');
  });

  it.each([
    ['a visitor', null],
    ['a player', PLAYER],
    ['an unconfirmed scout', UNCONFIRMED],
    ['an unverified scout', WAITING],
  ])('is not there for %s', async (_who, me) => {
    const t = await profile(me);

    expect(link(t)).toBeNull();
  });

  it('is not there on a goalkeeper', async () => {
    const t = await profile(SCOUT, { position: 'GK' });

    expect(link(t)).toBeNull();
  });
});
