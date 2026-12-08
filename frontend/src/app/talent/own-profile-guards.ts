import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { AuthSession, ME_TIMEOUT_MS } from '../auth/auth-session';
import { TalentApi } from './talent-api';

// As elsewhere, these only choose a page. The API is the lock.

/** "My profile": players only. A visitor is invited to sign up. */
export const myProfileGuard: CanActivateFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ensureLoaded();
  const role = session.user()?.role;
  if (role === 'player') return true;
  return router.createUrlTree([role === undefined ? '/register' : '/']);
};

/**
 * A player opening their own public address is taken to "My profile". The public
 * address would say "not found" for a draft, or with the public link off.
 */
export const ownAddressGuard: CanActivateFn = async (route) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  const api = inject(TalentApi);
  await session.ensureLoaded();
  if (session.user()?.role !== 'player') return true;
  const mine = await firstValueFrom(
    api.mine().pipe(
      timeout(ME_TIMEOUT_MS),
      catchError(() => of(null)),
    ),
  );
  const own = mine?.public_id.toLowerCase() === String(route.params['id']).toLowerCase();
  return own ? router.createUrlTree(['/open-talent/profile']) : true;
};
