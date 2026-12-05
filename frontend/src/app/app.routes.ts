import { Route, Routes } from '@angular/router';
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
  placeholder('pro/reports', 'Reports', 'Pro database', 'Structured scouting reports.'),

  placeholder('open-talent', 'Talents', 'Open talent', 'Self-reported player profiles.'),
  placeholder(
    'open-talent/profile',
    'Join as player',
    'Open talent',
    'Build your own self-reported profile. Under-18 players need guardian approval.',
  ),

  placeholder('login', 'Log in', 'Account', 'Sign-in is coming later.'),
  placeholder('register', 'Sign up', 'Account', 'Registration is coming later.'),

  // `**` matches anything left over, so it must stay last.
  { path: '**', component: NotFound, title: 'Page not found · MetrikXI' },
];
