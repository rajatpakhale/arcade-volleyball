import * as THREE from 'three';
import { updateBall } from './ballPhysics.js';
import { HEAD_CONTACT_HEIGHT } from './headHit.js';
import { COURT_SURFACE_Y } from './court.js';

// Ball readability helpers (VISUAL ONLY - they never change the real ball):
//   1. a dotted arc showing where the ball is about to fly
//   2. a ring on the court showing where to stand to head it
//
// How the prediction works: we copy the ball's position and velocity and run
// the game's REAL updateBall() on the copy, many small steps ahead, in one
// frame. So the preview uses exactly the same gravity, net, wall and floor
// rules as the real ball. We stop as soon as the copy touches the ground,
// the net or a wall, because after a collision the path is less certain.

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const STEP = 1 / 60; //          prediction step (seconds), same as one frame
const MAX_TIME = 3; //           never predict further than this (seconds)
const DOT_SPACING = 0.55; //     distance between dots along the path
const MAX_DOTS = 40;
const SKIP_NEAR_BALL = 0.7; //   no dots right on top of the ball
const DOT_RADIUS = 0.07;

const MARKER_Y = COURT_SURFACE_Y + 0.02; // just above the court lines
const MARKER_COLOR = 0xffd23f; //          bright yellow, stands out on orange
const BRIGHT = { ring: 0.95, fill: 0.35, dots: 0.75 };
const FAINT = { ring: 0.3, fill: 0.08, dots: 0.3 }; // ball going to the CPU

// ---------------------------------------------------------------------------

export function createTrajectoryIndicator(scene) {
  // --- Dotted arc: many tiny spheres drawn in one go (InstancedMesh) ------------
  const dotMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: BRIGHT.dots,
    depthWrite: false,
  });
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(DOT_RADIUS, 8, 6), dotMaterial, MAX_DOTS);
  dots.count = 0;
  dots.frustumCulled = false;
  scene.add(dots);

  // --- "Stand here" marker: a flat ring with a soft filled center -----------------
  const marker = new THREE.Group();
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: MARKER_COLOR,
    transparent: true,
    opacity: BRIGHT.ring,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: MARKER_COLOR,
    transparent: true,
    opacity: BRIGHT.fill,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), ringMaterial);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), fillMaterial);
  for (const m of [ring, fill]) {
    m.rotation.x = -Math.PI / 2; // lie flat on the court
    m.renderOrder = 2; //           draw after the court so it sits on top
    marker.add(m);
  }
  marker.visible = false;
  scene.add(marker);

  // A pretend ball used only for predicting (never drawn).
  const ghost = {
    mesh: { position: new THREE.Vector3() },
    velocity: new THREE.Vector3(),
    isResting: false,
  };

  const matrix = new THREE.Matrix4();
  const lastDot = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const standSpot = new THREE.Vector3();
  let pulseTime = 0;

  function hide() {
    dots.count = 0;
    marker.visible = false;
  }

  /**
   * Call once per frame.
   * @param {object} ballPhysics           the real ball (read only)
   * @param {boolean} show                 false = hide (e.g. rally is over)
   * @param {(side:number) => boolean} isHumanSide  is a human playing this side?
   * @param {number} delta                 seconds since the last frame (for the pulse)
   */
  function update(ballPhysics, show, isHumanSide, delta) {
    if (!show || ballPhysics.isResting) {
      hide();
      return;
    }

    // Start the pretend ball exactly where the real one is.
    ghost.mesh.position.copy(ballPhysics.mesh.position);
    ghost.velocity.copy(ballPhysics.velocity);
    ghost.isResting = false;

    let dotCount = 0;
    let travelled = 0;
    let haveStandSpot = false;
    let reliable = true; // false if the path ends at the net or a wall
    lastDot.copy(ghost.mesh.position);

    for (let t = 0; t < MAX_TIME; t += STEP) {
      previous.copy(ghost.mesh.position);
      const events = updateBall(ghost, STEP); // the real physics, on the copy
      const pos = ghost.mesh.position;

      // Where does it come down through head height? That's where to stand.
      if (!haveStandSpot && previous.y >= HEAD_CONTACT_HEIGHT && pos.y < HEAD_CONTACT_HEIGHT) {
        const k = (previous.y - HEAD_CONTACT_HEIGHT) / (previous.y - pos.y); // 0..1 between the two steps
        standSpot.lerpVectors(previous, pos, k);
        haveStandSpot = true;
      }

      // Drop a dot every DOT_SPACING along the path (but not right on the ball).
      travelled += previous.distanceTo(pos);
      if (travelled > SKIP_NEAR_BALL && pos.distanceTo(lastDot) >= DOT_SPACING && dotCount < MAX_DOTS) {
        matrix.makeTranslation(pos.x, pos.y, pos.z);
        dots.setMatrixAt(dotCount++, matrix);
        lastDot.copy(pos);
      }

      if (events.hitNet || events.hitBoundary) {
        reliable = false; // it's going to bounce off something: stop here
        break;
      }
      if (events.touchedGround) {
        // Already below head height (low ball)? Then aim for the landing spot.
        if (!haveStandSpot) {
          standSpot.copy(pos);
          haveStandSpot = true;
        }
        break;
      }
    }

    dots.count = dotCount;
    dots.instanceMatrix.needsUpdate = true;

    // Marker only when we trust the prediction.
    marker.visible = reliable && haveStandSpot;
    if (!marker.visible) return;
    marker.position.set(standSpot.x, MARKER_Y, standSpot.z);

    // Bright on a human player's side; faint when it's heading to the CPU.
    const landingSide = standSpot.x < 0 ? -1 : 1;
    const look = isHumanSide(landingSide) ? BRIGHT : FAINT;
    ringMaterial.opacity = look.ring;
    fillMaterial.opacity = look.fill;
    dotMaterial.opacity = look.dots;

    // Gentle pulse so the eye finds it quickly.
    pulseTime += delta;
    marker.scale.setScalar(1 + Math.sin(pulseTime * 8) * 0.06);
  }

  return { update, hide };
}
