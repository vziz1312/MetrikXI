// Where each player sits on the orbit. Plain maths, so it can be tested.
// Every length is a percentage of the width of the square stage.

/** The most players drawn: what the API sends by default. */
export const ORBIT_PLAYERS = 10;

/** Narrowest stage the layout is made for, in pixels. Below it, only the list shows. */
export const SMALLEST_STAGE_PX = 360;

export const CENTRE_SIZE = 24; // the chosen player's circle
export const PLAYER_SIZE = 8.5; // every other circle...
export const SMALLEST_PLAYER_PX = 44; // ...but never too small to tap
export const SELECTED_SCALE = 1.18; // the selected circle grows by this much

const FIRST_RADIUS = 22; // rank 1, closest to the centre
const LAST_RADIUS = 41; // rank 10

/**
 * The middle of the circle for this rank, 1 to ORBIT_PLAYERS.
 * Only the rank decides it: the further down the list, the further out.
 * The angle is there to keep the circles apart and means nothing.
 */
export function orbitPosition(rank: number): { x: number; y: number } {
  const step = (LAST_RADIUS - FIRST_RADIUS) / (ORBIT_PLAYERS - 1);
  const radius = FIRST_RADIUS + (rank - 1) * step;
  // Start at the top and give each rank its own tenth of a turn.
  const angle = ((-90 + (rank - 1) * (360 / ORBIT_PLAYERS)) * Math.PI) / 180;
  return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
}
