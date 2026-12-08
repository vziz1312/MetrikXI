/**
 * What the editor's boxes hold, and what has to be sent to the API for one step.
 * Only what changed is sent. No Angular in here.
 */
import { SKILLS, Skill } from '../talent-labels';
import { OwnProfile, ProfilePatch, StrongFoot } from '../talent-types';

export type StepKey = 'basics' | 'position' | 'skills' | 'highlights' | 'signal' | 'review';

export const STEPS: readonly (readonly [key: StepKey, label: string])[] = [
  ['basics', 'Basics'],
  ['position', 'Position'],
  ['skills', 'Skills'],
  ['highlights', 'Highlights'],
  ['signal', 'Signal'],
  ['review', 'Review'],
];

type TextField = 'display_name' | 'city' | 'country' | 'bio' | 'current_club';
type NumberField = 'height_cm' | Skill;

export type Draft = Record<TextField | NumberField, string> & {
  position: string | null;
  /** The editor offers one second position. The API holds up to three. */
  second: string | null;
  strong_foot: StrongFoot | null;
  /** Always three boxes. */
  clips: string[];
};

const FIELDS: Record<StepKey, (TextField | NumberField)[]> = {
  basics: ['display_name', 'city', 'country', 'bio'],
  position: ['height_cm', 'current_club'],
  skills: [...SKILLS],
  highlights: [],
  signal: [], // its own page saves it
  review: [],
};

/** Which step a field is on, for "fill in the missing details". */
export const FIELD_STEP: Record<string, StepKey> = {
  display_name: 'basics',
  city: 'basics',
  country: 'basics',
  position: 'position',
  strong_foot: 'position',
};

export const FIELD_NAMES: Record<string, string> = {
  display_name: 'Name',
  city: 'City',
  country: 'Country',
  position: 'Main position',
  strong_foot: 'Strong foot',
};

const isNumber = (field: string): boolean =>
  field === 'height_cm' || (SKILLS as readonly string[]).includes(field);

export function draftFrom(profile: OwnProfile | null): Draft {
  const text = (value: string | number | null | undefined) => (value ?? '').toString();
  return {
    display_name: text(profile?.display_name),
    city: text(profile?.city),
    country: text(profile?.country),
    bio: text(profile?.bio),
    current_club: text(profile?.current_club),
    height_cm: text(profile?.height_cm),
    pace: text(profile?.pace),
    dribbling: text(profile?.dribbling),
    passing: text(profile?.passing),
    finishing: text(profile?.finishing),
    physical: text(profile?.physical),
    position: profile?.position ?? null,
    second: profile?.secondary_positions[0] ?? null,
    strong_foot: profile?.strong_foot ?? null,
    clips: [0, 1, 2].map((slot) => profile?.clips[slot]?.url ?? ''),
  };
}

// Anything that is not a plain whole number is sent as -1, which the API refuses
// with its own sentence for that field. An empty box clears the field.
function toNumber(typed: string): number | null {
  const text = typed.trim();
  if (!text) return null;
  return /^\d{1,4}$/.test(text) ? Number(text) : -1;
}

/** The change one step makes to the profile. Empty when nothing was changed. */
export function patchFor(step: StepKey, draft: Draft, saved: OwnProfile | null): ProfilePatch {
  const before = draftFrom(saved);
  const patch: Record<string, unknown> = {};
  for (const field of FIELDS[step]) {
    if (draft[field].trim() === before[field]) continue;
    patch[field] = isNumber(field) ? toNumber(draft[field]) : draft[field].trim() || null;
  }
  if (step === 'position') {
    if (draft.position !== before.position) patch['position'] = draft.position;
    if (draft.strong_foot !== before.strong_foot) patch['strong_foot'] = draft.strong_foot;
    const others = saved?.secondary_positions ?? [];
    if (draft.second !== before.second) {
      patch['secondary_positions'] = draft.second ? [draft.second] : [];
    } else if (draft.position && others.includes(draft.position)) {
      // The new main position was one of the saved others: take it out of them.
      patch['secondary_positions'] = others.filter((code) => code !== draft.position);
    }
  }
  return patch as ProfilePatch;
}

/** The links to save, and which box each came from. null when nothing changed. */
export function clipChange(draft: Draft, saved: OwnProfile | null) {
  const filled = draft.clips
    .map((url, slot) => ({ url: url.trim(), slot }))
    .filter((box) => box.url);
  const urls = filled.map((box) => box.url);
  const before = saved?.clips.map((clip) => clip.url) ?? [];
  const same = urls.length === before.length && urls.every((url, i) => url === before[i]);
  return same ? null : { urls, slots: filled.map((box) => box.slot) };
}

/**
 * Whether a step shows a tick: it is saved, and valid. The API only saves valid
 * values, so what is stored is checked, and no box may hold an unsaved change.
 * Optional values may be empty, but a step with nothing saved has no tick.
 */
export function isDone(step: StepKey, draft: Draft, profile: OwnProfile | null): boolean {
  if (!profile) return false;
  if (Object.keys(patchFor(step, draft, profile)).length) return false;
  switch (step) {
    case 'basics':
      return !!(profile.display_name && profile.city && profile.country);
    case 'position':
      return !!(profile.position && profile.strong_foot);
    case 'skills':
      return SKILLS.some((skill) => profile[skill] !== null);
    case 'highlights':
      return profile.clips.length > 0 && !clipChange(draft, profile);
    case 'signal':
      return profile.signal.status !== null;
    case 'review':
      return profile.status === 'published';
  }
}
