import { LEFT, RIGHT } from './rally.js';

// Match scoring: just numbers, no drawing. (ui.js shows them on screen.)

export const POINTS_TO_WIN = 5;

export function createMatch() {
  return {
    score: { [LEFT]: 0, [RIGHT]: 0 }, // blue = LEFT (-1), red = RIGHT (+1)
    isOver: false,
    winner: null,
  };
}

/**
 * Give one point to `side`. If that reaches POINTS_TO_WIN, the match ends.
 * @returns {boolean} true if this point won the match
 */
export function addPoint(match, side) {
  if (match.isOver) return false; // no more points after the match is decided

  match.score[side] += 1;
  if (match.score[side] >= POINTS_TO_WIN) {
    match.isOver = true;
    match.winner = side;
    return true;
  }
  return false;
}

/** Back to 0 - 0 for a brand-new match. */
export function resetMatch(match) {
  match.score[LEFT] = 0;
  match.score[RIGHT] = 0;
  match.isOver = false;
  match.winner = null;
}
