import { TestBed } from '@angular/core/testing';
import { Account, AuthSession } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';

// Every person and ID here is invented.
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const PROFILE = `/api/talents/${ID}`;

type Opened = Awaited<ReturnType<typeof openPage>>;
const heading = (t: Opened) => t.q('h1')?.textContent?.trim();
const expired = (path: string) => `/login?returnUrl=${encodeURIComponent(path)}&expired=1`;

describe('A profile address', () => {
  it('shows Half-time while the profile is on its way', async () => {
    const t = await openPage(`/open-talent/${ID}`);

    expect(heading(t)).toBe('Half-time…');
    expect(t.q('[role="status"] .label')?.textContent).toBe('Loading');
    t.http.expectOne(PROFILE);
  });

  it('shows the page once the profile arrives', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, { public_id: ID });

    expect(heading(t)).toBe('Talent profile');
    expect(t.q('mx-matchday-card, mx-not-found')).toBeNull();
  });

  it('shows Offside when the API answers 404, and titles the tab so', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, { detail: 'Profile not found.' }, 404);

    expect(heading(t)).toBe('Offside.');
    expect(t.q('mx-matchday-card, mx-placeholder')).toBeNull();
    expect(t.router.url).toBe(`/open-talent/${ID}`);
    expect(document.title).toBe('Page not found · MetrikXI');
  });

  it.each([500, 503, 429])('shows the error card for %i, and can try again', async (status) => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, null, status);

    expect(heading(t)).toBe('Injury break.');
    expect(t.q('[role="alert"]')).not.toBeNull();

    t.q<HTMLButtonElement>('.retry')!.click();
    await t.refresh();
    expect(heading(t)).toBe('Half-time…');
    await t.reply(PROFILE, { public_id: ID });
    expect(heading(t)).toBe('Talent profile');
  });

  it('shows the error card when there is no connection', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    t.http.expectOne(PROFILE).error(new ProgressEvent('error'));
    await t.refresh();

    expect(heading(t)).toBe('Injury break.');
  });

  it('asks again when the address changes to another profile', async () => {
    const t = await openPage(`/open-talent/${ID}`);
    await t.reply(PROFILE, null, 404);

    await t.harness.navigateByUrl(`/open-talent/${OTHER}`);
    await t.refresh();
    await t.reply(`/api/talents/${OTHER}`, { public_id: OTHER });

    expect(heading(t)).toBe('Talent profile');
  });

  it('treats the twins address the same way', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    await t.reply(PROFILE, null, 404);
    await t.answerMe();
    await t.refresh();

    expect(heading(t)).toBe('Offside.');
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

  it('on the list goes to Log in with Final whistle', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await t.reply('/api/talents', null, 401);
    await t.until(expired('/open-talent'));

    expect(t.router.url).toBe(expired('/open-talent'));
    expect(t.q('[role="status"] .title')?.textContent).toBe('Final whistle.');
  });
});

describe('The Talents list', () => {
  it('shows Empty pitch when no profile comes back', async () => {
    const t = await openPage('/open-talent', SCOUT);
    expect(heading(t)).toBe('Half-time…');
    await t.reply('/api/talents', { items: [], has_next: false });

    expect(heading(t)).toBe('Empty pitch.');
    expect(t.q('.label')?.textContent).toBe('Empty search');
  });

  it('shows the page when there are profiles', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await t.reply('/api/talents', { items: [{ public_id: ID }], has_next: false });

    expect(heading(t)).toBe('Talents');
  });

  it('shows the error card when it cannot be loaded', async () => {
    const t = await openPage('/open-talent', SCOUT);
    await t.reply('/api/talents', null, 503);

    expect(heading(t)).toBe('Injury break.');
  });
});
