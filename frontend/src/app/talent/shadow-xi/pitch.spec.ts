import { FORMATIONS, PITCHES, slotLabel } from './pitch';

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
