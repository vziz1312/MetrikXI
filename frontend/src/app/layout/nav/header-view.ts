/** What the header shows, and how it is worked out from who is signed in. */

import { Account } from '../../auth/auth-session';
import { isProfilePath } from '../../talent/public-address';
import { canDiscover } from '../../talent/session-check';
import { initials } from '../../talent/talent-labels';

export interface HeaderLink {
  label: string;
  path?: string;
  /** Other pages on which this link is highlighted too. */
  also?: string[];
  /** And on any page this says yes to, such as a profile. */
  within?: (path: string) => boolean;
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
  within?: (path: string) => boolean;
  /** Turn on in the step that builds the page. A link is not shown before that. */
  live: boolean;
  /** Only for who can search: a scout not yet verified has nothing to open there. */
  verified?: boolean;
}

const planned = (label: string, path: string): PlannedLink => ({ label, path, live: false });
const built = (label: string, path: string): PlannedLink => ({ label, path, live: true });
// The Talents list for a scout. A visitor's "Talents" opens the public explainer at
// /talents instead (it never calls the profiles API). Also highlighted on a profile,
// on its Talent twins and on a request to that player.
const talents = (label: string, path = '/open-talent'): PlannedLink => ({
  ...built(label, path),
  within: (current) => isProfilePath(current.replace(/\/(twins|request)$/, '')),
});

// Each role's links, in the artboards' order and words.
export const LINKS: Record<'guest' | Chip['tone'], PlannedLink[]> = {
  guest: [
    built('How it works', '/how-it-works'),
    talents('Talents', '/talents'),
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
    built('Requests', '/open-talent/requests'),
    planned('Challenges', '/challenges'),
    planned('Messages', '/messages'),
  ],
  scout: [
    talents('Discover'),
    built('Requests', '/scout/requests'),
    planned('Dashboard', '/scout/dashboard'),
    // Not in the admin's list: an admin reaches the page by its address.
    { ...built('Shadow XI', '/scout/shadow-xi'), verified: true },
    planned('Briefs', '/scout/briefs'),
    planned('Messages', '/messages'),
  ],
  admin: [
    planned('Moderation', '/admin'),
    planned('Scouts', '/admin/scouts'),
    planned('Reports', '/admin/reports'),
  ],
};

const shown = (links: PlannedLink[], user: Account | null): HeaderLink[] =>
  links
    .filter((link) => link.live && (!link.verified || canDiscover(user)))
    .map(({ label, path, also, within }) => ({ label, path, also, within }));

/** The chip as drawn: a player's initials and first name; a scout's "SC"; the admin's "AD". */
export function chipFor(user: Account): Chip {
  const words = user.display_name.trim().split(/\s+/);
  if (user.role === 'admin') return { initials: 'AD', label: 'Admin', tone: 'admin' };
  if (user.role === 'scout') {
    return { initials: 'SC', label: `${words[0]} · Scout`, tone: 'scout' };
  }
  return { initials: initials(user.display_name), label: words[0], tone: 'player' };
}

export function headerFor(ready: boolean, user: Account | null): HeaderView {
  if (!ready) return { links: [], account: null };
  if (!user) return { links: shown(LINKS.guest, null), account: 'guest' };
  const account = chipFor(user);
  return { links: shown(LINKS[account.tone], user), account };
}
