import {
  DEFAULT_FORMATION,
  FORMATIONS,
  FORMATION_IDS,
  isFormationId,
  listedPositionNote,
} from './formations';

describe('formations', () => {
  it('offers the four formations, 4-3-3 by default', () => {
    expect(FORMATION_IDS).toEqual(['4-3-3', '4-4-2', '4-2-3-1', '3-5-2']);
    expect(DEFAULT_FORMATION).toBe('4-3-3');
  });

  it.each(FORMATION_IDS)('%s has 11 different slots, goalkeeper first', (id) => {
    const slots = FORMATIONS[id];

    expect(slots).toHaveLength(11);
    expect(new Set(slots.map((slot) => slot.key)).size).toBe(11);
    expect(new Set(slots.map((slot) => slot.name)).size).toBe(11);
    expect(slots[0].key).toBe('gk');
    for (const { x, y } of slots) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
    }
  });

  it('knows which Scout filter covers each slot', () => {
    expect(FORMATIONS['4-3-3'].map((slot) => `${slot.code} ${slot.group}`)).toEqual([
      'GK Goalkeeper',
      'LB Defender',
      'CB Defender',
      'CB Defender',
      'RB Defender',
      'DM Midfield',
      'CM Midfield',
      'CM Midfield',
      'LW Attack',
      'ST Attack',
      'RW Attack',
    ]);
  });

  it('gives a slot key the same role in every formation', () => {
    const roles = new Map<string, string>();
    for (const slot of FORMATION_IDS.flatMap((id) => FORMATIONS[id])) {
      expect(roles.get(slot.key) ?? slot.code).toBe(slot.code);
      roles.set(slot.key, slot.code);
    }
  });

  it('knows its own names only', () => {
    expect(isFormationId('3-5-2')).toBe(true);
    for (const other of ['5-5-0', 'toString', '', null, 433]) {
      expect(isFormationId(other)).toBe(false);
    }
  });
});

describe('listedPositionNote', () => {
  const striker = FORMATIONS['4-3-3'].find((slot) => slot.key === 'st')!;
  const note = (position: string | null, sub_position: string | null) =>
    listedPositionNote(striker, { position, sub_position });

  it('is empty when the listed position suits the slot', () => {
    expect(note('Attack', 'Centre-Forward')).toBe('');
    expect(note('Attack', 'Second Striker')).toBe('');
  });

  it('names another listed position', () => {
    expect(note('Defender', 'Centre-Back')).toBe('Listed position: Centre-Back');
    expect(note('Attack', null)).toBe('Listed position: Attack');
  });

  it('says Unknown rather than guessing', () => {
    expect(note(null, null)).toBe('Listed position: Unknown');
  });
});
