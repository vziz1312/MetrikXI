import {
  CENTRE_SIZE,
  ORBIT_PLAYERS,
  PLAYER_SIZE,
  SELECTED_SCALE,
  SMALLEST_PLAYER_PX,
  SMALLEST_STAGE_PX,
  orbitPosition,
} from './orbit-layout';

const GAP_PX = 1; // circles must not even touch

describe.each([SMALLEST_STAGE_PX, 433, 600])('Orbit layout on a %ipx stage', (stage) => {
  const size = Math.max(SMALLEST_PLAYER_PX, (PLAYER_SIZE / 100) * stage);
  const circles = Array.from({ length: ORBIT_PLAYERS }, (_, index) => {
    const { x, y } = orbitPosition(index + 1);
    return { x: (x / 100) * stage, y: (y / 100) * stage };
  });
  const between = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);
  const centre = { x: stage / 2, y: stage / 2 };

  // Positions depend only on rank, so ten players also covers one to nine.
  it('keeps every pair of players apart', () => {
    circles.forEach((a, i) => {
      circles.slice(i + 1).forEach((b) => expect(between(a, b)).toBeGreaterThan(size + GAP_PX));
    });
  });

  it('keeps players off the chosen player in the middle', () => {
    const closest = (CENTRE_SIZE / 200) * stage + size / 2 + GAP_PX;
    circles.forEach((a) => expect(between(a, centre)).toBeGreaterThan(closest));
  });

  it('keeps every player inside the stage', () => {
    circles.forEach((a) => {
      for (const value of [a.x, a.y]) {
        expect(value - size / 2).toBeGreaterThanOrEqual(0);
        expect(value + size / 2).toBeLessThanOrEqual(stage);
      }
    });
  });

  it('has room for any one circle to grow when selected', () => {
    const grown = size * SELECTED_SCALE;
    circles.forEach((a, i) => {
      circles.forEach((b, j) => {
        if (i !== j) expect(between(a, b)).toBeGreaterThan((grown + size) / 2 + GAP_PX);
      });
      expect(between(a, centre)).toBeGreaterThan((CENTRE_SIZE / 200) * stage + grown / 2);
      for (const value of [a.x, a.y]) {
        expect(value - grown / 2).toBeGreaterThanOrEqual(0);
        expect(value + grown / 2).toBeLessThanOrEqual(stage);
      }
    });
  });

  it('puts a higher rank further from the middle', () => {
    const distances = circles.map((a) => between(a, centre));
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(new Set(distances.map(Math.round)).size).toBe(ORBIT_PLAYERS);
  });
});
