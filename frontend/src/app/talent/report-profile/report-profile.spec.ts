import { TestBed } from '@angular/core/testing';
import { Account, AuthSession } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { TalentProfile } from '../talent-types';

// Every person, ID and number here is invented.
const PLAYER: Account = { display_name: 'Ana Invented', role: 'player', email_verified: true, scout_verified: false };
const UNCONFIRMED: Account = { ...PLAYER, email_verified: false };
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PROFILE = `/api/talents/${ID}`;
const REPORTS = `${PROFILE}/reports`;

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
  pace: null,
  dribbling: null,
  passing: null,
  finishing: null,
  physical: null,
  bio: null,
  signal: { status: null, play_areas: [], available_from: null, open_to_trials: false },
  clips: [],
};

type Opened = Awaited<ReturnType<typeof openPage>>;
const link = (t: Opened) => t.q<HTMLButtonElement>('mx-report-profile .open');
const errorText = (t: Opened) => t.q('mx-report-profile .error')?.textContent?.trim();

/** The profile as `me` sees it. A player's address guard asks for their own profile first. */
async function show(me: Account | null) {
  const t = await openPage(`/open-talent/${ID}`, me?.role === 'player' ? null : me);
  await t.reply(PROFILE, ZIAD);
  if (me) {
    const session = TestBed.inject(AuthSession);
    const asking = session.refresh();
    await t.reply('/api/auth/me', me);
    await asking;
  }
  return t;
}

async function press(t: Opened) {
  link(t)!.click();
  await t.answerMe();
  await t.refresh();
}

async function openForm(me: Account = PLAYER) {
  const t = await show(me);
  await press(t);
  return t;
}

describe('Report profile', () => {
  it.each([
    ['a player', PLAYER],
    ['a scout', SCOUT],
  ])('opens the form in place for %s', async (_who, me) => {
    const t = await openForm(me);

    expect(t.q('mx-report-profile h2')?.textContent).toBe('Report this profile');
    expect(t.page.textContent).toContain('The player is not told who reported.');
    expect(t.q('label[for="report-note"]')?.textContent).toBe('What is wrong?');
    expect(t.q('textarea')?.getAttribute('maxlength')).toBe('300');
  });

  it('shows no form and sends nothing until it is asked for', async () => {
    const t = await show(PLAYER);

    expect(link(t)?.textContent?.trim()).toBe('Report profile');
    expect(t.q('textarea')).toBeNull();
    await t.expectNoRequest(REPORTS);
  });

  it('sends a visitor to Log in, to come back to this profile', async () => {
    const t = await show(null);
    await press(t);
    await t.until(`/login?returnUrl=${encodeURIComponent(`/open-talent/${ID}`)}`);

    expect(t.router.url).toBe(`/login?returnUrl=${encodeURIComponent(`/open-talent/${ID}`)}`);
  });

  it('asks someone with an unconfirmed email to confirm it', async () => {
    const t = await openForm(UNCONFIRMED);

    expect(t.q('mx-confirm-email .title')?.textContent).toBe('Confirm your email.');
    expect(t.q('mx-confirm-email .line')?.textContent?.trim()).toBe(
      'Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can report a profile.',
    );
    expect(t.q('textarea')).toBeNull();
  });

  it('sends only the note, and says it was sent', async () => {
    const t = await openForm();
    await t.fill('textarea', 'Not this player.');
    await t.submit();
    const sent = await t.reply(REPORTS, { message: 'Report received.' }, 202);

    expect(sent.method).toBe('POST');
    expect(sent.body).toEqual({ note: 'Not this player.' });
    expect(t.q('.sent')?.textContent).toBe('Report sent. MetrikXI will review this profile.');
    expect(t.q('textarea')).toBeNull();
    expect(link(t)).toBeNull();
  });

  it('does not send an empty note', async () => {
    const t = await openForm();
    await t.fill('textarea', '   ');
    await t.submit();

    expect(errorText(t)).toBe('Say what is wrong.');
    await t.expectNoRequest(REPORTS);
  });

  it.each([
    [
      422,
      { detail: [{ loc: ['body', 'note'], msg: 'Do not use < or >.', code: 'html_characters' }] },
      'Do not use < or >.',
    ],
    [429, { detail: 'Too many attempts. Try again later.' }, 'Too many attempts. Try again later.'],
    [404, { detail: 'Profile not found.' }, 'This profile is no longer available.'],
    [500, null, 'Something went wrong. Try again.'],
  ])('keeps what was typed after a %i, and says why', async (status, body, message) => {
    const t = await openForm();
    await t.fill('textarea', 'Not this player.');
    await t.submit();
    await t.reply(REPORTS, body, status);

    expect(errorText(t)).toBe(message);
    expect(t.q<HTMLTextAreaElement>('textarea')!.value).toBe('Not this player.');
  });

  it('shows the email card when the API says the email is not confirmed', async () => {
    const t = await openForm();
    await t.fill('textarea', 'Not this player.');
    await t.submit();
    await t.reply(REPORTS, { detail: 'Confirm your email address first.' }, 403);

    expect(t.q('mx-confirm-email')).not.toBeNull();
  });

  it('forgets the note on Cancel', async () => {
    const t = await openForm();
    await t.fill('textarea', 'Not this player.');
    t.q<HTMLButtonElement>('.button--outline')!.click();
    await t.refresh();

    expect(t.q('textarea')).toBeNull();
    await press(t);
    expect(t.q<HTMLTextAreaElement>('textarea')!.value).toBe('');
  });
});
