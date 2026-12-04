import { Route, Routes } from '@angular/router';
import { NotFound } from './pages/not-found/not-found';
import { Placeholder } from './pages/placeholder/placeholder';

type Group = 'Pro database' | 'Open talent' | 'Account';

// One line per page that is not built yet. `data` is handed to the
// Placeholder component as its inputs.
function placeholder(path: string, heading: string, group: Group | '', intro: string): Route {
  return {
    path,
    component: Placeholder,
    title: `${heading} · MetrikXI`,
    data: { heading, group, intro },
  };
}

export const routes: Routes = [
  // Step 3 replaces this with the real Home page.
  {
    ...placeholder('', 'MetrikXI', '', 'Clarity for every scouting decision.'),
    pathMatch: 'full',
    title: 'MetrikXI',
  },

  placeholder('pro/players', 'Scout', 'Pro database', 'Search and filter players.'),
  placeholder('pro/players/:id', 'Player profile', 'Pro database', 'One player and their numbers.'),
  placeholder('pro/players/:id/similar', 'Orbit', 'Pro database', 'Players with similar numbers.'),
  placeholder('pro/compare', 'Face-off', 'Pro database', 'Compare players side by side.'),
  placeholder('pro/shortlists', 'Shadow XI', 'Pro database', 'Your recruitment targets.'),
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
