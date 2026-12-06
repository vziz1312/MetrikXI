import { Route, Routes } from '@angular/router';
import { guestGuard, roleGuard } from './auth/auth-guards';
import { FaceOff } from './pages/face-off/face-off';
import { Home } from './pages/home/home';
import { NotFound } from './pages/not-found/not-found';
import { Orbit } from './pages/orbit/orbit';
import { Placeholder } from './pages/placeholder/placeholder';
import { Player } from './pages/player/player';
import { Scout } from './pages/scout/scout';
import { ShadowXi } from './pages/shadow-xi/shadow-xi';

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

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Home, title: 'MetrikXI' },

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

  placeholder('open-talent', 'Talents', 'Open talent', 'Self-reported player profiles.'),
  placeholder(
    'open-talent/profile',
    'Join as player',
    'Open talent',
    'Build your own self-reported profile. Under-18 players need guardian approval.',
  ),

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

  // `**` matches anything left over, so it must stay last.
  { path: '**', component: NotFound, title: 'Page not found · MetrikXI' },
];
