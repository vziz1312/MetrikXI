import { TestBed } from '@angular/core/testing';
import { Account, AuthSession } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';
import { canRequest } from '../session-check';
import { TalentProfile } from '../talent-types';

// Every person, ID and number here is invented.
const SCOUT: Account = {
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified: true,
  scout_verified: true,
};
const UNCONFIRMED: Account = { ...SCOUT, email_verified: false, scout_verified: false };
const WAITING: Account = { ...SCOUT, scout_verified: false }; // email confirmed, not verified
const PLAYER: Account = {
  display_name: 'Ana Invented',
  role: 'player',
  email_verified: true,
  scout_verified: false,
};
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const PROFILE = `/api/talents/${ID}`;

const ZIAD: TalentProfile = {
  source: 'Self-reported',
  public_id: ID,
  display_name: 'Ziad Invented',
  position: 'LW',
  secondary_positions: ['RW', 'CAM'],
  strong_foot: 'left',
  age: 22,
  city: 'Sfax',
  country: 'TN',
  current_club: 'Invented FC',
  height_cm: 178,
  pace: 86,
  dribbling: null,
  passing: 74,
  finishing: 71,
  physical: 63,
  bio: 'Left winger.\nLikes to cut inside.',
  signal: { status: 'trials', play_areas: [], available_from: null, open_to_trials: true },
  clips: [{ url: 'https://youtu.be/abc123', platform: 'youtube' }],
};

type Opened = Awaited<ReturnType<typeof openPage>>;
const heading = (t: Opened) => t.q('h1')?.textContent?.trim();
const expired = (path: string) => `/login?returnUrl=${encodeURIComponent(path)}&expired=1`;
const ASKED =
  'Request received. Email is not switched on yet, so no link was sent to your inbox.';
const all = (t: Opened, selector: string) =>
  Array.from(t.page.querySelectorAll(selector), (e) => e.textContent!.replace(/\s+/g, ' ').trim());

async function show(profile: Partial<TalentProfile> = {}, me: Account | null = null) {
  const t = await openPage(`/open-talent/${ID}`, me);
  await t.reply(PROFILE, { ...ZIAD, ...profile });
  return t;
}

describe('Someone else’s profile', () => {
  it.each([
    ['a visitor with a shared link', null],
    ['a scout', SCOUT],
  ])('is shown to %s as the artboard draws it, from the API', async (_who, me) => {
    const t = await show({}, me);

    expect(heading(t)).toBe('ZiadInvented.');
    expect(t.q('.eyebrow')?.textContent).toBe('Talent · self-reported');
    expect(all(t, '.chip')).toEqual([
      'Left winger',
      'Left foot',
      '22',
      '178 cm',
      'Sfax',
      'Invented FC',
    ]);
    expect(all(t, '.badge')).toEqual(['Open to trials']);
    expect(all(t, '.skill')).toEqual([
      'PACE86',
      'DRIBBLINGUnknown',
      'PASSING74',
      'FINISHING71',
      'PHYSICAL63',
    ]);
    expect(t.q('.note')?.textContent).toBe('Self-rated');
  });

  it('offers nothing that does not exist', async () => {
    const t = await show({}, SCOUT);

    const buttons = Array.from(t.page.querySelectorAll('button'), (b) => b.textContent!.trim());
    expect(buttons).toEqual(['Report profile']); // Save comes with the squad, not before
    for (const words of ['endorsed', 'Form guide', 'Coach']) {
      expect(t.page.textContent).not.toContain(words);
    }
  });

  it('offers "Request contact" to a verified scout, above Talent twins', async () => {
    const t = await show({}, SCOUT);

    const links = Array.from(t.page.querySelectorAll('a.request, a.twins'), (a) => [
      a.textContent!.trim(),
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Request contact', `/open-talent/${ID}/request`],
      ['Talent twins', `/open-talent/${ID}/twins`],
    ]);
  });

  it.each(['abroad', null] as const)(
    'offers "Request contact" when the signal is %s',
    async (status) => {
      const t = await show({ signal: { ...ZIAD.signal, status } }, SCOUT);

      expect(t.q('a.request')?.textContent?.trim()).toBe('Request contact');
    },
  );

  it('offers no "Request contact" for "Not right now", and keeps the badge', async () => {
    const t = await show(
      { signal: { ...ZIAD.signal, status: 'not', open_to_trials: false } },
      SCOUT,
    );

    expect(all(t, '.badge')).toEqual(['Not right now']);
    expect(t.q('a.request')).toBeNull();
    expect(t.page.textContent).not.toContain('Request contact');
    expect(t.q('a.twins')).not.toBeNull();
  });

  it.each([
    ['a visitor', null],
    ['an admin', { ...SCOUT, role: 'admin', scout_verified: false }],
    ['a scout waiting to be verified', WAITING],
    ['a scout with an unconfirmed email', UNCONFIRMED],
  ])('offers no "Request contact" to %s', async (_who, me) => {
    const t = await openPage(`/open-talent/${ID}`, me);
    await t.reply(PROFILE, ZIAD);

    expect(t.page.textContent).not.toContain('Request contact');
  });

  it('counts a player as someone who cannot send a request', () => {
    // A player's page waits for their own profile first, so the rule is asked directly.
    expect(canRequest(PLAYER)).toBe(false);
    expect(canRequest(SCOUT)).toBe(true);
  });

  it('has an About card with the country, other positions and the player’s words', async () => {
    const t = await show();

    expect(all(t, '.about__row')).toEqual([
      'CountryTunisia',
      'Also playsRight winger, Attacking midfielder',
    ]);
    expect(t.q('.about__text')?.textContent).toBe('Left winger.\nLikes to cut inside.');
  });

  it('shows markup in what the player wrote as plain text, never as HTML', async () => {
    const bio =
      '<img src=x onerror="alert(1)">\n<script>alert(2)</script> <b>bold</b> &amp; {{ 1 }}';
    const t = await show({ bio, display_name: '<i>Ziad</i>', current_club: '<a href="/x">FC</a>' });

    const about = t.q('.about__text')!;
    expect(about.textContent).toBe(bio);
    expect(about.children).toHaveLength(0);
    expect(t.page.querySelector('img, script, b, i, a[href="/x"]')).toBeNull();
  });

  it('leaves About’s text out when nothing was written', async () => {
    const t = await show({ bio: null, secondary_positions: [] });

    expect(t.q('.about__text')).toBeNull();
    expect(all(t, '.about__row')).toEqual(['CountryTunisia']);
  });

  it('links a clip only on a site the API allows', async () => {
    const t = await show({
      clips: [
        { url: 'https://youtu.be/abc123', platform: 'youtube' },
        { url: 'javascript:alert(1)', platform: 'youtube' },
        { url: 'https://evil.example/clip', platform: 'vimeo' },
      ],
    });

    const tiles = Array.from(t.page.querySelectorAll<HTMLAnchorElement>('a.tile'));
    expect(tiles.map((a) => a.getAttribute('href'))).toEqual(['https://youtu.be/abc123']);
    expect(tiles[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('asks again when the address changes to another profile', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, null, 404);

    await t.harness.navigateByUrl(`/open-talent/${OTHER}`);
    await t.refresh();
    await t.reply(`/api/talents/${OTHER}`, { ...ZIAD, public_id: OTHER });

    expect(heading(t)).toBe('ZiadInvented.');
  });
});

describe('A profile address that cannot be shown', () => {
  it('shows Half-time while the profile is on its way', async () => {
    const t = await openPage(`/open-talent/${ID}`);

    expect(heading(t)).toBe('Half-time…');
    t.http.expectOne(PROFILE);
  });

  it('shows Offside when the API answers 404, and titles the tab so', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, { detail: 'Profile not found.' }, 404);

    expect(heading(t)).toBe('Offside.');
    expect(t.q('mx-matchday-card, mx-profile-view, mx-confirm-email')).toBeNull();
    expect(t.router.url).toBe(`/open-talent/${ID}`);
    expect(document.title).toBe('Page not found · MetrikXI');
  });

  it.each([500, 503, 429])('shows the error card for %i, and can try again', async (status) => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, null, status);
    expect(heading(t)).toBe('Injury break.');

    t.q<HTMLButtonElement>('.retry')!.click();
    await t.refresh();
    await t.reply(PROFILE, ZIAD);
    expect(heading(t)).toBe('ZiadInvented.');
  });

  it('takes a player to My profile when the address is their own', async () => {
    const opening = openPage(`/open-talent/${ID}`, PLAYER);
    // The guard asks for their own profile before the page opens.
    const settle = () => new Promise((done) => setTimeout(done, 20));
    await settle();
    const { HttpTestingController } = await import('@angular/common/http/testing');
    const http = TestBed.inject(HttpTestingController);
    http.match('/api/auth/me').forEach((request) => request.flush(PLAYER));
    await settle();
    http.expectOne('/api/talents/me').flush({ profile: { public_id: ID } });
    const t = await opening;
    await t.until('/open-talent/profile');

    expect(t.router.url).toBe('/open-talent/profile');
    http.expectNone(PROFILE);
  });
});

describe('A scout who has not confirmed their email', () => {
  async function onProfile() {
    const t = await openPage(`/open-talent/${ID}`, UNCONFIRMED);
    const asking = TestBed.inject(AuthSession).ensureLoaded();
    await t.answerMe();
    await asking;
    return t;
  }

  it('is told so, with a way to get the link, where a visitor would see Offside', async () => {
    const t = await onProfile();
    await t.reply(PROFILE, null, 404);
    await t.reply('/api/auth/me', UNCONFIRMED);

    expect(heading(t)).toBe('Confirm your email.');
    t.q<HTMLButtonElement>('.send')!.click();
    await t.refresh();
    await t.reply('/api/auth/email-verification/request', { message: ASKED }, 202);
    expect(t.q('.reply')?.textContent).toBe(ASKED);
  });

  it('still sees a profile whose public link is on', async () => {
    const t = await onProfile();
    await t.reply(PROFILE, ZIAD);

    expect(heading(t)).toBe('ZiadInvented.');
  });
});

describe('A scout whom MetrikXI has not verified yet', () => {
  async function onProfile(id = ID) {
    const t = await openPage(`/open-talent/${id}`, WAITING);
    const asking = TestBed.inject(AuthSession).ensureLoaded();
    await t.answerMe();
    await asking;
    return t;
  }

  // The API gives one and the same 404 for a hidden, a missing and an unpublished profile
  // (backend: test_an_unverified_scout_learns_nothing_about_which_profiles_exist). So
  // the page must show one and the same thing for all of them, and never "not found".
  it.each([
    ['a profile whose public link is off', ID],
    ['an address nobody has', OTHER],
    ['a profile that is not published', '3b241101-e2bb-4255-8caf-4136c566a962'],
  ])('sees the waiting card, not "not found", for %s', async (_what, id) => {
    const t = await onProfile(id);
    await t.reply(`/api/talents/${id}`, { detail: 'Profile not found.' }, 404);
    await t.reply('/api/auth/me', WAITING);

    expect(heading(t)).toBe('Waiting for verification.');
    expect(t.q('mx-not-found')).toBeNull();
    expect(t.page.textContent).not.toMatch(/not found|no such|does not exist|private|hidden/i);
    expect(all(t, '.step__note')).toEqual(['Done', 'Done', 'Waiting']);
  });

  it('still sees a profile whose public link is on', async () => {
    const t = await onProfile();
    await t.reply(PROFILE, ZIAD);

    expect(heading(t)).toBe('ZiadInvented.');
  });

  it('sees the profile once MetrikXI has verified them', async () => {
    const t = await onProfile();
    await t.reply(PROFILE, null, 404);
    await t.reply('/api/auth/me', WAITING);
    t.q<HTMLButtonElement>('.button--outline')!.click();
    await t.refresh();
    await t.reply('/api/auth/me', SCOUT);
    await t.reply(PROFILE, ZIAD);

    expect(heading(t)).toBe('ZiadInvented.');
  });

  it('still gets "not found" when it is a player, a visitor, or a verified scout', async () => {
    for (const me of [PLAYER, SCOUT, null]) {
      TestBed.resetTestingModule();
      const t = await openPage(`/open-talent/${ID}`, me);
      await t.reply(PROFILE, null, 404);
      if (me) await t.reply('/api/auth/me', me);
      expect(heading(t)).not.toBe('Waiting for verification.');
    }
  });
});

describe('An ended session', () => {
  // The header asks who is signed in on every page. This harness has no header.
  async function signedInOnProfile() {
    const t = await openPage(`/open-talent/${ID}`, SCOUT);
    const asking = TestBed.inject(AuthSession).ensureLoaded();
    await t.answerMe();
    await asking;
    return t;
  }

  it('is not mistaken for a missing profile', async () => {
    const t = await signedInOnProfile();
    await t.reply(PROFILE, null, 404); // the API sees a visitor by now
    await t.reply('/api/auth/me', null, 401);
    await t.until(expired(`/open-talent/${ID}`));

    expect(t.router.url).toBe(expired(`/open-talent/${ID}`));
    expect(t.q('mx-matchday-card .title')?.textContent).toBe('Final whistle.');
  });

  it('leaves Offside up when the person is still signed in', async () => {
    const t = await signedInOnProfile();
    await t.reply(PROFILE, null, 404);
    await t.reply('/api/auth/me', SCOUT);

    expect(heading(t)).toBe('Offside.');
    expect(t.router.url).toBe(`/open-talent/${ID}`);
  });
});
