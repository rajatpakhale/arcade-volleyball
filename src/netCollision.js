import * as THREE from 'three';
import { NET_TOP_Y, NET_TAPE_HEIGHT, NET_THICKNESS, NET_HALF_SPAN, COURT_SURFACE_Y } from './court.js';
import { BALL_RADIUS } from './ball.js';

// ---------------------------------------------------------------------------
// The net as a collision volume
// ---------------------------------------------------------------------------
// We treat the net as a thin box standing at x = 0:
//
//        x: -HALF_THICK .. +HALF_THICK   (very thin)
//        y: court surface .. top edge of the white tape
//        z: -NET_HALF_SPAN .. +NET_HALF_SPAN   (post to post)
//
// It is NOT infinitely tall: above the top edge, the ball flies freely.
// The gap under the visible mesh is included, so low balls can't sneak under.

const HALF_THICK = NET_THICKNESS / 2;
const NET_TOP_EDGE = NET_TOP_Y + NET_TAPE_HEIGHT / 2; // 2.52

const BOX_MIN = new THREE.Vector3(-HALF_THICK, COURT_SURFACE_Y, -NET_HALF_SPAN);
const BOX_MAX = new THREE.Vector3(HALF_THICK, NET_TOP_EDGE, NET_HALF_SPAN);

// How bouncy the net is. Nets are soft, so the ball loses most of its speed
// and drops near the net (0 = dead stop, 1 = perfect bounce).
const NET_BOUNCE = 0.3;

// Reused every frame so we don't create garbage.
const closest = new THREE.Vector3();
const normal = new THREE.Vector3();

/**
 * Keeps the ball out of the net. Call this right after the ball moves.
 *
 * @param {object} physics       ball physics from createBallPhysics()
 * @param {number} previousX     the ball's x position BEFORE it moved this frame
 * @returns {boolean} true if the ball hit the net this frame
 */
export function collideBallWithNet(physics, previousX) {
  const position = physics.mesh.position;
  const velocity = physics.velocity;

  // --- Step 1: did the ball jump right through the net in one frame? -------
  // At low frame rates a fast ball can move further than the net is thick.
  // If its center switched sides while it was low enough to hit the net,
  // treat it as hitting the side it came from.
  const switchedSides = Math.sign(previousX) !== Math.sign(position.x) && previousX !== 0;
  const lowEnough = position.y < NET_TOP_EDGE;
  const betweenPosts = Math.abs(position.z) <= NET_HALF_SPAN;
  if (switchedSides && lowEnough && betweenPosts) {
    const cameFrom = Math.sign(previousX); // -1 = blue side, +1 = red side
    position.x = cameFrom * (HALF_THICK + BALL_RADIUS);
    if (Math.sign(velocity.x) !== cameFrom) velocity.x = -velocity.x * NET_BOUNCE;
    return true;
  }

  // --- Step 2: sphere vs. box ---------------------------------------------
  // Find the point on the net box that is closest to the ball's center by
  // "clamping" each coordinate into the box. If that point is closer than
  // the ball's radius, the ball is touching the net.
  closest.copy(position).clamp(BOX_MIN, BOX_MAX);
  normal.subVectors(position, closest); // arrow from the net to the ball
  const distance = normal.length();
  if (distance >= BALL_RADIUS) return false; // not touching

  // The direction to push the ball out of the net.
  //  - Ball beside the net → points sideways (bounce back)
  //  - Ball on top of the tape → points up/diagonal (roll over or drop back)
  if (distance > 0.0001) {
    normal.divideScalar(distance);
  } else {
    // Center exactly on the net (very rare): push it back to the side it came from.
    normal.set(Math.sign(previousX) || 1, 0, 0);
  }

  // Correct the position: move the ball so it just touches the net.
  position.copy(closest).addScaledVector(normal, BALL_RADIUS + 0.001);

  // Bounce: only change the part of the velocity that points INTO the net.
  // For a side hit the normal is horizontal, so vertical speed is untouched.
  const intoNet = velocity.dot(normal);
  if (intoNet < 0) {
    velocity.addScaledVector(normal, -(1 + NET_BOUNCE) * intoNet);
  }
  return true;
}
