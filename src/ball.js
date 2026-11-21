import * as THREE from 'three';

// Size of the volleyball. Physics uses this to know where the bottom of the ball is.
export const BALL_RADIUS = 0.42;

const BLUE = new THREE.Color(0x2f5fe0);
const WHITE = new THREE.Color(0xffffff);
const YELLOW = new THREE.Color(0xffc52e);

/**
 * Picks a panel color for a point on the ball surface.
 * A volleyball is roughly 6 "faces" (like a cube), each split into 3 strips.
 * We find which axis the point is closest to (the face), then which strip.
 */
function panelColor(n) {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);

  let face, across;
  if (ax >= ay && ax >= az) {
    face = 0;
    across = n.y;
  } else if (ay >= az) {
    face = 1;
    across = n.z;
  } else {
    face = 2;
    across = n.x;
  }

  const strip = across < -0.22 ? 0 : across > 0.22 ? 2 : 1;
  const palettes = [
    [BLUE, WHITE, YELLOW],
    [WHITE, BLUE, WHITE],
    [YELLOW, WHITE, BLUE],
  ];
  return palettes[face][strip];
}

/**
 * Creates the volleyball.
 * @param {number} radius
 * @returns {THREE.Mesh}
 */
export function createBall(radius = BALL_RADIUS) {
  // "Non-indexed" means every triangle has its own 3 vertices,
  // so each triangle can get its own solid color (crisp panel edges).
  const geometry = new THREE.SphereGeometry(radius, 48, 32).toNonIndexed();
  const pos = geometry.attributes.position;

  const colors = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const center = a.add(b).add(c).normalize(); // direction to triangle center
    const col = panelColor(center);
    for (let k = 0; k < 3; k++) colors.push(col.r, col.g, col.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  const ball = new THREE.Mesh(geometry, material);
  ball.rotation.set(0.5, 0.7, 0.2); // tilt so the pattern looks nice from the camera
  ball.castShadow = true;
  return ball;
}
