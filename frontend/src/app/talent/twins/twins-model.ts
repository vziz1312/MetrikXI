/** What Talent twins says, worked out from the API's two answers. No Angular in here. */
import { STATUS_LABELS } from '../signal/signal-model';
import { POSITION_NAMES, SKILLS, footLabel, initials, shortCode } from '../talent-labels';
import { Clip, StrongFoot, TalentProfile, Twin, TwinFilters, TwinPage } from '../talent-types';
import { TwinRow, TwinsViewModel } from './twins-view';

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const foot = (value: StrongFoot) => footLabel(value).toLowerCase();

/** The circle of the ring, as the artboard draws it. */
const RING = 314;

export function playerCard(profile: TalentProfile): TwinsViewModel['player'] {
  const clips: Clip[] = profile.clips;
  const status = profile.signal.status;
  return {
    initials: initials(profile.display_name),
    name: profile.display_name,
    line: [
      POSITION_NAMES[profile.position] ?? profile.position,
      foot(profile.strong_foot),
      profile.age,
      profile.city,
    ].join(' · '),
    skills: SKILLS.map((skill) => ({ label: skill.toUpperCase(), value: profile[skill] })),
    chips: [
      // Only an open player's chip is filled, as drawn.
      ...(status ? [{ label: STATUS_LABELS[status], main: status !== 'not' }] : []),
      ...(clips.length
        ? [{ label: clips.length === 1 ? '1 clip' : `${clips.length} clips`, main: false }]
        : []),
    ],
  };
}

export function twinRow(twin: Twin): TwinRow {
  return {
    id: twin.public_id,
    initials: initials(twin.display_name),
    name: twin.display_name,
    line: [shortCode(twin.position), foot(twin.strong_foot), twin.age, twin.city].join(' · '),
    tags: [
      ...twin.shared_skills.map(capital),
      ...(twin.same_foot ? [footLabel(twin.strong_foot)] : []),
    ],
    compared:
      twin.skills_compared < SKILLS.length
        ? `Compared on ${twin.skills_compared} of ${SKILLS.length} skills`
        : '',
    similarity: twin.similarity,
  };
}

/** The summary card: how many twins, and the closest one's score in the ring. */
export function summaryOf(total: number, best: number | null): TwinsViewModel['summary'] {
  return {
    count: total === 1 ? '1 twin' : `${total} twins`,
    ring: best === null ? null : `${Math.round((RING * best) / 100)} ${RING}`,
    label: best === null ? 'No twins' : `${best} percent similar`,
  };
}

function nothingToShow(answer: TwinPage, filters: TwinFilters): string {
  if (answer.state === 'goalkeeper') {
    return 'Goalkeepers have no twins: the five skills say little about keeping.';
  }
  if (answer.state === 'not_enough_skills') {
    return 'Twins need at least 3 rated skills. This player has not rated enough yet.';
  }
  if (answer.total) return '';
  return filters.same_region || filters.age_near || filters.has_clip
    ? 'No twins with these filters. Turn one off to see more.'
    : 'No twins yet. No one in this position group is above 80% similar.';
}

/** `answer` is undefined while the twins are on their way, or could not be fetched. */
export function twinsModel(
  profile: TalentProfile,
  answer: TwinPage | undefined,
  filters: TwinFilters,
): TwinsViewModel {
  const ok = answer?.state === 'ok';
  const rows = answer?.items.map(twinRow) ?? [];
  return {
    player: playerCard(profile),
    summary: ok ? summaryOf(answer.total, rows[0]?.similarity ?? null) : null,
    // With nothing to look for, there is nothing to filter.
    filters: answer && !ok ? null : filters,
    rows,
    message: answer ? nothingToShow(answer, filters) : '',
    capped: answer && answer.total > rows.length ? `Showing the ${rows.length} closest.` : '',
  };
}
