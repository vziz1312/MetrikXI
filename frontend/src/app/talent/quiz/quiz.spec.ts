import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { OwnProfile, QuizAnswers } from '../talent-types';

// Every person and ID here is invented.
const PLAYER: Account = {
  display_name: 'Ana Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
};
const ME = '/api/talents/me';
const SAVE = '/api/talents/me/profile';
const QUIZ = '/api/talents/me/quiz';
const PAGE = '/open-talent/profile/quiz';
const EDIT = '/open-talent/profile/edit';
const POSITION = `${EDIT}?step=position`;

const profile = (changes: Partial<OwnProfile> = {}): OwnProfile => ({
  source: 'Self-reported',
  public_id: '0f8fad5b-d9cb-469f-a165-70867728950e',
  status: 'draft',
  display_name: 'Ziad H.',
  position: null,
  position_group: null,
  secondary_positions: [],
  strong_foot: null,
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
  signal: { status: null, play_areas: [], available_from: null, open_to_trials: false },
  clips: [],
  ...changes,
});

type Opened = Awaited<ReturnType<typeof openPage>>;

async function open(mine: OwnProfile | null = profile(), answers: QuizAnswers = {}) {
  const t = await openPage(PAGE, PLAYER);
  await t.until(PAGE);
  t.http.expectOne(ME).flush({ profile: mine });
  await t.reply(QUIZ, { answers });
  return t;
}

const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
const all = (t: Opened, selector: string) => Array.from(t.page.querySelectorAll(selector), text);
const button = (t: Opened, label: string) =>
  Array.from(t.page.querySelectorAll('button')).find((b) => text(b).startsWith(label))!;
const press = async (t: Opened, label: string) => {
  button(t, label).click();
  await t.refresh();
};

describe('Pick your side, not answered yet', () => {
  it('asks the one question, with nothing picked and no progress', async () => {
    const t = await open();

    expect(text(t.q('h1')!)).toBe('Where do you feel alive?');
    expect(all(t, '.choice__title')).toEqual([
      'In the box',
      'On the wing',
      'In the middle',
      'At the back',
    ]);
    expect(t.q('[aria-pressed="true"]')).toBeNull();
    expect(t.q('.progress')).toBeNull();
    expect(button(t, 'Save answer').disabled).toBe(true);
    expect(text(t.page)).toContain('help you fill in your position.');
    expect(text(t.page)).not.toMatch(/Next question|fill in your profile/);
  });

  it('picks one card at a time', async () => {
    const t = await open();

    await press(t, 'On the wing');
    await press(t, 'At the back');

    expect(all(t, '[aria-pressed="true"] .choice__title')).toEqual(['At the back']);
    expect(button(t, 'Save answer').disabled).toBe(false);
  });

  it('skips to the Position step, saving nothing', async () => {
    const t = await open();
    await press(t, 'On the wing');

    await press(t, 'Skip quiz');
    await t.until(POSITION);

    expect(t.router.url).toBe(POSITION);
    t.http.expectNone(QUIZ);
  });

  it('goes back to My profile', async () => {
    const t = await open();

    await press(t, 'Back');
    await t.until('/open-talent/profile');

    expect(t.router.url).toBe('/open-talent/profile');
  });

  it('saves the answer, and changes nothing on the profile', async () => {
    const t = await open();
    await press(t, 'On the wing');
    await press(t, 'Save answer');

    const sent = await t.reply(QUIZ, { answers: { alive: 'wing' } });

    expect(sent.method).toBe('PUT');
    expect(sent.body).toEqual({ answers: { alive: 'wing' } });
    expect(text(t.q('h1')!)).toBe('You picked on the wing.');
    expect(all(t, '.chip')).toEqual(['LW', 'RW']);
    t.http.expectNone(SAVE);
  });

  it.each([
    ['429', 429, 'Too many attempts. Try again later.'],
    ['500', 500, 'That did not work. Try again in a moment.'],
  ])('keeps the pick when saving fails with %s', async (_name, status, message) => {
    const t = await open();
    await press(t, 'In the box');
    await press(t, 'Save answer');

    await t.reply(QUIZ, { detail: 'No.' }, status);

    expect(text(t.q('.error')!)).toBe(message);
    expect(all(t, '[aria-pressed="true"] .choice__title')).toEqual(['In the box']);
  });

  it('offers to try again when it cannot load', async () => {
    const t = await openPage(PAGE, PLAYER);
    await t.until(PAGE);
    t.http.expectOne(QUIZ);
    await t.reply(ME, null, 500);

    expect(text(t.page)).toContain('Injury break.');
    expect(t.q('.choice')).toBeNull();
  });
});

describe('Pick your side, answered', () => {
  it.each([
    ['box', ['ST']],
    ['wing', ['LW', 'RW']],
    ['middle', ['CM', 'DM', 'AM']],
    ['back', ['CB', 'LB', 'RB']],
  ] as const)('suggests positions for "%s"', async (alive, chips) => {
    const t = await open(profile(), { alive });

    expect(all(t, '.chip')).toEqual(chips);
    expect(t.q('[aria-pressed="true"]')).toBeNull();
    expect(t.q('.choice')).toBeNull();
  });

  it('saves a tapped position and shows it on the Position step', async () => {
    const t = await open(profile(), { alive: 'middle' });

    await press(t, 'DM');
    const sent = await t.reply(SAVE, { profile: profile({ position: 'CDM' }) });
    await t.until(POSITION);

    expect(sent.method).toBe('PATCH');
    expect(sent.body).toEqual({ position: 'CDM' });
    expect(t.router.url).toBe(POSITION);
  });

  it('takes the new main position out of the others', async () => {
    const t = await open(profile({ position: 'ST', secondary_positions: ['LW', 'RW'] }), {
      alive: 'wing',
    });

    await press(t, 'LW');

    const sent = await t.reply(SAVE, { profile: profile({ position: 'LW' }) });
    expect(sent.body).toEqual({ position: 'LW', secondary_positions: ['RW'] });
  });

  it('starts a draft for a player with no profile', async () => {
    const t = await open(null, { alive: 'box' });

    await press(t, 'ST');

    const sent = await t.reply(SAVE, { profile: profile({ position: 'ST' }) });
    expect(sent.body).toEqual({ position: 'ST' });
  });

  it('sends nothing for the position already saved', async () => {
    const t = await open(profile({ position: 'ST' }), { alive: 'box' });

    expect(all(t, '.chip[aria-pressed="true"]')).toEqual(['ST']);
    await press(t, 'ST');
    await t.until(POSITION);

    t.http.expectNone(SAVE);
  });

  it('says what is saved, and warns when a change would be public', async () => {
    const t = await open(profile({ position: 'GK', status: 'published' }), { alive: 'back' });

    expect(all(t, '.hint')).toEqual([
      'Your profile says: Goalkeeper.',
      'Your profile is public, so a new position shows at once.',
    ]);
  });

  it('opens the question again with the saved answer picked', async () => {
    const t = await open(profile(), { alive: 'back' });

    await press(t, 'Change answer');

    expect(all(t, '[aria-pressed="true"] .choice__title')).toEqual(['At the back']);
    await press(t, 'In the box');
    await press(t, 'Save answer');
    await t.reply(QUIZ, { answers: { alive: 'box' } });
    expect(all(t, '.chip')).toEqual(['ST']);
  });

  it('goes to the Position step with "Not now"', async () => {
    const t = await open(profile(), { alive: 'wing' });

    await press(t, 'Not now');
    await t.until(POSITION);

    expect(t.router.url).toBe(POSITION);
    t.http.expectNone(SAVE);
  });
});

describe('The way to the quiz from the Position step', () => {
  async function openStep() {
    const t = await openPage(POSITION, PLAYER);
    await t.until(POSITION);
    await t.reply(ME, { profile: profile() });
    return t;
  }

  it('has a link to it', async () => {
    const t = await openStep();
    const link = t.q<HTMLAnchorElement>('.quiz-link')!;

    expect(text(link)).toBe('Not sure? Pick your side');
    link.click();
    await t.until(PAGE);

    expect(t.router.url).toBe(PAGE);
  });

  it('saves what was changed on the step before leaving it', async () => {
    const t = await openStep();
    await press(t, 'Left');

    t.q<HTMLAnchorElement>('.quiz-link')!.click();
    const sent = await t.reply(SAVE, { profile: profile({ strong_foot: 'left' }) });
    await t.until(PAGE);

    expect(sent.body).toEqual({ strong_foot: 'left' });
    expect(t.router.url).toBe(PAGE);
  });
});
