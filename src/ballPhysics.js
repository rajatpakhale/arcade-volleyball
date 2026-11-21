import * as THREE from 'three';
import { COURT_SURFACE_Y } from './court.js';
import { BALL_RADIUS } from './ball.js';
import { collideBallWithNet } from './netCollision.js';

// ---------------------------------------------------------------------------
// Tuning values (change these to change how the ball feels)
// ---------------------------------------------------------------------------

// Gravity pulls the ball down, in units per second, per second.
// Real gravity is 9.8; arcade games use more so the ball feels snappy.
export const GRAVITY = 18;

// Bounciness (0 = no bounce, 1 = bounces back forever with no energy lost).
// 0.65 means each bounce keeps 65% of the falling speed.
const BOUNCE = 0.65;

// If the ball would bounce up slower than this, it stops bouncing and rests.
// Without this, the bounces get smaller forever and the ball jitters.
const MIN_BOUNCE_SPEED = 1.2;

// How high above the court the ball is dropped for a serve.
export const SERVE_HEIGHT = 6;

// Stadium limits for the ball's CENTER (radius already subtracted).
// The padded walls are at about z = -7.75 (back) and x = +/-13.8 (sides);
// the blue floor ends at z = +8 on the camera side.
const STADIUM = {
  minX: -12.5,
  maxX: 12.5,
  minZ: -7.3,
  maxZ: 7.5,
  maxY: 8, // soft ceiling: normal hits peak around 6
};

// How bouncy the invisible stadium walls are (soft, like padding).
const WALL_BOUNCE = 0.4;

// The lowest the ball's CENTER can go: court top + radius.
// (The ball's position is its center, so its bottom is one radius lower.)
export const FLOOR_Y = COURT_SURFACE_Y + BALL_RADIUS;

// ---------------------------------------------------------------------------
// Ball state
// ---------------------------------------------------------------------------

/**
 * Everything physics needs to remember about the ball between frames.
 * velocity = how fast and in which direction it's moving (units per second).
 */
export function createBallPhysics(ballMesh) {
  return {
    mesh: ballMesh,
    velocity: new THREE.Vector3(0, 0, 0),
    isResting: false,
  };
}

/**
 * Put the ball at `startPosition` with no speed, ready to fall again.
 * @param {THREE.Vector3} startPosition  e.g. above the serving player's head
 */
export function resetBall(physics, startPosition) {
  physics.mesh.position.copy(startPosition);
  physics.velocity.set(0, 0, 0);
  physics.isResting = false;
}

// ---------------------------------------------------------------------------
// Physics step (called once per frame)
// ---------------------------------------------------------------------------

/**
 * @param {object} physics  from createBallPhysics()
 * @param {number} delta    seconds since the last frame
 * @returns {{touchedGround: boolean, hitBoundary: boolean, hitNet: boolean}}
 *   touchedGround: the ball touched the court this frame
 *   hitBoundary:   the ball reached a stadium wall this frame
 *   hitNet:        the ball touched the net this frame
 */
export function updateBall(physics, delta) {
  const result = { touchedGround: false, hitBoundary: false, hitNet: false };

  // A resting ball has nothing to do. Skipping it means no tiny vibrations.
  if (physics.isResting) return result;

  const position = physics.mesh.position;
  const velocity = physics.velocity;

  // 1. Gravity changes the velocity: every second, the ball falls GRAVITY
  //    units/second faster. Multiply by delta to get this frame's share.
  velocity.y -= GRAVITY * delta;

  // 2. Velocity changes the position: move by (speed × time) on every axis.
  const previousX = position.x; // remember which side of the net it was on
  position.addScaledVector(velocity, delta);

  // 3. Net collision: keep the ball from passing through the net.
  result.hitNet = collideBallWithNet(physics, previousX);

  // 4. Stadium limits: the ball can never leave the stadium.
  result.hitBoundary = keepInsideStadium(position, velocity);

  // 5. Court collision: is the bottom of the ball below the court surface?
  if (position.y < FLOOR_Y) {
    // Push it back up so it sits exactly on the court (never inside it).
    position.y = FLOOR_Y;

    // Bounce: flip the vertical speed upward and lose some energy.
    const bounceSpeed = -velocity.y * BOUNCE;

    if (bounceSpeed < MIN_BOUNCE_SPEED) {
      // Too weak to bother bouncing: stop and rest on the court.
      velocity.set(0, 0, 0);
      physics.isResting = true;
    } else {
      velocity.y = bounceSpeed;
    }
    result.touchedGround = true;
  }
  return result;
}

/**
 * Keeps the ball inside the stadium.
 *  - Ceiling: the ball just stops rising (not a fault, only a safety limit).
 *  - Walls: the ball is put back at the wall and bounces off softly.
 * @returns {boolean} true if the ball hit a wall (side, back or front)
 */
function keepInsideStadium(position, velocity) {
  if (position.y > STADIUM.maxY) {
    position.y = STADIUM.maxY;
    if (velocity.y > 0) velocity.y = 0;
  }

  let hitWall = false;
  // For each direction: if past the limit, move back to the limit and
  // reverse the speed going INTO the wall (losing some energy).
  if (position.x < STADIUM.minX) {
    position.x = STADIUM.minX;
    velocity.x = Math.abs(velocity.x) * WALL_BOUNCE;
    hitWall = true;
  } else if (position.x > STADIUM.maxX) {
    position.x = STADIUM.maxX;
    velocity.x = -Math.abs(velocity.x) * WALL_BOUNCE;
    hitWall = true;
  }
  if (position.z < STADIUM.minZ) {
    position.z = STADIUM.minZ;
    velocity.z = Math.abs(velocity.z) * WALL_BOUNCE;
    hitWall = true;
  } else if (position.z > STADIUM.maxZ) {
    position.z = STADIUM.maxZ;
    velocity.z = -Math.abs(velocity.z) * WALL_BOUNCE;
    hitWall = true;
  }
  return hitWall;
}
