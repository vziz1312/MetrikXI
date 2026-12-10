import { CanMatchFn, Route, Routes } from '@angular/router';
import { guestGuard, roleGuard } from './auth/auth-guards';
import { designRoutes } from './design/design-routes';
import { FaceOff } from './pages/face-off/face-off';
import { Home } from './pages/home/home';
import { NotFound } from './pages/not-found/not-found';
import { Orbit } from './pages/orbit/orbit';
import { Placeholder } from './pages/placeholder/placeholder';
import { Player } from './pages/player/player';
import { Scout } from './pages/scout/scout';
import { ShadowXi } from './pages/shadow-xi/shadow-xi';
import { PUBLIC_PAGE, PageLayout } from './layout/page-layout';
import { myProfileGuard, ownAddressGuard } from './talent/own-profile-guards';
import { PUBLIC_ID } from './talent/public-address';
import { TalentGate } from './talent/talent-gate/talent-gate';

type Group = 'Pro database' | 'Open talent' | 'Account';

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
    title: 'Privacy and rules · MetrikXI',
    data: { layout: PUBLIC_PAGE },
  },

  { path: 'pro/players', component: Scout, title: 'Scout · MetrikXI' },
  { path: 'pro/players/:id', component: Player, title: 'Player profile · MetrikXI' },
  { path: 'pro/players/:id/similar', component: Orbit, title: 'Orbit · MetrikXI' },
  { path: 'pro/compare', component: FaceOff, title: 'Face-off · MetrikXI' },
  { path: 'pro/shortlists', component: ShadowXi, title: 'Shadow XI · MetrikXI' },
  {
    path: 'about-data',
    loadComponent: () => import('./pages/about-data/about-data').then((m) => m.AboutData),
    title: 'About this data · MetrikXI',
  },
  placeholder('pro/reports', 'Reports', 'Pro database', 'Structured scouting reports.'),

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
    component: TalentGate,
    title: 'Talent twins · MetrikXI',
    data: { heading: 'Talent twins', intro: 'Similar profiles.', layout: CANVAS },
    canMatch: [isProfile],
    canActivate: discoverer,
  },

  // Loaded when first needed: visitors who never sign in do not download them.
  // Someone already signed in has no use for Log in or Sign up: guestGuard sends them Home.
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
    title: 'Log in · MetrikXI',
    canActivate: [guestGuard],
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then((m) => m.Register),
    title: 'Sign up · MetrikXI',
    canActivate: [guestGuard],
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password').then((m) => m.ForgotPassword),
    title: 'Reset password · MetrikXI',
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./pages/reset-password/reset-password').then((m) => m.ResetPassword),
    title: 'New password · MetrikXI',
  },
  {
    path: 'verify-email',
    loadComponent: () => import('./pages/verify-email/verify-email').then((m) => m.VerifyEmail),
    title: 'Confirm your email · MetrikXI',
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
