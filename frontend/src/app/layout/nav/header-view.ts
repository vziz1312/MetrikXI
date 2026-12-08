/** What the header shows, and how it is worked out from who is signed in. */

import { Account } from '../../auth/auth-session';

export interface HeaderLink {
  label: string;
  path?: string;
  /** Other pages on which this link is highlighted too. */
  also?: string[];
  /** Highlighted. Set by the design build only; the nav works it out from `path`. */
  current?: boolean;
}

export interface Chip {
  initials: string;
  label: string;
  tone: 'player' | 'scout' | 'admin';
}

export interface HeaderView {
  links: HeaderLink[];
  /** null while the API has not said who this is. */
  account: 'guest' | Chip | null;
  /** The small line in the artboards. Never set on the real site. */
  note?: string;
  /** The Notifications button. Hidden until notifications work. */
  bell?: boolean;
}

interface PlannedLink {
  label: string;
  path: string;
  also?: string[];
  /** Turn on in the step that builds the page. A link is not shown before that. */
  live: boolean;
}

const planned = (label: string, path: string): PlannedLink => ({ label, path, live: false });
const built = (label: string, path: string): PlannedLink => ({ label, path, live: true });

// Each role's links, in the artboards' order and words.
export const LINKS: Record<'guest' | Chip['tone'], PlannedLink[]> = {
  guest: [
    built('How it works', '/how-it-works'),
    planned('Talents', '/open-talent'),
    built('Rules', '/rules'),
  ],
  player: [
    planned('Dashboard', '/open-talent/dashboard'),
    {
      label: 'My profile',
      path: '/open-talent/profile',
      also: ['/open-talent/profile/edit'],
      live: true,
    },
    planned('Requests', '/open-talent/requests'),
    planned('Challenges', '/challenges'),
    planned('Messages', '/messages'),
  ],
  scout: [
    planned('Discover', '/open-talent'),
    planned('Dashboard', '/scout/dashboard'),
    planned('Shadow XI', '/scout/shadow-xi'),
    planned('Briefs', '/scout/briefs'),
    planned('Messages', '/messages'),
  ],
  admin: [
    planned('Moderation', '/admin'),
    planned('Scouts', '/admin/scouts'),
    planned('Reports', '/admin/reports'),
  ],
};

const shown = (links: PlannedLink[]): HeaderLink[] =>
  links.filter((link) => link.live).map(({ label, path, also }) => ({ label, path, also }));

/** The chip as drawn: a player's initials and first name; a scout's "SC"; the admin's "AD". */
export function chipFor(user: Account): Chip {
  const words = user.display_name.trim().split(/\s+/);
  // Array.from, so that a letter outside the basic alphabet is not cut in half.
  const letters = (word: string, count: number) => Array.from(word).slice(0, count).join('');
  if (user.role === 'admin') return { initials: 'AD', label: 'Admin', tone: 'admin' };
  if (user.role === 'scout') {
    return { initials: 'SC', label: `${words[0]} · Scout`, tone: 'scout' };
  }
  const initials =
    words.length > 1 ? letters(words[0], 1) + letters(words[1], 1) : letters(words[0], 2);
  return { initials: initials.toUpperCase(), label: words[0], tone: 'player' };
}

export function headerFor(ready: boolean, user: Account | null): HeaderView {
  if (!ready) return { links: [], account: null };
  if (!user) return { links: shown(LINKS.guest), account: 'guest' };
  const account = chipFor(user);
  return { links: shown(LINKS[account.tone]), account };
}
