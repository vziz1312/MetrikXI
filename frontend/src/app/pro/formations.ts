// The Shadow XI formations. Fixed data: nothing here comes from the API.

/** One position on the pitch. */
export interface Slot {
  /** Saved with the board. A slot with the same key keeps its players across formations. */
  key: string;
  code: string; // short, for the shirt
  name: string; // in full, for the panel and screen readers
  /** Where the shirt sits, in percent of the pitch: from the left, and from the top (attack). */
  x: number;
  y: number;
  /** The source's sub_position values that suit this slot. Others are allowed, with a note. */
  fits: readonly string[];
  /** The broad position Scout can filter by. */
  group: 'Goalkeeper' | 'Defender' | 'Midfield' | 'Attack';
}

export type FormationId = '4-3-3' | '4-4-2' | '4-2-3-1' | '3-5-2';

export const DEFAULT_FORMATION: FormationId = '4-3-3';

type Role = Pick<Slot, 'code' | 'name' | 'fits' | 'group'>;

function role(group: Slot['group'], code: string, name: string, ...fits: string[]): Role {
  return { group, code, name, fits };
}

const GK = role('Goalkeeper', 'GK', 'Goalkeeper', 'Goalkeeper');
const LB = role('Defender', 'LB', 'Left back', 'Left-Back');
const RB = role('Defender', 'RB', 'Right back', 'Right-Back');
const CB = role('Defender', 'CB', 'Centre back', 'Centre-Back');
const LWB = role('Defender', 'LWB', 'Left wing-back', 'Left-Back');
const RWB = role('Defender', 'RWB', 'Right wing-back', 'Right-Back');
const DM = role('Midfield', 'DM', 'Defensive midfielder', 'Defensive Midfield');
const CM = role('Midfield', 'CM', 'Central midfielder', 'Central Midfield');
const AM = role('Midfield', 'AM', 'Attacking midfielder', 'Attacking Midfield');
const LM = role('Midfield', 'LM', 'Left midfielder', 'Left Midfield', 'Left Winger');
const RM = role('Midfield', 'RM', 'Right midfielder', 'Right Midfield', 'Right Winger');
const LW = role('Attack', 'LW', 'Left winger', 'Left Winger');
const RW = role('Attack', 'RW', 'Right winger', 'Right Winger');
const ST = role('Attack', 'ST', 'Striker', 'Centre-Forward', 'Second Striker');

function slot(key: string, of: Role, x: number, y: number, name = of.name): Slot {
  return { ...of, key, name, x, y };
}

const KEEPER = slot('gk', GK, 50, 91);

const BACK_FOUR = [
  slot('lb', LB, 13, 72),
  slot('lcb', CB, 37, 76, 'Left centre back'),
  slot('rcb', CB, 63, 76, 'Right centre back'),
  slot('rb', RB, 87, 72),
];

const STRIKE_PAIR = [
  slot('lst', ST, 35, 14, 'Left striker'),
  slot('rst', ST, 65, 14, 'Right striker'),
];

// Each list runs from the goalkeeper to the attack, left to right. That is also
// the order of the buttons on the page, so keyboard users move through it so.
export const FORMATIONS: Record<FormationId, readonly Slot[]> = {
  '4-3-3': [
    KEEPER,
    ...BACK_FOUR,
    slot('dm', DM, 50, 57),
    slot('lcm', CM, 27, 43, 'Left central midfielder'),
    slot('rcm', CM, 73, 43, 'Right central midfielder'),
    slot('lw', LW, 17, 19),
    slot('st', ST, 50, 11),
    slot('rw', RW, 83, 19),
  ],
  '4-4-2': [
    KEEPER,
    ...BACK_FOUR,
    slot('lm', LM, 13, 42),
    slot('lcm', CM, 37, 47, 'Left central midfielder'),
    slot('rcm', CM, 63, 47, 'Right central midfielder'),
    slot('rm', RM, 87, 42),
    ...STRIKE_PAIR,
  ],
  '4-2-3-1': [
    KEEPER,
    ...BACK_FOUR,
    slot('ldm', DM, 35, 56, 'Left defensive midfielder'),
    slot('rdm', DM, 65, 56, 'Right defensive midfielder'),
    slot('lw', LW, 17, 32),
    slot('am', AM, 50, 33),
    slot('rw', RW, 83, 32),
    slot('st', ST, 50, 11),
  ],
  '3-5-2': [
    KEEPER,
    slot('lcb', CB, 24, 74, 'Left centre back'),
    slot('cb', CB, 50, 77),
    slot('rcb', CB, 76, 74, 'Right centre back'),
    slot('lwb', LWB, 10, 48),
    slot('lcm', CM, 30, 40, 'Left central midfielder'),
    slot('dm', DM, 50, 55),
    slot('rcm', CM, 70, 40, 'Right central midfielder'),
    slot('rwb', RWB, 90, 48),
    ...STRIKE_PAIR,
  ],
};

export const FORMATION_IDS = Object.keys(FORMATIONS) as FormationId[];

export function isFormationId(value: unknown): value is FormationId {
  return (FORMATION_IDS as unknown[]).includes(value);
}

/** '' when the player's listed position suits the slot, otherwise what it is. */
export function listedPositionNote(
  slot: Slot,
  player: { position: string | null; sub_position: string | null },
): string {
  if (player.sub_position && slot.fits.includes(player.sub_position)) return '';
  return `Listed position: ${player.sub_position ?? player.position ?? 'Unknown'}`;
}
