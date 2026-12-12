/**
 * How Open talent values are written on screen, and the small rules the owner
 * approved for them (design/APPROVED-DIFFERENCES.md). No Angular in here.
 */
import { Clip, OwnProfile, StrongFoot } from './talent-types';

export const POSITION_NAMES: Record<string, string> = {
  GK: 'Goalkeeper',
  CB: 'Centre-back',
  LB: 'Left-back',
  RB: 'Right-back',
  LWB: 'Left wing-back',
  RWB: 'Right wing-back',
  CDM: 'Defensive midfielder',
  CM: 'Central midfielder',
  CAM: 'Attacking midfielder',
  LM: 'Left midfielder',
  RM: 'Right midfielder',
  LW: 'Left winger',
  RW: 'Right winger',
  CF: 'Centre forward',
  ST: 'Striker',
};

/** The artboard writes DM and AM where the API says CDM and CAM. */
export const shortCode = (code: string): string =>
  code === 'CDM' ? 'DM' : code === 'CAM' ? 'AM' : code;

/** The spots drawn on TalentEdit's pitch, in its order: code, left %, top %. */
export const PITCH: readonly (readonly [code: string, left: number, top: number])[] = [
  ['GK', 50, 92],
  ['LB', 14, 72],
  ['CB', 38, 78],
  ['CB', 62, 78],
  ['RB', 86, 72],
  ['CDM', 50, 60],
  ['CM', 30, 46],
  ['CM', 70, 46],
  ['CAM', 50, 34],
  ['LW', 16, 22],
  ['ST', 50, 12],
  ['RW', 84, 22],
];

export const onPitch = (code: string): boolean => PITCH.some(([spot]) => spot === code);

const SECOND: Record<string, string[]> = {
  GK: [],
  CB: ['LB', 'RB', 'CDM'],
  LB: ['RB', 'CB', 'LW'],
  RB: ['LB', 'CB', 'RW'],
  CDM: ['CB', 'CM', 'CAM'],
  CM: ['CDM', 'CAM', 'CB'],
  CAM: ['CM', 'LW', 'ST'],
  LW: ['RW', 'CAM', 'ST'],
  RW: ['LW', 'CAM', 'ST'],
  ST: ['LW', 'RW', 'CAM'],
};

/**
 * The second positions offered for a main one. A saved choice that is not in the
 * list (set outside this editor) is offered too, so it can be seen and kept.
 */
export function secondChoices(main: string | null, chosen: string | null): string[] {
  const offered = (main && SECOND[main]) || [];
  return chosen && !offered.includes(chosen) ? [chosen, ...offered] : offered;
}

export const FEET: readonly (readonly [value: StrongFoot, label: string])[] = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['both', 'Both'],
];

export const footLabel = (foot: StrongFoot): string =>
  foot === 'both' ? 'Both feet' : foot === 'left' ? 'Left foot' : 'Right foot';

export const SKILLS = ['pace', 'dribbling', 'passing', 'finishing', 'physical'] as const;
export type Skill = (typeof SKILLS)[number];

/** "Profile complete": ten things, 10% each. */
export function completeness(profile: OwnProfile | null): number {
  if (!profile) return 0;
  const done = [
    profile.display_name,
    profile.city,
    profile.country,
    profile.position,
    profile.strong_foot,
    profile.height_cm,
    profile.current_club,
    SKILLS.every((skill) => profile[skill] !== null),
    profile.clips.length > 0,
    profile.bio,
  ];
  return done.filter(Boolean).length * 10;
}

/**
 * "É" as "E", as core/TalentInbox writes "ES" for "Étoile Sahel". Only Latin letters:
 * in other scripts a mark can be part of the letter.
 */
const withoutAccents = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC');

/** Up to two letters, as in the round badge. */
export function initials(name: string | null): string {
  const words = withoutAccents(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '?';
  const letters = (word: string, count: number) => Array.from(word).slice(0, count).join('');
  const picked =
    words.length > 1 ? letters(words[0], 1) + letters(words[1], 1) : letters(words[0], 2);
  return picked.toUpperCase();
}

/** The headline: the last word on its own line in coral, with a full stop. */
export function nameLines(name: string): { first: string; last: string } {
  const words = name.trim().split(/\s+/);
  const last = words.pop() ?? '';
  return { first: words.join(' '), last: /[.!?…]$/.test(last) ? last : `${last}.` };
}

// The same sites the API accepts (backend/app/talents/clips.py).
const CLIP_HOSTS: Record<string, string> = {
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'instagram.com': 'Instagram',
  'tiktok.com': 'TikTok',
  'vimeo.com': 'Vimeo',
};

/**
 * A clip is only ever linked if it is https on one of those sites, with no user
 * name and no port. The API checks this too; the page does not rely on it.
 */
export function safeClip(clip: Clip): { url: string; site: string } | null {
  let url: URL;
  try {
    url = new URL(clip.url);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  return Object.hasOwn(CLIP_HOSTS, host) ? { url: url.href, site: CLIP_HOSTS[host] } : null;
}
