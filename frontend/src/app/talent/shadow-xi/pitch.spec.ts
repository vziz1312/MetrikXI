import { FORMATIONS, PITCHES, slotLabel, spokenSlot } from './pitch';

// That the slots are the API's is checked by the backend
// (backend/tests/test_shadow_pitch_layout.py).
describe('the Shadow XI pitches', () => {
  for (const formation of FORMATIONS) {
    it(`draws eleven different slots inside the pitch for ${formation}`, () => {
      const spots = PITCHES[formation];
      expect(new Set(spots.map(([slot]) => slot)).size).toBe(11);
      expect(spots).toHaveLength(11);
      for (const [, left, top] of spots) {
        expect(left).toBeGreaterThanOrEqual(10);
        expect(left).toBeLessThanOrEqual(90);
        expect(top).toBeGreaterThanOrEqual(10);
        expect(top).toBeLessThanOrEqual(90);
      }
    });

    it(`keeps left and right mirrored in ${formation}`, () => {
      const places = PITCHES[formation].map(([, left, top]) => `${left},${top}`);
      for (const [, left, top] of PITCHES[formation]) {
        expect(places).toContain(`${100 - left},${top}`);
      }
    });
  }

  it('names a middle slot without its side', () => {
    expect((['LCB', 'CB', 'RCB'] as const).map(slotLabel)).toEqual(['CB', 'CB', 'CB']);
    expect((['LCM', 'RCM', 'LST', 'RST'] as const).map(slotLabel)).toEqual([
      'CM',
      'CM',
      'ST',
      'ST',
    ]);
    expect((['LB', 'LWB', 'LM', 'LW', 'ST'] as const).map(slotLabel)).toEqual([
      'LB',
      'LWB',
      'LM',
      'LW',
      'ST',
    ]);
  });
});

describe('a slot as a screen reader hears it', () => {
  it('says which side, for the slots that share a label', () => {
    expect((['LCB', 'RCB', 'LCM', 'RCM', 'LST', 'RST'] as const).map(spokenSlot)).toEqual([
      'left CB',
      'right CB',
      'left CM',
      'right CM',
      'left ST',
      'right ST',
    ]);
  });

  it('says the label alone for the others', () => {
    expect((['GK', 'CB', 'CM', 'LB', 'LWB', 'LM', 'LW', 'ST'] as const).map(spokenSlot)).toEqual([
      'GK',
      'CB',
      'CM',
      'LB',
      'LWB',
      'LM',
      'LW',
      'ST',
    ]);
  });

  it('gives no two slots of a formation the same name', () => {
    for (const formation of FORMATIONS) {
      const names = PITCHES[formation].map(([slot]) => spokenSlot(slot));
      expect(new Set(names).size).toBe(11);
    }
  });
});
