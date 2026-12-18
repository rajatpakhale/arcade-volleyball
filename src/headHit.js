import * as THREE from 'three';
import { BALL_RADIUS } from './ball.js';
import { GRAVITY, FLOOR_Y } from './ballPhysics.js';
import { NET_TOP_Y, NET_TAPE_HEIGHT } from './court.js';

// ---------------------------------------------------------------------------
// Tuning values
// ---------------------------------------------------------------------------

// Size of the invisible sphere around each head (world units).
// The visible head is about 0.65-0.7 in radius, so the ball must really
// touch the head - no hitting it from far away.
export const HEAD_RADIUS = 0.7;

// Height of the ball's CENTER when it meets a standing player's head
// (head center is ~2.04, plus most of the head + ball radius).
// The AI and the landing marker both aim for the spot where the ball
// comes down to this height: that's where you should stand.
export const HEAD_CONTACT_HEIGHT = 2.9;

// Where a hit aims to land: a RANDOM spot in the opponent's half, so the
// ball never bounces back and forth between two players standing still.
// x = distance from the net (court end line is at 8),
// z = sideways (court edge is at 4). Both kept safely inside the lines.
const HIT_TARGET_MIN_X = 2.5;
const HIT_TARGET_MAX_X = 6.5;
const HIT_TARGET_MAX_Z = 2.8;

// Limits on the forward speed, so no hit is too weak or too wild.
const MIN_FORWARD_SPEED = 3;
const MAX_FORWARD_SPEED = 9;

// How fast the ball flies upward after a hit. This is the ONLY upward speed
// a hit gives (it replaces the old velocity, never adds to it), so the arc
// tops out around 6 units high - well inside the stadium.
const HIT_UP_STRENGTH = 10;

// --- Power spike (special attack) ------------------------------------------
// Same rules, same court. On a power hit the ball rises with the jumping
// player for a moment (see main.js), then this smashes it from up high,
// over the net, much faster than a normal hit, deep into the other half.
const POWER_TARGET_MIN_X = 4;
const POWER_TARGET_MAX_X = 6.8;
export const POWER_SPIKE_SPEED = 13; // ground speed (a normal hit is about 7)
// The ball's center must pass at least this high over the net
// (net top edge 2.52 + ball radius 0.42 = 2.94, plus a safety margin).
const POWER_NET_CLEARANCE_Y = NET_TOP_Y + NET_TAPE_HEIGHT / 2 + BALL_RADIUS + 0.45;

// After a hit, this player can't hit again for this many seconds.
const HIT_COOLDOWN = 0.3;

// ---------------------------------------------------------------------------
// Debug view: wireframe spheres showing the hitboxes.
// Set to true to start with them visible, or press H in the game.
// ---------------------------------------------------------------------------
export const DEBUG_HITBOXES_AT_START = false;

const allHitboxes = [];

/**
 * Creates an invisible sphere that follows a player's head.
 *
 * @param {THREE.Object3D} player  character from createCharacter()
 * @param {number} side            -1 = left (hits toward +x), +1 = right (hits toward -x)
 * @param {THREE.Scene} scene      used to add the debug wireframe
 */
export function createHeadHitbox(player, side, scene) {
  const debugMesh = new THREE.Mesh(
    new THREE.SphereGeometry(HEAD_RADIUS, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x00ff66, wireframe: true })
  );
  debugMesh.visible = DEBUG_HITBOXES_AT_START;
  scene.add(debugMesh);

  const hitbox = {
    player,
    side,
    center: new THREE.Vector3(), // where the head is this frame
    wasTouching: false, //         was the ball touching last frame?
    cooldown: 0, //                seconds until this player can hit again
    debugMesh,
  };
  allHitboxes.push(hitbox);
  return hitbox;
}

/** Show or hide every hitbox wireframe. */
export function toggleHitboxDebug() {
  for (const hitbox of allHitboxes) {
    hitbox.debugMesh.visible = !hitbox.debugMesh.visible;
  }
}

// Reused every frame so we don't create garbage.
const offset = new THREE.Vector3();

/**
 * Moves the hitbox to the head, checks for a ball hit, and if there is
 * one, launches the ball toward the other side.
 *
 * @param {object} hitbox       from createHeadHitbox()
 * @param {object} ballPhysics  from createBallPhysics()
 * @param {number} delta        seconds since the last frame
 * @param {boolean} canHit      false = ball is dead (rally over), so no hits
 * @param {boolean} powerShot   true = this hit starts a power spike: the ball stops
 *                              here, and main.js lifts it, then calls launchPowerSpike()
 * @returns {boolean} true if the ball was hit this frame
 */
export function updateHeadHit(hitbox, ballPhysics, delta, canHit = true, powerShot = false) {
  // 1. Follow the head. getWorldPosition includes walking and the character's scale.
  hitbox.player.userData.head.getWorldPosition(hitbox.center);
  hitbox.debugMesh.position.copy(hitbox.center);

  if (hitbox.cooldown > 0) hitbox.cooldown -= delta;

  // 2. Sphere-to-sphere test: two spheres overlap when the distance between
  //    their centers is less than their two radii added together.
  const ballPos = ballPhysics.mesh.position;
  offset.subVectors(ballPos, hitbox.center); // arrow from head to ball
  const distance = offset.length();
  const touchDistance = HEAD_RADIUS + BALL_RADIUS;
  const isTouching = distance < touchDistance;

  // 3. Only hit on the FIRST frame of contact, and not during cooldown.
  //    Staying in contact for several frames won't trigger more hits.
  const isNewHit = canHit && isTouching && !hitbox.wasTouching && hitbox.cooldown <= 0;
  hitbox.wasTouching = isTouching;
  if (!isNewHit) return false;

  // 4. Push the ball out so it's no longer inside the head.
  //    "direction" points from the head center to the ball.
  const direction = distance > 0.0001 ? offset.divideScalar(distance) : offset.set(0, 1, 0);
  ballPos.copy(hitbox.center).addScaledVector(direction, touchDistance + 0.01);

  // 5. Impulse: give the ball a brand-new, controlled arcade velocity.
  //    We SET the velocity (not add to it), so however fast the ball was
  //    falling, every hit produces the same safe arc.
  //    y: a fixed upward speed
  //    x and z: just fast enough to reach a random spot in their half
  const towardOpponent = -hitbox.side;
  if (powerShot) {
    ballPhysics.velocity.set(0, 0, 0); // held for the lift; launched by launchPowerSpike()
    hitbox.cooldown = HIT_COOLDOWN;
    return true;
  }
  const targetX = towardOpponent * randomBetween(HIT_TARGET_MIN_X, HIT_TARGET_MAX_X);
  const targetZ = randomBetween(-HIT_TARGET_MAX_Z, HIT_TARGET_MAX_Z);

  // How long will the ball be in the air? (Standard throw formula: time to
  // go up, come down, and fall the extra height down to the court.)
  const height = ballPos.y - FLOOR_Y;
  const flightTime = (HIT_UP_STRENGTH + Math.sqrt(HIT_UP_STRENGTH ** 2 + 2 * GRAVITY * height)) / GRAVITY;

  // speed = distance / time, kept between the min and max.
  const distanceToTarget = Math.abs(targetX - ballPos.x);
  const forwardSpeed = Math.min(Math.max(distanceToTarget / flightTime, MIN_FORWARD_SPEED), MAX_FORWARD_SPEED);
  const sidewaysSpeed = (targetZ - ballPos.z) / flightTime;

  ballPhysics.velocity.set(
    towardOpponent * forwardSpeed,
    HIT_UP_STRENGTH,
    sidewaysSpeed
  );
  ballPhysics.isResting = false; // wake the ball up in case it was resting

  hitbox.cooldown = HIT_COOLDOWN;
  return true;
}

/**
 * Power spike: smash the ball from where it is now (high above the hitter)
 * toward a random deep spot in the other half, at POWER_SPIKE_SPEED.
 * If that line would hit the net, it slows down a little (giving a higher,
 * longer arc) until it safely clears the net.
 *
 * @param {object} ballPhysics
 * @param {number} towardOpponent  +1 = toward the right side, -1 = toward the left
 * @param {number} [speed]         ground speed, for tuning
 */
export function launchPowerSpike(ballPhysics, towardOpponent, speed = POWER_SPIKE_SPEED) {
  const ballPos = ballPhysics.mesh.position;
  const targetX = towardOpponent * randomBetween(POWER_TARGET_MIN_X, POWER_TARGET_MAX_X);
  const targetZ = randomBetween(-HIT_TARGET_MAX_Z, HIT_TARGET_MAX_Z);
  const dx = targetX - ballPos.x;
  const dz = targetZ - ballPos.z;
  const groundDistance = Math.hypot(dx, dz);

  let groundSpeed = speed;
  let vy = 0;
  for (let attempt = 0; attempt < 20; attempt++) {
    const flightTime = groundDistance / groundSpeed;
    // Upward speed so it reaches the floor exactly at the target:
    // floor = start + vy*t - g*t²/2
    vy = (FLOOR_Y - ballPos.y + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
    // Height when it passes over the net (x = 0):
    const tNet = Math.abs(ballPos.x) / (groundSpeed * Math.abs(dx / groundDistance));
    const yNet = ballPos.y + vy * tNet - 0.5 * GRAVITY * tNet * tNet;
    if (yNet >= POWER_NET_CLEARANCE_Y) break;
    groundSpeed *= 0.92; // too low over the net: a bit slower = a bit higher
  }

  const scale = groundSpeed / groundDistance;
  ballPhysics.velocity.set(dx * scale, vy, dz * scale);
  ballPhysics.isResting = false;
}

/** A random number between min and max. */
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

/** Forget any contact/cooldown (used when a new serve starts). */
export function resetHeadHitbox(hitbox) {
  hitbox.wasTouching = false;
  hitbox.cooldown = 0;
}
