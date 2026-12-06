import { ActivatedRoute, Router } from '@angular/router';

// Tokens are 43 characters of A-Z, a-z, 0-9, "-" and "_". The bounds only reject nonsense.
const SHAPE = /^[A-Za-z0-9_-]{20,300}$/;

/**
 * Reads the one-time token from the address (/page#token=...) and then removes the
 * whole fragment from the address bar and the history entry, so the secret is not
 * left on screen, in a bookmark or in a screenshot. The fragment is never sent to
 * any server. Returns '' if there is no usable token.
 */
export function readLinkToken(route: ActivatedRoute, router: Router): string {
  const fragment = route.snapshot.fragment;
  if (fragment === null) return '';
  const token = new URLSearchParams(fragment).get('token') ?? '';
  void router.navigate([], {
    relativeTo: route,
    replaceUrl: true,
    queryParamsHandling: 'preserve',
  });
  return SHAPE.test(token) ? token : '';
}
