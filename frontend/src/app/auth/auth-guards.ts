import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthSession } from './auth-session';

// These only decide which page to show. They are not the lock: the API checks
// the session and the role on every request.
// inject() works only before the first await, so everything is fetched first.

/** How long Log in and Sign up wait to learn whether someone is signed in. */
export const GUEST_PATIENCE_MS = 1500;

/** For pages that need a signed-in person. Others go to Log in and come back after. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ensureLoaded();
  return session.signedIn()
    ? true
    : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/**
 * For Log in and Sign up: someone already signed in has no use for them. A page
 * anyone may see must never hang on a slow API, so after a short wait it opens
 * for a visitor and the answer is picked up later.
 */
export const guestGuard: CanActivateFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await Promise.race([
    session.ensureLoaded(),
    new Promise((done) => setTimeout(done, GUEST_PATIENCE_MS)),
  ]);
  return session.signedIn() ? router.createUrlTree(['/']) : true;
};

/** A page for some roles only (a convenience: the API enforces the role). */
export function roleGuard(...roles: string[]): CanActivateFn {
  return async (_route, state) => {
    const session = inject(AuthSession);
    const router = inject(Router);
    await session.ensureLoaded();
    const role = session.user()?.role;
    if (role === undefined) {
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }
    return roles.includes(role) ? true : router.createUrlTree(['/']);
  };
}
