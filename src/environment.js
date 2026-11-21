import * as THREE from 'three';

/**
 * Creates everything around the court: sky, clouds, mountains,
 * grass, bushes, palm trees, flags and stadium lights.
 * @returns {THREE.Group}
 */
export function createEnvironment() {
  const env = new THREE.Group();

  env.add(createSky());
  env.add(createGround());

  // Low-poly mountains far in the back
  const mountains = [
    // [x, z, radius, height, color]
    [-38, -60, 16, 13, 0xa98aa8],
    [-18, -70, 18, 16, 0xb49497],
    [2, -66, 14, 11, 0x9c86b5],
    [22, -72, 18, 17, 0xb08f93],
    [42, -58, 15, 13, 0xa48bb0],
    [-55, -40, 13, 10, 0x9d8bb8],
    [58, -38, 13, 10, 0xa98aa8],
  ];
  for (const [x, z, r, h, color] of mountains) {
    env.add(createMountain(x, z, r, h, color));
  }

  // Clouds
  env.add(createCloud(-26, 13, -42, 1.2));
  env.add(createCloud(6, 15, -48, 1.0));
  env.add(createCloud(30, 12, -40, 1.2));
  env.add(createCloud(-10, 11, -36, 0.7));

  // Green bushes along the back
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x5fbf4a, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 16; i++) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3 + (i % 3) * 0.3, 0), bushMat);
    bush.position.set(-24 + i * 3.2, 0.6, -11 - (i % 2) * 1.2);
    bush.scale.y = 0.75;
    bush.castShadow = true;
    env.add(bush);
  }

  // Palm trees
  env.add(createPalmTree(-17, -12, 8, 0.25));
  env.add(createPalmTree(-21, -4, 9, -0.2));
  env.add(createPalmTree(-9, -16, 7, 0.1));
  env.add(createPalmTree(10, -16, 7.5, -0.15));
  env.add(createPalmTree(18, -12, 8.5, -0.3));
  env.add(createPalmTree(22, -3, 9, 0.2));

  // Colorful flags
  env.add(createFlag(-8, -11, 0x7b5cf0));
  env.add(createFlag(-4.5, -12, 0xf7c548));
  env.add(createFlag(5, -11.5, 0x7b5cf0));
  env.add(createFlag(9, -12.5, 0xf7c548));

  // Stadium lights at the back corners, aimed at the court
  env.add(createStadiumLight(-14, -10, Math.PI / 6));
  env.add(createStadiumLight(14, -10, -Math.PI / 6));

  return env;
}

/** A huge sphere around the scene, colored from deep blue (top) to pale blue (horizon). */
function createSky() {
  const geo = new THREE.SphereGeometry(300, 32, 16);
  const top = new THREE.Color(0x3d9cf0);
  const horizon = new THREE.Color(0xbfe7ff);
  const colors = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / 300); // 0 at horizon, 1 straight up
    const c = horizon.clone().lerp(top, Math.pow(t, 0.6));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
  return new THREE.Mesh(geo, mat);
}

function createGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x86cf62, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.2;
  ground.receiveShadow = true;
  return ground;
}

function createMountain(x, z, radius, height, color) {
  const mountain = new THREE.Mesh(
    new THREE.ConeGeometry(radius, height, 6, 1),
    new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true })
  );
  mountain.position.set(x, height / 2 - 0.5, z);
  mountain.rotation.y = x * 0.1; // vary each mountain a little
  return mountain;
}

function createCloud(x, y, z, scale) {
  const cloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35 });
  const puffs = [
    [0, 0, 0, 3],
    [3, -0.4, 0.3, 2.3],
    [-3, -0.5, 0, 2.2],
    [1.2, 1.4, -0.3, 2.2],
    [-1.4, 1, 0.2, 1.8],
  ];
  for (const [px, py, pz, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), mat);
    puff.position.set(px, py, pz);
    puff.scale.y = 0.7;
    cloud.add(puff);
  }
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(scale);
  return cloud;
}

/** Palm tree: a curved trunk + a ring of drooping leaves. `lean` bends the trunk sideways. */
function createPalmTree(x, z, height, lean) {
  const tree = new THREE.Group();

  // Curved trunk along a smooth path
  const top = new THREE.Vector3(lean * height * 0.4, height, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * height * 0.05, height * 0.4, 0),
    new THREE.Vector3(lean * height * 0.2, height * 0.75, 0),
    top,
  ]);
  const trunk = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 10, 0.28, 6),
    new THREE.MeshStandardMaterial({ color: 0xa8743f, roughness: 0.9, flatShading: true })
  );
  trunk.castShadow = true;
  tree.add(trunk);

  // Leaves: flattened cones fanned around the top, drooping down
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4dbb3c, roughness: 0.8, flatShading: true });
  const leafGeo = new THREE.ConeGeometry(0.6, 3.6, 4);
  leafGeo.translate(0, 1.8, 0); // move the base of the leaf to the origin
  const leafCount = 7;
  for (let i = 0; i < leafCount; i++) {
    const holder = new THREE.Group();
    holder.position.copy(top);
    holder.rotation.y = (i / leafCount) * Math.PI * 2;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(1, 1, 0.2); // flatten into a blade
    leaf.rotation.z = 1.15 + (i % 2) * 0.25; // tip outward and down
    leaf.castShadow = true;
    holder.add(leaf);
    tree.add(holder);
  }

  // Coconuts
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x7a4b25, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), coconutMat);
    const a = (i / 3) * Math.PI * 2;
    nut.position.set(top.x + Math.cos(a) * 0.3, top.y - 0.3, top.z + Math.sin(a) * 0.3);
    tree.add(nut);
  }

  tree.position.set(x, 0, z);
  return tree;
}

function createFlag(x, z, color) {
  const flag = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 4.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.4 })
  );
  pole.position.y = 2.25;
  pole.castShadow = true;
  flag.add(pole);

  // Triangle pennant
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(1.8, -0.55);
  shape.lineTo(0, -1.1);
  shape.closePath();
  const cloth = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide })
  );
  cloth.position.set(0.05, 4.4, 0);
  flag.add(cloth);

  flag.position.set(x, 0, z);
  return flag;
}

function createStadiumLight(x, z, rotY) {
  const light = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b4a8c, roughness: 0.5 });
  const height = 9;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, height, 10), metal);
  pole.position.y = height / 2;
  pole.castShadow = true;
  light.add(pole);

  // Light head: dark frame with 4 glowing panels in a 2x2 grid
  const head = new THREE.Group();
  head.position.y = height + 0.6;
  head.rotation.x = 0.25; // tilt down toward the court
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 0.3), metal);
  head.add(frame);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xf4f6ff });
  for (const px of [-0.55, 0.55]) {
    for (const py of [-0.33, 0.33]) {
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.05), glowMat);
      bulb.position.set(px, py, 0.17);
      head.add(bulb);
    }
  }
  light.add(head);

  light.position.set(x, 0, z);
  light.rotation.y = rotY;
  return light;
}
