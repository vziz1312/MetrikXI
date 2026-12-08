import { COUNTRIES } from './countries';
import { ProfileViewModel } from './profile-view/profile-view';
import { STATUS_LABELS, signalRows } from './signal/signal-model';
import { POSITION_NAMES, SKILLS, footLabel, initials, nameLines, safeClip } from './talent-labels';
import { OwnProfile, TalentProfile } from './talent-types';

/**
 * What core/TalentProfile shows, from either answer: the player's own profile
 * (which may be a draft with gaps) or a published one as others get it.
 */
export function profileModel(profile: OwnProfile | TalentProfile): ProfileViewModel {
  const country = COUNTRIES.find(([code]) => code === profile.country)?.[1] ?? null;
  const clips = profile.clips.map(safeClip).filter((clip) => clip !== null);
  const draft = 'status' in profile && profile.status === 'draft';
  const second = profile.secondary_positions.map((code) => POSITION_NAMES[code] ?? code);
  const rows = [
    { label: 'Country', value: country },
    { label: 'Also plays', value: second.join(', ') },
    ...signalRows(profile.signal, profile),
  ].filter((row): row is { label: string; value: string } => !!row.value);

  return {
    eyebrow: 'Talent · self-reported',
    initials: initials(profile.display_name),
    name: profile.display_name ? nameLines(profile.display_name) : { first: '', last: 'No name.' },
    position: profile.position ? (POSITION_NAMES[profile.position] ?? profile.position) : null,
    facts: [
      profile.strong_foot ? footLabel(profile.strong_foot) : null,
      String(profile.age),
      profile.height_cm ? `${profile.height_cm} cm` : null,
      // The artboard draws one place. The country is used only when there is no city.
      profile.city ?? country,
      profile.current_club,
    ].filter((fact) => fact !== null),
    badges: [
      ...(draft ? [{ label: 'Draft: only you can see this' }] : []),
      ...(profile.signal.status
        ? [{ label: STATUS_LABELS[profile.signal.status], quiet: profile.signal.status === 'not' }]
        : []),
    ],
    clips: clips.map((clip, index) => ({
      url: clip.url,
      label: `${index ? `Clip ${index + 1}` : 'Main highlight clip'}, opens ${clip.site} in a new tab`,
    })),
    skills: SKILLS.map((skill) => ({ label: skill.toUpperCase(), value: profile[skill] })),
    skillsNote: 'Self-rated',
    about: rows.length || profile.bio ? { rows, text: profile.bio } : null,
  };
}
