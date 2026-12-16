import { CanMatchFn, Route, Routes } from '@angular/router';
import { guestGuard, roleGuard, talentsGuard } from './auth/auth-guards';
import { designRoutes } from './design/design-routes';
import { Home } from './pages/home/home';
import { NotFound } from './pages/not-found/not-found';
import { Placeholder } from './pages/placeholder/placeholder';
import { PUBLIC_PAGE, PageLayout } from './layout/page-layout';
import { myProfileGuard, ownAddressGuard } from './talent/own-profile-guards';
import { PUBLIC_ID } from './talent/public-address';

type Group = 'Open talent' | 'Account';

// One line per page that is not built yet. `data` is handed to the
// Placeholder component as its inputs.
function placeholder(path: string, heading: string, group: Group, intro: string): Route {
  return {
    path,
    component: Placeholder,
    title: `${heading} · MetrikXI`,
    data: { heading, group, intro },
  };
}

const CANVAS: PageLayout = { canvas: true };
// A signed-in person's own business: not listed by search engines.
const PRIVATE: PageLayout = { canvas: true, noindex: true };

// Anything else under /open-talent is a page of ours or nothing at all, so a word
// is never mistaken for a profile.
const isProfile: CanMatchFn = (_route, segments) => PUBLIC_ID.test(segments[1]?.path ?? '');

const player = [roleGuard('player')];
const discoverer = [roleGuard('scout', 'admin')]; // the same two roles the API lets search

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    component: Home,
    title: 'MetrikXI',
    data: { layout: PUBLIC_PAGE },
  },
  {
    path: 'how-it-works',
    loadComponent: () => import('./pages/how-it-works/how-it-works').then((m) => m.HowItWorks),
    title: 'How it works · MetrikXI',
    data: { layout: PUBLIC_PAGE },
  },
  {
    path: 'rules',
    loadComponent: () => import('./pages/rules/rules').then((m) => m.Rules),
    title: 'Rules · MetrikXI',
    data: { layout: PUBLIC_PAGE },
  },
  {
    path: 'talents',
    loadComponent: () => import('./pages/talents/talents').then((m) => m.Talents),
    title: 'Talents · MetrikXI',
    // Not listed by search engines. No footer, like Log in.
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
    canActivate: [talentsGuard],
  },
  {
    path: 'privacy',
    loadComponent: () => import('./pages/privacy/privacy').then((m) => m.Privacy),
    title: 'Privacy notice · MetrikXI',
    data: { layout: PUBLIC_PAGE },
  },

  // Open talent. Each placeholder is replaced by its artboard page in its own step.
  {
    path: 'open-talent',
    loadComponent: () => import('./talent/discover/discover').then((m) => m.Discover),
    title: 'Discover · MetrikXI',
    data: { layout: CANVAS },
    canActivate: discoverer,
  },
  {
    path: 'open-talent/profile',
    loadComponent: () => import('./talent/my-profile/my-profile').then((m) => m.MyProfile),
    title: 'My profile · MetrikXI',
    data: { layout: CANVAS },
    canActivate: [myProfileGuard],
  },
  {
    path: 'open-talent/profile/edit',
    loadComponent: () =>
      import('./talent/profile-editor/profile-editor').then((m) => m.ProfileEditor),
    title: 'Build your profile · MetrikXI',
    data: { layout: CANVAS },
    canActivate: player,
  },
  {
    path: 'open-talent/profile/quiz',
    loadComponent: () => import('./talent/quiz/quiz-page').then((m) => m.QuizPage),
    title: 'Pick your side · MetrikXI',
    data: { layout: CANVAS },
    canActivate: player,
  },
  {
    path: 'open-talent/profile/signal',
    loadComponent: () => import('./talent/signal/signal-page').then((m) => m.SignalPage),
    title: 'Your signal · MetrikXI',
    data: { layout: CANVAS },
    canActivate: player,
  },
  {
    path: 'open-talent/requests',
    loadComponent: () => import('./requests/inbox/inbox-page').then((m) => m.InboxPage),
    title: 'Scout requests · MetrikXI',
    data: { layout: PRIVATE },
    canActivate: player,
  },
  {
    path: 'open-talent/:id',
    loadComponent: () =>
      import('./talent/public-profile/public-profile').then((m) => m.PublicProfile),
    title: 'Talent profile · MetrikXI',
    data: { layout: CANVAS },
    canMatch: [isProfile],
    canActivate: [ownAddressGuard],
  },
  {
    path: 'open-talent/:id/twins',
    loadComponent: () => import('./talent/twins/twins-page').then((m) => m.TwinsPage),
    title: 'Talent twins · MetrikXI',
    data: { layout: CANVAS },
    canMatch: [isProfile],
    canActivate: discoverer,
  },
  {
    path: 'open-talent/:id/request',
    loadComponent: () => import('./requests/send/request-page').then((m) => m.RequestPage),
    title: 'Request contact · MetrikXI',
    data: { layout: PRIVATE },
    canMatch: [isProfile],
    canActivate: [roleGuard('scout')], // the unverified get a card that says why
  },

  // Loaded when first needed: visitors who never sign in do not download them.
  // Someone already signed in has no use for Log in or Sign up: guestGuard sends them Home.
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
    title: 'Log in · MetrikXI',
    // Not listed by search engines. No footer, as drawn.
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
    canActivate: [guestGuard],
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then((m) => m.Register),
    title: 'Sign up · MetrikXI',
    // Not listed by search engines. No footer, as drawn.
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
    canActivate: [guestGuard],
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password').then((m) => m.ForgotPassword),
    title: 'Reset password · MetrikXI',
    // Not listed by search engines: a link page, and its link holds a one-time token.
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./pages/reset-password/reset-password').then((m) => m.ResetPassword),
    title: 'New password · MetrikXI',
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
  },
  {
    path: 'verify-email',
    loadComponent: () => import('./pages/verify-email/verify-email').then((m) => m.VerifyEmail),
    title: 'Confirm your email · MetrikXI',
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
  },

  // Players and scouts only: an admin account is not deleted from the site.
  {
    path: 'scout/requests',
    loadComponent: () => import('./requests/sent/sent-page').then((m) => m.SentPage),
    title: 'Your requests · MetrikXI',
    data: { layout: PRIVATE },
    canActivate: [roleGuard('scout')], // the unverified get a card that says why
  },
  {
    path: 'scout/shadow-xi',
    loadComponent: () => import('./talent/shadow-xi/shadow-page').then((m) => m.ShadowPage),
    title: 'Shadow XI · MetrikXI',
    data: { layout: PRIVATE },
    canActivate: discoverer, // the unverified get a card that says why
  },
  {
    path: 'account',
    loadComponent: () => import('./pages/account/account').then((m) => m.AccountPage),
    title: 'Account · MetrikXI',
    data: { layout: PRIVATE },
    canActivate: [roleGuard('player', 'scout')],
  },

  // Only admins get in. The API checks the role too: this just spares others a dead end.
  {
    ...placeholder('admin', 'Admin', 'Account', 'Admin tools are coming later.'),
    canActivate: [roleGuard('admin')],
  },

  ...designRoutes, // empty except in the design build

  // `**` matches anything left over, so it must stay last.
  {
    path: '**',
    component: NotFound,
    title: 'Page not found · MetrikXI',
    data: { layout: { canvas: true, noindex: true } satisfies PageLayout },
  },
];
