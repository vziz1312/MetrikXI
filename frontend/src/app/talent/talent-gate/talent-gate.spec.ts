import { Account } from '../../auth/auth-session';
import { openPage } from '../../auth/page-harness';

// Every person and ID here is invented. Talent twins is the one page still behind the gate.
const SCOUT: Account = { display_name: 'Sam Scout', role: 'scout', email_verified: true, scout_verified: true };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PROFILE = `/api/talents/${ID}`;

type Opened = Awaited<ReturnType<typeof openPage>>;
const heading = (t: Opened) => t.q('h1')?.textContent?.trim();

describe('Talent twins, not built yet', () => {
  it('shows Half-time, then the placeholder', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    expect(heading(t)).toBe('Half-time…');

    await t.reply(PROFILE, { public_id: ID });
    expect(heading(t)).toBe('Talent twins');
  });

  it('shows Offside when the API answers 404', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    await t.reply(PROFILE, null, 404);
    await t.answerMe();
    await t.refresh();

    expect(heading(t)).toBe('Offside.');
    expect(document.title).toBe('Page not found · MetrikXI');
  });

  it('shows the error card when it cannot be loaded', async () => {
    const t = await openPage(`/open-talent/${ID}/twins`, SCOUT);
    await t.reply(PROFILE, null, 503);

    expect(heading(t)).toBe('Injury break.');
  });
});
