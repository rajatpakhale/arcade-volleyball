import * as THREE from 'three';

// Court size (in world units). The court runs left-right along X;
// the net sits at x = 0 and runs along Z.
export const COURT_LENGTH = 16; // x: -8 .. 8
export const COURT_WIDTH = 8; //   z: -4 .. 4

// Height of the top of the orange playing surface. The ball bounces here.
export const COURT_SURFACE_Y = 0.02;

// Net sizes (the net stands at x = 0 and runs along Z).
export const NET_TOP_Y = 2.45; //                        center of the top white tape
export const NET_BOTTOM_Y = 1.45; //                     bottom edge of the mesh
export const NET_TAPE_HEIGHT = 0.14; //                  top tape thickness (top edge = 2.52)
export const NET_THICKNESS = 0.05; //                    how thick the tape is along X
export const NET_HALF_SPAN = COURT_WIDTH / 2 + 0.7; //   posts are at z = +/-4.7

const ORANGE = 0xf0823a;
const OUTER_BLUE = 0x4c74e0;
const LINE_WHITE = 0xffffff;
const POST_COLOR = 0x5a55e0; // blue-purple
const WALL_PURPLE = 0x8d5ad8;
const WALL_BLUE = 0x5a78e6;
const WALL_YELLOW = 0xf6c344;

/**
 * Creates the volleyball court: floor, white lines, net, and padded walls.
 * @returns {THREE.Group}
 */
export function createCourt() {
  const court = new THREE.Group();
  const halfL = COURT_LENGTH / 2;
  const halfW = COURT_WIDTH / 2;

  // --- Floor ---------------------------------------------------------------
  // Big blue area around the court
  const outer = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.2, 17),
    new THREE.MeshStandardMaterial({ color: OUTER_BLUE, roughness: 0.9 })
  );
  outer.position.set(0, -0.1, -0.5); // top surface at y = 0
  outer.receiveShadow = true;
  court.add(outer);

  // Orange playing surface
  const playing = new THREE.Mesh(
    new THREE.BoxGeometry(COURT_LENGTH, COURT_SURFACE_Y, COURT_WIDTH),
    new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.85 })
  );
  playing.position.y = COURT_SURFACE_Y / 2; // box sits on y = 0, top at COURT_SURFACE_Y
  playing.receiveShadow = true;
  court.add(playing);

  // --- White lines (thin flat boxes) ------------------------------------------
  const lineMat = new THREE.MeshStandardMaterial({ color: LINE_WHITE, roughness: 0.6 });
  const T = 0.12; // line thickness
  function line(width, depth, x, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(width, 0.01, depth), lineMat);
    m.position.set(x, 0.025, z);
    m.receiveShadow = true;
    court.add(m);
  }
  line(COURT_LENGTH + T, T, 0, -halfW); // far sideline
  line(COURT_LENGTH + T, T, 0, halfW); //  near sideline
  line(T, COURT_WIDTH, -halfL, 0); //       left end line
  line(T, COURT_WIDTH, halfL, 0); //        right end line
  line(T, COURT_WIDTH, -3, 0); //           left attack line
  line(T, COURT_WIDTH, 3, 0); //            right attack line
  line(T, COURT_WIDTH, 0, 0); //            center line under the net

  court.add(createNet(NET_HALF_SPAN));
  court.add(createWalls());

  return court;
}

/** Net with two posts. `postZ` is how far each post is from the middle. */
function createNet(postZ) {
  const net = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: POST_COLOR, roughness: 0.4 });
  const netTop = NET_TOP_Y;
  const netBottom = NET_BOTTOM_Y;

  for (const side of [-1, 1]) {
    const z = side * postZ;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.7, 16), postMat);
    post.position.set(0, 1.35, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.45, 16), postMat);
    base.position.set(0, 0.22, z);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), postMat);
    cap.position.set(0, 2.7, z);
    for (const m of [post, base, cap]) {
      m.castShadow = true;
      net.add(m);
    }
  }

  // Net mesh: a grid of thin white lines (very cheap to draw)
  const points = [];
  const step = 0.2;
  for (let z = -postZ; z <= postZ + 0.001; z += step) {
    points.push(0, netBottom, z, 0, netTop, z); // vertical strands
  }
  for (let y = netBottom; y <= netTop + 0.001; y += step) {
    points.push(0, y, -postZ, 0, y, postZ); // horizontal strands
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const grid = new THREE.LineSegments(
    gridGeo,
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
  );
  net.add(grid);

  // Faint see-through white fill so the net reads clearly from far away
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(postZ * 2, netTop - netBottom),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })
  );
  fill.rotation.y = Math.PI / 2;
  fill.position.y = (netTop + netBottom) / 2;
  net.add(fill);

  // Solid white tape along the top and bottom of the net
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const topTape = new THREE.Mesh(new THREE.BoxGeometry(NET_THICKNESS, NET_TAPE_HEIGHT, postZ * 2), tapeMat);
  topTape.position.y = netTop;
  topTape.castShadow = true;
  const bottomTape = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, postZ * 2), tapeMat);
  bottomTape.position.y = netBottom;
  net.add(topTape, bottomTape);

  return net;
}

/** Colorful padded walls around the back and sides, like the reference. */
function createWalls() {
  const walls = new THREE.Group();
  const height = 1.1;
  const thick = 0.5;
  const colors = [WALL_PURPLE, WALL_BLUE];

  function panel(width, color, x, z, rotY = 0, emblem = false) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, thick),
      new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
    );
    mesh.position.y = height / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    // Simple white "volleyball" emblem: a ring with a cross-curve inside
    if (emblem) {
      const emblemMat = new THREE.MeshBasicMaterial({ color: 0xf3e9ff });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 24), emblemMat);
      ring.position.set(0, height / 2, thick / 2 + 0.01);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 16, Math.PI), emblemMat);
      arc.position.set(0.12, height / 2, thick / 2 + 0.01);
      arc.rotation.z = Math.PI / 2;
      g.add(ring, arc);
    }

    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    walls.add(g);
  }

  // Back wall: alternating purple/blue panels, yellow on the ends
  const backZ = -8;
  const panelW = 4;
  for (let i = 0; i < 6; i++) {
    const x = -10 + i * panelW;
    panel(panelW, colors[i % 2], x, backZ);
  }
  panel(2, WALL_YELLOW, -13, backZ);
  panel(2, WALL_YELLOW, 13, backZ);

  // Side walls, angled slightly toward the camera
  for (const side of [-1, 1]) {
    panel(5, WALL_PURPLE, side * 13.8, -5, side * -Math.PI / 2.4, true);
    panel(4, WALL_BLUE, side * 14.3, -0.6, side * -Math.PI / 2.4);
    panel(3, WALL_YELLOW, side * 14.7, 2.9, side * -Math.PI / 2.4);
  }

  // Thin railing behind the back wall
  const railMat = new THREE.MeshStandardMaterial({ color: 0x4a5fb5, roughness: 0.5 });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 28, 8), railMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 1.9, backZ - 0.6);
  walls.add(rail);
  for (let x = -14; x <= 14; x += 3.5) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 8), railMat);
    post.position.set(x, 0.95, backZ - 0.6);
    walls.add(post);
  }

  return walls;
}
