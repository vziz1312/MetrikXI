import { Route, Routes } from '@angular/router';
import { guestGuard } from './auth/auth-guards';
import { FaceOff } from './pages/face-off/face-off';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { Home } from './pages/home/home';
import { Login } from './pages/login/login';
import { NotFound } from './pages/not-found/not-found';
import { Orbit } from './pages/orbit/orbit';
import { Placeholder } from './pages/placeholder/placeholder';
import { Player } from './pages/player/player';
import { Register } from './pages/register/register';
import { ResetPassword } from './pages/reset-password/reset-password';
import { Scout } from './pages/scout/scout';
import { ShadowXi } from './pages/shadow-xi/shadow-xi';
import { VerifyEmail } from './pages/verify-email/verify-email';

type Group = 'Pro database' | 'Open talent';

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
  placeholder('pro/reports', 'Reports', 'Pro database', 'Structured scouting reports.'),

  placeholder('open-talent', 'Talents', 'Open talent', 'Self-reported player profiles.'),
  placeholder(
    'open-talent/profile',
    'Join as player',
    'Open talent',
    'Build your own self-reported profile. Under-18 players need guardian approval.',
  ),

  // Someone already signed in has no use for Log in or Sign up: guestGuard sends them Home.
  { path: 'login', component: Login, title: 'Log in · MetrikXI', canActivate: [guestGuard] },
  { path: 'register', component: Register, title: 'Sign up · MetrikXI', canActivate: [guestGuard] },
  { path: 'forgot-password', component: ForgotPassword, title: 'Reset password · MetrikXI' },
  { path: 'reset-password', component: ResetPassword, title: 'New password · MetrikXI' },
  { path: 'verify-email', component: VerifyEmail, title: 'Confirm your email · MetrikXI' },

  // `**` matches anything left over, so it must stay last.
  { path: '**', component: NotFound, title: 'Page not found · MetrikXI' },
];
