import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Colors shared by every player (only the hoodie/shoe color changes).
const SKIN = 0xf6c9a0;
const HAIR = 0x6b3a1f;
const WHITE = 0xffffff;
const SHORTS = 0x23232b;
const FACE = 0x1c1c1c;

/**
 * Creates one chibi volleyball player.
 *
 * @param {number} color  Team color for the hoodie and sneakers, e.g. 0x2f6fe4
 * @returns {THREE.Group} The player. Feet sit at y = 0 and the face looks toward +Z.
 */
export function createCharacter(color) {
  const player = new THREE.Group();

  // --- Materials ---------------------------------------------------------
  const teamMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.8, flatShading: true });
  const whiteMat = new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.5 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: SHORTS, roughness: 0.8 });
  const faceMat = new THREE.MeshStandardMaterial({ color: FACE, roughness: 0.4 });

  // Small helper: make a mesh, position it, add it to a parent.
  function add(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  // --- Sneakers (team color on top, white sole) --------------------------
  for (const side of [-1, 1]) {
    const x = side * 0.18;
    add(player, new RoundedBoxGeometry(0.3, 0.16, 0.44, 3, 0.07), teamMat, x, 0.12, 0.05);
    add(player, new RoundedBoxGeometry(0.33, 0.08, 0.48, 3, 0.03), whiteMat, x, 0.04, 0.05);
    // white stripe on the toe
    add(player, new RoundedBoxGeometry(0.31, 0.05, 0.12, 2, 0.02), whiteMat, x, 0.15, 0.22);
  }

  // --- Legs ---------------------------------------------------------------
  const legGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.2, 10);
  add(player, legGeo, skinMat, -0.18, 0.28, 0);
  add(player, legGeo, skinMat, 0.18, 0.28, 0);

  // --- Shorts -------------------------------------------------------------
  add(player, new RoundedBoxGeometry(0.72, 0.26, 0.5, 3, 0.1), shortsMat, 0, 0.47, 0);

  // --- Hoodie body --------------------------------------------------------
  add(player, new RoundedBoxGeometry(0.82, 0.55, 0.58, 4, 0.2), teamMat, 0, 0.82, 0);
  // white band around the bottom of the hoodie
  add(player, new RoundedBoxGeometry(0.84, 0.07, 0.6, 3, 0.03), whiteMat, 0, 0.57, 0);

  // Hood resting behind the neck (a fat ring lying flat)
  const hood = add(player, new THREE.TorusGeometry(0.22, 0.09, 8, 16), teamMat, 0, 1.08, -0.1);
  hood.rotation.x = Math.PI / 2;

  // Two white drawstrings on the chest
  const stringGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.2, 6);
  add(player, stringGeo, whiteMat, -0.08, 0.96, 0.3);
  add(player, stringGeo, whiteMat, 0.08, 0.96, 0.3);

  // --- Arms (each arm is a group that pivots at the shoulder) -------------
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.42, 0.98, 0);
    arm.rotation.z = side * 0.45; // tilt arms slightly away from the body
    player.add(arm);

    add(arm, new THREE.CapsuleGeometry(0.11, 0.18, 4, 10), teamMat, 0, -0.14, 0); // sleeve
    const cuff = add(arm, new THREE.TorusGeometry(0.095, 0.035, 6, 12), whiteMat, 0, -0.3, 0);
    cuff.rotation.x = Math.PI / 2;
    add(arm, new THREE.SphereGeometry(0.11, 12, 10), skinMat, 0, -0.38, 0); // hand
  }

  // --- Head ---------------------------------------------------------------
  const head = new THREE.Group();
  head.position.y = 1.55;
  player.add(head);

  const skull = add(head, new THREE.SphereGeometry(0.5, 28, 20), skinMat);
  skull.scale.set(1.05, 0.95, 1);

  // Ears
  add(head, new THREE.SphereGeometry(0.09, 10, 8), skinMat, -0.52, -0.03, 0);
  add(head, new THREE.SphereGeometry(0.09, 10, 8), skinMat, 0.52, -0.03, 0);

  // Eyes: tall black ovals with a tiny white shine
  for (const side of [-1, 1]) {
    const eye = add(head, new THREE.CapsuleGeometry(0.055, 0.07, 4, 10), faceMat, side * 0.16, -0.02, 0.46);
    eye.rotation.y = side * 0.3; // follow the curve of the face
    add(head, new THREE.SphereGeometry(0.02, 6, 6), whiteMat, side * 0.16 + 0.02, 0.03, 0.51);
  }

  // Eyebrows: angled down toward the middle for a determined look
  for (const side of [-1, 1]) {
    const brow = add(head, new THREE.BoxGeometry(0.18, 0.05, 0.05), faceMat, side * 0.17, 0.13, 0.45);
    brow.rotation.z = side * 0.35;
    brow.rotation.y = side * 0.3;
  }

  // Hair base: a sphere pushed up and back, so it only pokes out on top/back
  add(head, new THREE.SphereGeometry(0.52, 14, 10), hairMat, 0, 0.06, -0.07);

  // Spiky tufts. Fixed positions (not random) so both players look identical.
  const tuftGeo = new THREE.ConeGeometry(0.15, 0.32, 5);
  const tufts = [
    // [x, y, z] direction from head center
    [0, 1, 0.1],
    [0.35, 0.9, 0.25],
    [-0.35, 0.9, 0.25],
    [0.15, 0.9, 0.5],
    [-0.15, 0.9, 0.5],
    [0.55, 0.7, -0.1],
    [-0.55, 0.7, -0.1],
    [0.3, 0.8, -0.5],
    [-0.3, 0.8, -0.5],
    [0, 0.6, -0.8],
    [0.6, 0.35, 0.2],
    [-0.6, 0.35, 0.2],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (const [x, y, z] of tufts) {
    const dir = new THREE.Vector3(x, y, z).normalize();
    const tuft = add(head, tuftGeo, hairMat);
    tuft.position.copy(dir).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.04, -0.05));
    tuft.quaternion.setFromUnitVectors(up, dir); // point the cone outward
  }

  // White headband wrapped around the forehead
  const band = add(
    head,
    new THREE.CylinderGeometry(0.44, 0.5, 0.15, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.5, side: THREE.DoubleSide }),
    0,
    0.22,
    0
  );
  band.scale.set(1.08, 1, 1.04);

  // Every part of the player casts and receives shadows
  player.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Remember the head so gameplay code (like the head hitbox) can find it.
  player.userData.head = head;

  return player;
}
