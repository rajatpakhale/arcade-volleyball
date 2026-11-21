import { GRAVITY, FLOOR_Y } from './ballPhysics.js';
import { HEAD_CONTACT_HEIGHT } from './headHit.js';

// Computer opponent.
//
// The AI never touches the ball or the physics directly. Each frame it just
// decides which way to "push the joystick" and returns a direction { x, z },
// exactly like the keyboard or a touch joystick would. That direction goes
// through the normal movePlayer(), so the AI obeys the same court bounds,
// stays on the ground, and returns the ball with the normal head-hit code.

// ---------------------------------------------------------------------------
// Difficulty settings (make the AI easier or harder here)
// ---------------------------------------------------------------------------

// How often the AI "looks" at the ball and makes a new plan (seconds).
// Between looks it keeps following its old plan, so when you hit the ball
// it takes up to this long to notice. Bigger = slower reactions.
const REACTION_TIME = 0.3;

// AI top speed as a fraction of the normal player speed (1 = same as you).
const SPEED_FACTOR = 0.7;

// How far off the AI usually misjudges where the ball will come down
// (world units). Small enough that it still gets its head on the ball,
// but the off-center hits send its returns in less predictable directions.
const AIM_ERROR = 0.5;

// Sometimes the AI badly misjudges a ball, which gives you a chance to score.
const MISTAKE_CHANCE = 0.15; // 15% of the balls you send over
const MISTAKE_ERROR = 1.5; //   how far off a bad misjudgement is

// ---------------------------------------------------------------------------

// Height where the ball meets a standing player's head (shared with headHit.js).
const CONTACT_HEIGHT = HEAD_CONTACT_HEIGHT;

// Stop when this close to the target (avoids tiny back-and-forth wobbling),
// and slow down smoothly when getting near it.
const ARRIVE_DISTANCE = 0.12;
const SLOW_DOWN_DISTANCE = 0.8;

/**
 * @param {number} side  which side the AI plays on (+1 = right)
 * @param {{x:number, z:number}} home    where to wait when the ball is not coming
 * @param {object} bounds  the AI player's movement bounds (from getCourtBounds)
 */
export function createAI(side, home, bounds) {
  const ai = {
    side,
    home: { x: home.x, z: 0 }, // defensive spot: middle of its half
    bounds,
    target: { x: home.x, z: home.z },
    thinkTimer: 0,
    error: { x: 0, z: 0 }, //    this ball's misjudgement
    lastBallDirection: 0, //     which way the ball was flying at the last look
  };
  resetAI(ai);
  return ai;
}

/** Call at every new serve. */
export function resetAI(ai) {
  ai.target.x = ai.home.x;
  ai.target.z = ai.home.z;
  ai.thinkTimer = REACTION_TIME; // doesn't react in the very first instant
  ai.error.x = 0;
  ai.error.z = 0;
  ai.lastBallDirection = 0;
}

/**
 * Decide this frame's movement for the AI player.
 * @returns {{x:number, z:number}} a direction, like joystick input (length <= 1)
 */
export function updateAI(ai, player, ballPhysics, rally, delta) {
  // Only re-plan every REACTION_TIME seconds (this is the reaction delay).
  ai.thinkTimer -= delta;
  if (ai.thinkTimer <= 0) {
    ai.thinkTimer = REACTION_TIME;
    think(ai, ballPhysics, rally);
  }

  // Walk toward the target.
  const dx = ai.target.x - player.position.x;
  const dz = ai.target.z - player.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < ARRIVE_DISTANCE) return { x: 0, z: 0 }; // there: stand still

  // Full (limited) speed when far away, easing off when close.
  const speed = SPEED_FACTOR * Math.min(1, distance / SLOW_DOWN_DISTANCE);
  return { x: (dx / distance) * speed, z: (dz / distance) * speed };
}

/** Look at the ball and choose where to go. */
function think(ai, ballPhysics, rally) {
  const ball = ballPhysics.mesh.position;
  const velocity = ballPhysics.velocity;

  // Did the ball change direction since the last look (someone hit it)?
  // Then make a fresh judgement for this new flight.
  const ballDirection = Math.sign(velocity.x);
  if (ballDirection !== ai.lastBallDirection) {
    ai.lastBallDirection = ballDirection;
    pickMisjudgement(ai, ballDirection);
  }

  // Ball in play and coming down on OUR side? Go and meet it.
  if (!rally.isOver) {
    const meetPoint = predictMeetPoint(ball, velocity);
    if (meetPoint && Math.sign(meetPoint.x) === ai.side) {
      setTarget(ai, meetPoint.x + ai.error.x, meetPoint.z + ai.error.z);
      return;
    }
  }

  // Otherwise (ball on the opponent's side, or the rally is over):
  // walk back to the defensive spot and wait there.
  setTarget(ai, ai.home.x, ai.home.z);
}

/**
 * Where will the ball be when it comes down to head height?
 * Uses the same gravity as ballPhysics.js and the standard throw formula:
 *   height(t) = y + vy*t - GRAVITY*t^2/2   ->  solve for t, then x/z at that time.
 * (It ignores the net and walls - good enough to aim for.)
 */
function predictMeetPoint(position, velocity) {
  let height = CONTACT_HEIGHT;
  // Already below head height and falling: predict where it hits the ground.
  if (position.y < CONTACT_HEIGHT && velocity.y <= 0) height = FLOOR_Y;

  const inside = velocity.y * velocity.y + 2 * GRAVITY * (position.y - height);
  if (inside < 0) return null; // never gets that low (shouldn't happen)
  const time = (velocity.y + Math.sqrt(inside)) / GRAVITY;
  return {
    x: position.x + velocity.x * time,
    z: position.z + velocity.z * time,
  };
}

/** Choose how wrong the AI will be about this ball. */
function pickMisjudgement(ai, ballDirection) {
  // A serve dropping straight down (no sideways speed): no mistakes, so the
  // AI never walks away from its own serve.
  if (ballDirection === 0) {
    ai.error.x = 0;
    ai.error.z = 0;
    return;
  }
  const size = Math.random() < MISTAKE_CHANCE ? MISTAKE_ERROR : AIM_ERROR * Math.random();
  const angle = Math.random() * Math.PI * 2;
  ai.error.x = Math.cos(angle) * size;
  ai.error.z = Math.sin(angle) * size;
}

/** Set the target, kept inside the AI's half (no point walking into a wall). */
function setTarget(ai, x, z) {
  const b = ai.bounds;
  ai.target.x = Math.min(Math.max(x, b.minX), b.maxX);
  ai.target.z = Math.min(Math.max(z, b.minZ), b.maxZ);
}
