import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Special attack visuals: the glowing elemental ball, its trail, the burst
// when it is hit and the big impact when it lands.
//
// VISUAL ONLY: nothing here moves the ball or decides a point.
// Textures: Kenney "Smoke Particles", Cuzco "Explosion", Cethiel "Fireball"
// and "Water Magic" effects (all CC0, via 3D Valley, see CREDITS.md).
// ---------------------------------------------------------------------------

const loader = new THREE.TextureLoader();
function loadTexture(file) {
  const texture = loader.load(`/fx/${file}`);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const TEX = {
  puff: loadTexture('puff.png'),
  flash: loadTexture('flash.png'),
  burst: loadTexture('burst.png'),
  fireball: loadTexture('fireball.png'),
  swirl: loadTexture('water-swirl.png'),
  splash: loadTexture('water-splash.png'),
  explosionSheet: loadTexture('explosion-sheet.png'),
};

const MAX_PARTICLES = 180;
const MAX_SHARDS = 28;
const MAX_RINGS = 6;

/**
 * @param {THREE.Scene} scene
 */
export function createSpecialEffects(scene) {
  // --- Pools (made once, reused, so no garbage during play) ---------------
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    sprite.visible = false;
    scene.add(sprite);
    particles.push({ sprite, alive: false, velocity: new THREE.Vector3(), life: 0, maxLife: 1, startSize: 1, endSize: 1, gravity: 0, spin: 0, startOpacity: 1 });
  }

  const shardGeometry = new THREE.DodecahedronGeometry(0.16, 0);
  const shardMaterial = new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.9, flatShading: true });
  const shards = [];
  for (let i = 0; i < MAX_SHARDS; i++) {
    const mesh = new THREE.Mesh(shardGeometry, shardMaterial);
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    shards.push({ mesh, alive: false, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
  }

  const rings = [];
  for (let i = 0; i < MAX_RINGS; i++) {
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, alive: false, life: 0, maxLife: 1, endScale: 1 });
  }

  // Fire landing: a flipbook explosion (4 x 4 frames in one image).
  const explosionTexture = TEX.explosionSheet.clone();
  explosionTexture.repeat.set(1 / 4, 1 / 4);
  const explosion = new THREE.Sprite(new THREE.SpriteMaterial({ map: explosionTexture, transparent: true, depthWrite: false }));
  explosion.visible = false;
  scene.add(explosion);
  let explosionTime = -1;
  const EXPLOSION_DURATION = 0.7;

  // Glow that wraps the ball while it is a power ball.
  const ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.puff, transparent: true, depthWrite: false }));
  ballGlow.visible = false;
  scene.add(ballGlow);

  // The power ball currently flying (null = none).
  let powerBall = null; // { element, spawnTimer, time }

  // --- Small helpers --------------------------------------------------------
  function spawnParticle(texture, color, position, velocity, options = {}) {
    const p = particles.find((q) => !q.alive);
    if (!p) return; // pool full: skip (looks the same)
    p.alive = true;
    p.life = 0;
    p.maxLife = options.life ?? 0.5;
    p.startSize = options.size ?? 0.6;
    p.endSize = options.endSize ?? p.startSize * 1.8;
    p.gravity = options.gravity ?? 0;
    p.spin = options.spin ?? (Math.random() - 0.5) * 4;
    p.startOpacity = options.opacity ?? 0.9;
    p.velocity.copy(velocity);
    const m = p.sprite.material;
    m.map = texture;
    m.color.setHex(color);
    m.rotation = Math.random() * Math.PI * 2;
    m.blending = options.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.needsUpdate = true;
    p.sprite.position.copy(position);
    p.sprite.visible = true;
  }

  function spawnRing(position, color, endScale, life = 0.6) {
    const r = rings.find((q) => !q.alive);
    if (!r) return;
    r.alive = true;
    r.life = 0;
    r.maxLife = life;
    r.endScale = endScale;
    r.mesh.material.color.setHex(color);
    r.mesh.position.set(position.x, 0.05, position.z);
    r.mesh.visible = true;
  }

  function spawnShards(position, count, upSpeed) {
    for (let i = 0; i < count; i++) {
      const s = shards.find((q) => !q.alive);
      if (!s) return;
      s.alive = true;
      s.life = 0;
      const angle = Math.random() * Math.PI * 2;
      const out = 2 + Math.random() * 3;
      s.velocity.set(Math.cos(angle) * out, upSpeed * (0.6 + Math.random() * 0.6), Math.sin(angle) * out);
      s.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      s.mesh.position.copy(position);
      s.mesh.scale.setScalar(0.6 + Math.random() * 0.9);
      s.mesh.visible = true;
    }
  }

  const tmp = new THREE.Vector3();
  const randomDirection = (scale) => tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(scale);

  /** A burst of puffs flying out from a point. */
  function burst(position, texture, color, count, speed, options) {
    for (let i = 0; i < count; i++) {
      spawnParticle(texture, color, position, randomDirection(speed * 2).clone(), options);
    }
  }

  // --- Trail: a few particles every frame behind the power ball ------------
  function spawnTrail(element, ballPosition, time) {
    const back = new THREE.Vector3();
    switch (element.id) {
      case 'fire':
        spawnParticle(TEX.fireball, 0xffffff, ballPosition, randomDirection(0.6).clone().setY(0.8), { life: 0.35, size: 0.9, endSize: 0.4, opacity: 1 });
        spawnParticle(TEX.puff, Math.random() < 0.5 ? element.color : element.glow, ballPosition, randomDirection(1).clone().setY(1.2), { life: 0.45, size: 0.5, endSize: 1, opacity: 0.8 });
        break;
      case 'water':
        spawnParticle(TEX.swirl, 0xffffff, ballPosition, back, { life: 0.4, size: 1.1, endSize: 1.6, opacity: 0.9, spin: 8 });
        spawnParticle(TEX.puff, element.glow, ballPosition, randomDirection(1.5).clone(), { life: 0.5, size: 0.35, endSize: 0.15, gravity: 6, opacity: 0.9 });
        break;
      case 'air': {
        // Puffs spin around the ball's path, like a little cyclone.
        const angle = time * 18;
        const offset = new THREE.Vector3(0, Math.cos(angle) * 0.55, Math.sin(angle) * 0.55);
        spawnParticle(TEX.puff, 0xffffff, ballPosition.clone().add(offset), back, { life: 0.45, size: 0.45, endSize: 0.9, opacity: 0.85 });
        spawnParticle(TEX.puff, element.glow, ballPosition, randomDirection(0.5).clone(), { life: 0.35, size: 0.6, endSize: 1.2, opacity: 0.5 });
        break;
      }
      case 'rock':
        spawnParticle(TEX.puff, element.color, ballPosition, randomDirection(0.8).clone(), { life: 0.55, size: 0.5, endSize: 1.1, opacity: 0.7 });
        if (Math.random() < 0.25) spawnShards(ballPosition, 1, 1);
        break;
    }
  }

  // --- Public API -----------------------------------------------------------
  return {
    /** The power shot was just hit: burst at the head and start the trail. */
    powerHit(element, position) {
      const flashTexture = element.id === 'fire' ? TEX.flash : TEX.puff;
      const flashColor = element.id === 'fire' ? 0xffffff : element.glow;
      spawnParticle(flashTexture, flashColor, position, new THREE.Vector3(), { life: 0.3, size: 1.2, endSize: 3.2, opacity: 1, spin: 0 });
      burst(position, TEX.puff, element.color, 10, 2.5, { life: 0.45, size: 0.5, endSize: 1.1 });
      if (element.id === 'rock') spawnShards(position, 5, 4);
      powerBall = { element, spawnTimer: 0, time: 0 };
      ballGlow.material.color.setHex(element.glow);
      ballGlow.material.map = element.id === 'fire' ? TEX.flash : TEX.puff;
      ballGlow.material.needsUpdate = true;
      ballGlow.visible = true;
    },

    /** A normal head hit: a small white puff where the ball met the head. */
    normalHit(position) {
      spawnParticle(TEX.puff, 0xffffff, position, new THREE.Vector3(0, 0.5, 0), { life: 0.25, size: 0.5, endSize: 1.3, opacity: 0.9, spin: 0 });
      burst(position, TEX.puff, 0xfff3c4, 4, 1.6, { life: 0.3, size: 0.25, endSize: 0.5, opacity: 0.8 });
    },

    /** The ball hit the court: a little ring of dust. */
    ballLanded(position) {
      const ground = new THREE.Vector3(position.x, 0.25, position.z);
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        spawnParticle(TEX.puff, 0xf3d9b8, ground, new THREE.Vector3(Math.cos(angle) * 2.2, 0.6, Math.sin(angle) * 2.2), { life: 0.5, size: 0.4, endSize: 0.9, opacity: 0.7 });
      }
      spawnRing(ground, 0xffffff, 1.6, 0.35);
    },

    /**
     * Point celebration: confetti puffs bursting up around the winner.
     * @param {THREE.Vector3} position  winner's position
     * @param {number[]} colors          e.g. team color + element colors
     */
    celebrate(position, colors) {
      for (let i = 0; i < 26; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.5 + Math.random() * 2.5;
        const start = new THREE.Vector3(position.x, 2.6, position.z);
        spawnParticle(TEX.puff, colors[i % colors.length], start, new THREE.Vector3(Math.cos(angle) * speed, 5 + Math.random() * 4, Math.sin(angle) * speed), { life: 1.1, size: 0.28, endSize: 0.18, gravity: 12, opacity: 1 });
      }
      spawnRing(new THREE.Vector3(position.x, 0, position.z), colors[0], 2.2, 0.6);
    },

    /** Is a power ball flying right now? */
    isPowerBallActive: () => powerBall !== null,

    /** The power ball hit the court: big element impact. */
    powerLanded(position) {
      if (!powerBall) return;
      const element = powerBall.element;
      const ground = new THREE.Vector3(position.x, 0.3, position.z);
      spawnRing(ground, element.id === 'rock' ? element.glow : element.color, 4.5);
      switch (element.id) {
        case 'fire':
          explosion.position.set(position.x, 1.3, position.z);
          explosion.scale.setScalar(3.6);
          explosion.visible = true;
          explosionTime = 0;
          burst(ground, TEX.puff, element.glow, 14, 3, { life: 0.6, size: 0.6, endSize: 1.6, gravity: -2 });
          break;
        case 'water':
          spawnParticle(TEX.splash, 0xffffff, ground.clone().setY(0.9), new THREE.Vector3(), { life: 0.6, size: 2.2, endSize: 3.6, opacity: 1, spin: 0 });
          spawnParticle(TEX.swirl, 0xffffff, ground.clone().setY(0.6), new THREE.Vector3(), { life: 0.7, size: 2.6, endSize: 4.2, opacity: 0.9, spin: 6 });
          for (let i = 0; i < 18; i++) {
            const angle = (i / 18) * Math.PI * 2;
            spawnParticle(TEX.puff, element.glow, ground, new THREE.Vector3(Math.cos(angle) * 3, 6 + Math.random() * 3, Math.sin(angle) * 3), { life: 0.8, size: 0.35, endSize: 0.2, gravity: 18 });
          }
          break;
        case 'air':
          spawnRing(ground, 0xffffff, 3, 0.5);
          for (let i = 0; i < 20; i++) {
            const angle = (i / 20) * Math.PI * 2;
            const radius = 0.4 + (i % 4) * 0.3;
            const start = ground.clone().add(new THREE.Vector3(Math.cos(angle) * radius, i * 0.12, Math.sin(angle) * radius));
            spawnParticle(TEX.puff, i % 2 ? 0xffffff : element.glow, start, new THREE.Vector3(-Math.sin(angle) * 4, 2.5, Math.cos(angle) * 4), { life: 0.7, size: 0.6, endSize: 1.4, opacity: 0.8 });
          }
          break;
        case 'rock':
          spawnShards(ground, 14, 7);
          burst(ground, TEX.puff, element.color, 14, 2.5, { life: 0.8, size: 0.8, endSize: 2, opacity: 0.75 });
          spawnRing(ground, element.color, 3, 0.8);
          break;
      }
      this.endPowerBall();
    },

    /** Stop the power look (the ball was returned, or a new serve). */
    endPowerBall() {
      powerBall = null;
      ballGlow.visible = false;
    },

    /** Call every frame. */
    update(delta, ballPosition) {
      // Power ball: glow + trail.
      if (powerBall) {
        powerBall.time += delta;
        ballGlow.position.copy(ballPosition);
        ballGlow.scale.setScalar(1.7 + Math.sin(powerBall.time * 20) * 0.15);
        ballGlow.material.opacity = 0.75;
        powerBall.spawnTimer -= delta;
        while (powerBall.spawnTimer <= 0) {
          spawnTrail(powerBall.element, ballPosition, powerBall.time);
          powerBall.spawnTimer += 1 / 50; // 50 trail puffs per second
        }
      }

      for (const p of particles) {
        if (!p.alive) continue;
        p.life += delta;
        const t = p.life / p.maxLife;
        if (t >= 1) {
          p.alive = false;
          p.sprite.visible = false;
          continue;
        }
        p.velocity.y -= p.gravity * delta;
        p.sprite.position.addScaledVector(p.velocity, delta);
        p.sprite.scale.setScalar(p.startSize + (p.endSize - p.startSize) * t);
        p.sprite.material.rotation += p.spin * delta;
        p.sprite.material.opacity = p.startOpacity * (1 - t * t);
      }

      for (const s of shards) {
        if (!s.alive) continue;
        s.life += delta;
        s.velocity.y -= 22 * delta;
        s.mesh.position.addScaledVector(s.velocity, delta);
        s.mesh.rotation.x += s.spin.x * delta;
        s.mesh.rotation.y += s.spin.y * delta;
        if (s.mesh.position.y < 0.12) {
          // Land and stop, then disappear after a moment.
          s.mesh.position.y = 0.12;
          s.velocity.set(0, 0, 0);
          s.spin.set(0, 0, 0);
        }
        if (s.life > 1.4) {
          s.alive = false;
          s.mesh.visible = false;
        }
      }

      for (const r of rings) {
        if (!r.alive) continue;
        r.life += delta;
        const t = r.life / r.maxLife;
        if (t >= 1) {
          r.alive = false;
          r.mesh.visible = false;
          continue;
        }
        r.mesh.scale.setScalar(0.3 + r.endScale * Math.sqrt(t));
        r.mesh.material.opacity = 0.9 * (1 - t);
      }

      if (explosionTime >= 0) {
        explosionTime += delta;
        const frame = Math.min(15, Math.floor((explosionTime / EXPLOSION_DURATION) * 16));
        explosionTexture.offset.set((frame % 4) / 4, 1 - (Math.floor(frame / 4) + 1) / 4);
        if (explosionTime >= EXPLOSION_DURATION) {
          explosionTime = -1;
          explosion.visible = false;
        }
      }
    },
  };
}
