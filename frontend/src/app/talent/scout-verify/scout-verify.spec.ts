import { Account } from '../../auth/auth-session';
import { VERIFICATION_ADDRESS } from '../../site-config';
import { unconfirmedScout, waitingScout } from '../session-check';
import { askLink } from './scout-verify';

const scout = (email_verified: boolean, scout_verified: boolean): Account => ({
  display_name: 'Sam Scout',
  role: 'scout',
  email_verified,
  scout_verified,
});

describe('askLink', () => {
  it('makes no link while there is no address', () => {
    expect(askLink('')).toBeNull();
    expect(askLink('   ')).toBeNull();
  });

  it('opens a ready-made email, and puts nothing about the person in it', () => {
    const link = askLink('verify@example.com')!;
    expect(link.startsWith('mailto:verify@example.com?subject=Scout%20verification&body=')).toBe(
      true,
    );
    const body = decodeURIComponent(link.split('&body=')[1]);
    for (const asked of ['My name:', 'The club, academy or agency', 'My role there:', 'A public page']) {
      expect(body).toContain(asked);
    }
    expect(body).not.toMatch(/under a day|hours|days/i);
  });

  it('has an address set, so the card has its link', () => {
    expect(VERIFICATION_ADDRESS).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });
});

describe('which scouts are held back, and why', () => {
  it.each([
    [scout(false, false), true, false],
    [scout(false, true), true, false],
    [scout(true, false), false, true],
    [scout(true, true), false, false],
    [{ ...scout(true, false), role: 'player' }, false, false],
    [{ ...scout(false, false), role: 'admin' }, false, false],
    [null, false, false],
  ])('%j', (user, unconfirmed, waiting) => {
    expect(unconfirmedScout(user)).toBe(unconfirmed);
    expect(waitingScout(user)).toBe(waiting);
  });
});
