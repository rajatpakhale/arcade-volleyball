import { COURT_LENGTH, COURT_WIDTH } from './court.js';

// Rally rules: decides who won each rally and who serves next.
//
// Sides: -1 = left (blue), +1 = right (red).
//
// Volleyball rule we use: whoever WINS the rally serves the next one.
// A rally ends the first time the ball touches the ground:
//   - Lands INSIDE the court  → the side it landed on loses.
//   - Lands OUTSIDE the court → whoever touched it last loses
//                               (if nobody touched it, the server loses).

export const LEFT = -1;
export const RIGHT = 1;

export function sideName(side) {
  return side === LEFT ? 'Blue (left)' : 'Red (right)';
}

export function createRally() {
  return {
    server: LEFT, //       the first game always starts with the left player
    lastHitter: null, //   who touched the ball last this rally
    isOver: false, //      has the ball hit the ground yet?
    winner: null,
  };
}

/** Start a new rally (the server stays whoever won the last one). */
export function startRally(rally) {
  rally.lastHitter = null;
  rally.isOver = false;
  rally.winner = null;
}

/** Call this when a player heads the ball. */
export function recordHit(rally, side) {
  rally.lastHitter = side;
}

/**
 * Call this when the ball touches the court. Only the FIRST touch of a
 * rally counts; later bounces are ignored.
 * @param {THREE.Vector3} ballPosition
 * @returns {number|null} the side that won the point, or null if this
 *   rally was already decided (so a point is never awarded twice)
 */
export function ballTouchedGround(rally, ballPosition) {
  if (rally.isOver) return null;

  const inside =
    Math.abs(ballPosition.x) <= COURT_LENGTH / 2 &&
    Math.abs(ballPosition.z) <= COURT_WIDTH / 2;

  if (inside) {
    // The side it landed on loses. Near the net we just check which side of
    // x = 0 the ball is on (net collision keeps it from sitting on the net).
    const landedOn = ballPosition.x < 0 ? LEFT : RIGHT;
    return endRally(rally, landedOn, `ball landed in at x=${ballPosition.x.toFixed(2)}`);
  }
  return endRally(rally, outLoser(rally), `ball landed out at x=${ballPosition.x.toFixed(2)}`);
}

/**
 * Call this when the ball hits a stadium wall while still in the air.
 * That's an "out", same rule as landing outside the court.
 * @returns {number|null} the side that won the point, or null if already decided
 */
export function ballLeftPlayArea(rally) {
  if (rally.isOver) return null;
  return endRally(rally, outLoser(rally), 'ball hit the stadium boundary');
}

/** Who loses when the ball goes out: whoever touched it last (or the server). */
function outLoser(rally) {
  return rally.lastHitter ?? rally.server;
}

/** Finish the rally: winner gets the point and serves next. */
function endRally(rally, loser, reason) {
  rally.winner = -loser;
  rally.server = rally.winner; // winner serves next
  rally.isOver = true;
  console.log(`Rally over: ${reason}. ${sideName(rally.winner)} wins the point and serves next.`);
  return rally.winner;
}

/** New match: the left player serves first again. */
export function resetRallyForNewMatch(rally) {
  rally.server = LEFT;
  startRally(rally);
}
