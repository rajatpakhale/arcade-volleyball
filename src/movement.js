import { COURT_LENGTH, COURT_WIDTH } from './court.js';

// How fast players run, in world units per second.
const MOVE_SPEED = 6;

// How fast players turn to face where they're running (bigger = snappier).
const TURN_SPEED = 12;

// Roughly how "wide" a player is, so their body doesn't poke over the lines.
const PLAYER_RADIUS = 0.5;

// Extra gap kept between a player and the net.
const NET_GAP = 0.4;

const HALF_LENGTH = COURT_LENGTH / 2; // 8
const HALF_WIDTH = COURT_WIDTH / 2; //   4

/**
 * The rectangle each side of the court allows its player to stand in.
 * side = -1 → left half (Player 1), side = +1 → right half (Player 2).
 */
export function getCourtBounds(side) {
  const outer = HALF_LENGTH - PLAYER_RADIUS; // stay inside the end line
  const inner = PLAYER_RADIUS + NET_GAP; //     stay away from the net (x = 0)
  return {
    minX: side < 0 ? -outer : inner,
    maxX: side < 0 ? -inner : outer,
    minZ: -HALF_WIDTH + PLAYER_RADIUS,
    maxZ: HALF_WIDTH - PLAYER_RADIUS,
  };
}

/**
 * Moves one player for this frame.
 *
 * @param {THREE.Object3D} player  the character group
 * @param {{x:number, z:number}} direction  from input (each -1, 0 or 1)
 * @param {object} bounds  from getCourtBounds()
 * @param {number} delta  seconds since the last frame
 */
export function movePlayer(player, direction, bounds, delta) {
  let { x, z } = direction;

  // Not pressing anything? Nothing to do.
  if (x === 0 && z === 0) return;

  // Normalize: pressing two keys (diagonal) gives length ~1.41,
  // so divide by the length to bring it back to 1. Now diagonal
  // movement is the same speed as straight movement.
  // Shorter directions are left alone, so a joystick pushed halfway
  // walks at half speed. (Keyboard keys are always length 1 or more.)
  const length = Math.hypot(x, z);
  if (length > 1) {
    x /= length;
    z /= length;
  }

  // distance = speed × time. Using delta (time) means the player moves the
  // same distance per second on a 30fps phone and a 144fps monitor.
  player.position.x += x * MOVE_SPEED * delta;
  player.position.z += z * MOVE_SPEED * delta;

  // Clamp: keep the player inside their half of the court.
  player.position.x = clamp(player.position.x, bounds.minX, bounds.maxX);
  player.position.z = clamp(player.position.z, bounds.minZ, bounds.maxZ);

  // Turn smoothly to face the direction of travel.
  // A character's face points toward +Z when rotation.y = 0.
  const targetAngle = Math.atan2(x, z);
  player.rotation.y = turnToward(player.rotation.y, targetAngle, TURN_SPEED * delta);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** Rotates `current` toward `target` by a fraction, always the short way around. */
function turnToward(current, target, amount) {
  let diff = target - current;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // wrap into -π..π
  return current + diff * Math.min(amount, 1);
}
