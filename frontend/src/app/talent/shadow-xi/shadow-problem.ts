/** What the Shadow XI page says when something fails (D17, D19). */
import { NO_PROFILE, waitSentence } from '../../requests/request-problem';
import { talentProblem } from '../talent-problem';

export const LIST_FULL = 'Your Shadow XI is full. Remove a player to save another.';
export const SOMETHING_WRONG = 'Something went wrong. Try again.';

/** A sentence, and where the action that failed was pressed. */
export interface ShadowProblem {
  at: 'formation' | 'card' | 'suggestions' | 'shortlist' | 'panel';
  /** The player whose row was pressed. null where it was no row. */
  id: string | null;
  text: string;
}

/** Never a reason the API did not give: a 404 says the same for every player gone. */
export function problemSentence(error: unknown): string {
  const problem = talentProblem(error);
  switch (problem.kind) {
    case 'limited':
      return waitSentence(problem.retryAfterSeconds);
    case 'not-found':
      return NO_PROFILE;
    case 'conflict':
      return problem.items.some((item) => item.code === 'shadow_xi_full')
        ? LIST_FULL
        : SOMETHING_WRONG;
    case 'invalid':
      return problem.items.find((item) => item.code === 'unknown_slot')?.message || SOMETHING_WRONG;
    default:
      return SOMETHING_WRONG;
  }
}
