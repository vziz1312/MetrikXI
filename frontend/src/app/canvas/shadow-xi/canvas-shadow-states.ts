// The Shadow XI states no artboard draws, for the design build only: they are
// what the screenshots show (tools/screenshots.mjs). Every person and number here
// is invented, and adult.
import { Formation, PITCHES, Slot, slotLabel } from '../../talent/shadow-xi/pitch';
import { ShadowPlayer, ShadowViewModel } from '../../talent/shadow-xi/shadow-view';

const CAPTION = '% is the average of three self-rated skills for this position.';

const player = (name: string, line: string): ShadowPlayer => {
  const [first, last] = name.split(' ');
  return {
    id: name.toLowerCase().replace(' ', '-'),
    initials: first[0] + last[0],
    name: `${first} ${last[0]}.`,
    fullName: name,
    line,
  };
};

const SQUAD: Partial<Record<Slot, string>> = {
  GK: 'Malek Kamoun',
  LB: 'Nader Testani',
  LCB: 'Youssef Gharbi',
  CB: 'Skander Belaid',
  RCB: 'Hamza Zouari',
  RB: 'Bilel Mockri',
  LWB: 'Chaker Dummati',
  RWB: 'Wael Samplon',
  LCM: 'Rayen Mansour',
  CM: 'Omar Trabelsi',
  RCM: 'Fedi Brahmi',
  LM: 'Amine Triki',
  RM: 'Dali Fauxel',
  LW: 'Adem Demozi',
  RW: 'Jed Exemplo',
  ST: 'Khalil Notreal',
  LST: 'Moez Toumi',
  RST: 'Firas Jebali',
};

/** A pitch in this formation, with these slots left empty. */
const pitch = (formation: Formation, ...empty: Slot[]): ShadowViewModel['slots'] =>
  PITCHES[formation].map(([slot]) => ({
    slot,
    player: empty.includes(slot) ? null : player(SQUAD[slot]!, `${slotLabel(slot)} · 21 · Sfax`),
  }));

const SHORTLIST = [
  player('Karim Dridi', 'ST · 19 · Gabès'),
  player('Ziad Hamdi', 'ST · 18 · Tunis'),
  player('Aziz Mejri', 'CM · 21 · Sousse'),
];

const suggested = (position: string) => [
  { ...player('Nour Ayari', `${position} · left foot · 18 · Bizerte`), fit: 91 },
  { ...player('Iheb Baccar', `${position} · left foot · 20 · Monastir`), fit: 86 },
];

/** 4-3-3 as drawn (but everyone adult): 9 placed, LB and ST empty. */
const base: ShadowViewModel = {
  formation: '4-3-3',
  filled: 9,
  averageAge: '21.0',
  leftFooted: 3,
  slots: pitch('4-3-3', 'LB', 'ST'),
  selected: 'LB',
  suggestions: suggested('LB'),
  shortlist: SHORTLIST,
  fitCaption: CAPTION,
  suggesting: false,
  card: null,
  listFull: false,
  moved: 0,
  busy: null,
  problem: null,
  suggestProblem: '',
};

const full: ShadowViewModel = {
  ...base,
  filled: 11,
  leftFooted: 4,
  slots: pitch('4-3-3'),
  selected: null,
  suggestions: [],
};

const PLACED = base.slots.find(({ slot }) => slot === 'LCB')!.player!;
const chosen = {
  player: PLACED,
  slot: 'LCB' as Slot,
  fit: 74,
  moving: false,
  confirming: false,
  saved: true,
};
const withCard: ShadowViewModel = {
  ...base,
  selected: 'LCB',
  suggestions: suggested('CB'),
  card: chosen,
};

// 39 on the shortlist and 11 on the pitch: the 50 the list holds.
const many = Array.from({ length: 39 }, (_, number) => {
  const first = ['Adem', 'Bilel', 'Chaker', 'Dali', 'Firas', 'Hamza', 'Jed', 'Khalil'][number % 8];
  const last = ['Testani', 'Mockri', 'Samplon', 'Fauxel', 'Dummati'][number % 5];
  const one = player(`${first} ${last}`, `CM · ${18 + (number % 9)} · Tunis`);
  return { ...one, id: `${one.id}-${number}` };
});

export const STATES: Record<string, ShadowViewModel> = {
  '433': base,
  '442': {
    ...base,
    formation: '4-4-2',
    slots: pitch('4-4-2', 'LB', 'RST'),
  },
  '352': {
    ...base,
    formation: '3-5-2',
    slots: pitch('3-5-2', 'LWB', 'RST'),
    selected: 'LWB',
    suggestions: suggested('LB'),
  },
  empty: {
    ...base,
    filled: 0,
    averageAge: '—',
    leftFooted: 0,
    slots: pitch('4-3-3', ...PITCHES['4-3-3'].map(([slot]) => slot)),
    selected: 'GK',
    suggestions: [],
    shortlist: [],
  },
  full,
  'list-full': {
    ...full,
    shortlist: many,
    selected: 'LCM',
    suggestions: suggested('CM'),
    listFull: true,
  },
  card: withCard,
  'card-unknown': { ...withCard, card: { ...chosen, fit: null } },
  'card-move': { ...withCard, card: { ...chosen, moving: true } },
  'card-remove': { ...withCard, card: { ...chosen, confirming: true } },
  // A card action refused, and suggestions that could not be read.
  failed: {
    ...withCard,
    suggestions: [],
    suggesting: true,
    problem: { at: 'card', id: null, text: 'Too many attempts. Try again in about 2 hours.' },
    suggestProblem: 'Something went wrong. Try again.',
  },
  'card-shortlist': {
    ...base,
    card: {
      player: SHORTLIST[0],
      slot: null,
      fit: null,
      moving: false,
      confirming: false,
      saved: true,
    },
  },
  // After a change of formation, with no one left to suggest.
  moved: { ...base, moved: 2, suggestions: [] },
};
