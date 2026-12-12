import { Router } from '@angular/router';
import { Account, AuthSession } from '../auth/auth-session';

/**
 * A profile is also open to visitors, so an ended session is not answered with
 * 401 but with "not found". Ask who is signed in, so it is not mistaken for that.
 */
export async function checkSession(session: AuthSession, router: Router): Promise<void> {
  if (!session.signedIn()) return;
  const returnUrl = router.url.split('#')[0];
  if ((await session.refresh()) && !session.signedIn()) {
    await router.navigate(['/login'], { queryParams: { returnUrl, expired: 1 } });
  }
}

/** The same people the API lets search (backend/app/talents/access.py). */
export const canDiscover = (user: Account | null): boolean =>
  user?.role === 'admin' ||
  (user?.role === 'scout' && user.email_verified && user.scout_verified);

/** The same people the API lets send a contact request: never an admin. */
export const canRequest = (user: Account | null): boolean =>
  user?.role === 'scout' && canDiscover(user);

/** A reason for which the API holds a scout back (backend/app/talents/access.py). */
export const unconfirmedScout = (user: Account | null): boolean =>
  user?.role === 'scout' && !user.email_verified;

/** The other one: the email is confirmed, but MetrikXI has not verified the scout. */
export const waitingScout = (user: Account | null): boolean =>
  user?.role === 'scout' && user.email_verified && !user.scout_verified;
