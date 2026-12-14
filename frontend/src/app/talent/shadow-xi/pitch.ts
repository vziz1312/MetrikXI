/**
 * Where each slot of a formation sits on the Shadow XI pitch, and what it is
 * called. No Angular in here.
 *
 * The slot codes are the API's (backend/app/talents/shadow_rules.py), in its
 * order: from the goal forward, left to right. A backend test checks that they
 * still match.
 */

export type Formation = '4-3-3' | '4-4-2' | '3-5-2';

export type Slot =
  | 'GK'
  | 'LB'
  | 'LCB'
  | 'CB'
  | 'RCB'
  | 'RB'
  | 'LWB'
  | 'RWB'
  | 'LCM'
  | 'CM'
  | 'RCM'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'ST'
  | 'LST'
  | 'RST';

/** A slot and the middle of its card, in % from the left and from the top. */
export type Spot = readonly [slot: Slot, left: number, top: number];

export const FORMATIONS: readonly Formation[] = ['4-3-3', '4-4-2', '3-5-2'];

// 4-3-3 is drawn by features/ShadowXI. The other two are approved in
// design/APPROVED-DIFFERENCES.md, "Shadow XI" D22.
export const PITCHES: Readonly<Record<Formation, readonly Spot[]>> = {
  '4-3-3': [
    ['GK', 50, 90],
    ['LB', 14, 68],
    ['LCB', 37, 74],
    ['RCB', 63, 74],
    ['RB', 86, 68],
    ['LCM', 24, 47],
    ['CM', 50, 53],
    ['RCM', 76, 47],
    ['LW', 17, 21],
    ['ST', 50, 13],
    ['RW', 83, 21],
  ],
  '4-4-2': [
    ['GK', 50, 90],
    ['LB', 14, 68],
    ['LCB', 37, 74],
    ['RCB', 63, 74],
    ['RB', 86, 68],
    ['LM', 14, 44],
    ['LCM', 37, 50],
    ['RCM', 63, 50],
    ['RM', 86, 44],
    ['LST', 35, 16],
    ['RST', 65, 16],
  ],
  '3-5-2': [
    ['GK', 50, 90],
    ['LCB', 26, 73],
    ['CB', 50, 77],
    ['RCB', 74, 73],
    ['LWB', 12, 55],
    ['LCM', 31, 43],
    ['CM', 50, 58],
    ['RCM', 69, 43],
    ['RWB', 88, 55],
    ['LST', 35, 16],
    ['RST', 65, 16],
  ],
};

// The side of a middle slot is where it is, not something to read (D11).
const SHORT: Partial<Record<Slot, string>> = {
  LCB: 'CB',
  RCB: 'CB',
  LCM: 'CM',
  RCM: 'CM',
  LST: 'ST',
  RST: 'ST',
};

export const slotLabel = (slot: Slot): string => SHORT[slot] ?? slot;

/**
 * For screen readers only: without the pitch in sight, the two slots that read
 * "CB" need their sides.
 */
export const spokenSlot = (slot: Slot): string =>
  SHORT[slot] ? `${slot.startsWith('L') ? 'left' : 'right'} ${SHORT[slot]}` : slot;
