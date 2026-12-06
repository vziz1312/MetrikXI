import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthSession } from './auth-session';

/**
 * If the API says 401 to a call made as a signed-in person, the session has ended
 * (it was idle for a week, or a password reset ended it). Forget the person and
 * send them to Log in, then back to where they were. The /auth calls are left to
 * their own pages: a wrong password is also a 401.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(AuthSession);
  const router = inject(Router);

  return next(request).pipe(
    catchError((error: unknown) => {
      const ended =
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !request.url.startsWith('/api/auth/') &&
        session.signedIn();
      if (ended) {
        const returnUrl = router.url.split('#')[0];
        session.forget();
        void router.navigate(['/login'], { queryParams: { returnUrl, expired: 1 } });
      }
      return throwError(() => error);
    }),
  );
};
