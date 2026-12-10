/**
 * Pick your side: the one drawn question of features/Quiz, and the positions
 * each answer suggests (design/APPROVED-DIFFERENCES.md). No Angular in here.
 * The keys are the API's (backend/app/talents/quiz_rules.py).
 */
import { QuizAnswer } from '../talent-types';

export interface Choice {
  id: QuizAnswer;
  title: string;
  line: string;
  /** The lit part of the little pitch, as drawn: x, y, width, height. */
  zone: readonly [number, number, number, number];
  /** Offered after saving. Nothing is set until the player taps one. */
  positions: readonly string[];
}

export const CHOICES: readonly Choice[] = [
  {
    id: 'box',
    title: 'In the box',
    line: 'I live for the last touch.',
    zone: [70, 4, 60, 40],
    positions: ['ST'],
  },
  {
    id: 'wing',
    title: 'On the wing',
    line: 'Space, speed, one against one.',
    zone: [4, 20, 40, 110],
    positions: ['LW', 'RW'],
  },
  {
    id: 'middle',
    title: 'In the middle',
    line: 'I want the ball every minute.',
    zone: [50, 60, 100, 80],
    positions: ['CM', 'CDM', 'CAM'],
  },
  {
    id: 'back',
    title: 'At the back',
    line: 'Nobody gets past me.',
    zone: [50, 140, 100, 40],
    positions: ['CB', 'LB', 'RB'],
  },
];
