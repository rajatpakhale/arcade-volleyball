import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Elemental aura around a player: a ring on the floor that grows brighter as
// the power meter fills. When the power is FULL, element puffs appear and
// swirl around the body, and the ring pulses.
//
// VISUAL ONLY: it never touches the ball, the hit point or the score.
// ---------------------------------------------------------------------------

const PARTICLE_COUNT = 14;
const RISE_HEIGHT = 2.4; // how high the puffs float (inside the player, before scale)

// One shared soft-puff texture (Kenney smoke, CC0) for every aura.
const puffTexture = new THREE.TextureLoader().load('/fx/puff.png');
puffTexture.colorSpace = THREE.SRGBColorSpace;

// How each element's puffs move: swirl speed, rise speed and size.
// (Normal blending, not "glow" blending: on this bright sunny court glowing
// colors all wash out to white, so the four elements would look the same.)
const STYLES = {
  fire: { swirl: 0.6, rise: 1.3, size: 0.55 },
  water: { swirl: 1.1, rise: 0.8, size: 0.5 },
  air: { swirl: 3.2, rise: 1.1, size: 0.45 },
  rock: { swirl: 0.25, rise: 0.55, size: 0.42 }, // slow, heavy dust
};

/**
 * Adds an aura to `player` and returns { setElement, update }.
 * @param {THREE.Object3D} player
 */
export function createElementAura(player) {
  const group = new THREE.Group();
  group.name = 'elementAura';
  player.add(group);

  // --- Floor ring ---------------------------------------------------------
  const ringMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.95, 48), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03; // just above the court, so it doesn't flicker
  group.add(ring);

  // A soft filled disc inside the ring (brighter when READY).
  const discMaterial = ringMaterial.clone();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), discMaterial);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.025;
  group.add(disc);

  // --- Rising puffs ---------------------------------------------------------
  const particles = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const material = new THREE.SpriteMaterial({
      map: puffTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    group.add(sprite);
    particles.push({
      sprite,
      angle: (i / PARTICLE_COUNT) * Math.PI * 2,
      radius: 0.45 + Math.random() * 0.35,
      life: Math.random(), // 0..1, where it is in its rise (spread out so they don't all start together)
      speedJitter: 0.8 + Math.random() * 0.4,
    });
  }

  let style = STYLES.fire;
  let time = 0;
  let puffAmount = 0; // 0 = puffs hidden, 1 = fully shown (fades smoothly)

  return {
    /** Recolor the aura for a new element (called at the start of each match). */
    setElement(element) {
      style = STYLES[element.id] ?? style; // the "mystery" look keeps the last puff style (puffs are hidden then anyway)
      // Rock's brown vanishes on the orange court, so its ring is gold.
      ringMaterial.color.setHex(element.id === 'rock' ? element.glow : element.color);
      discMaterial.color.setHex(element.color);
      particles.forEach((p, i) => {
        p.sprite.material.color.setHex(i % 2 === 0 ? element.color : element.glow);
      });
    },

    /**
     * @param {number} delta   seconds since the last frame
     * @param {number} charge  power meter, 0 (empty) .. 1 (full)
     * @param {boolean} ready  power is ready to use
     */
    update(delta, charge, ready) {
      time += delta;

      // Pulse: 0..1 wave, only when READY.
      const pulse = ready ? 0.5 + 0.5 * Math.sin(time * 7) : 0;

      // Ring and disc get brighter as the meter fills.
      ringMaterial.opacity = 0.12 + 0.45 * charge + 0.3 * pulse;
      discMaterial.opacity = ready ? 0.15 + 0.2 * pulse : 0.08 * charge;
      const ringScale = ready ? 1 + 0.12 * pulse : 1;
      ring.scale.setScalar(ringScale);

      // Puffs: only when the power is full. Fade in fast, fade out a bit slower.
      const fadeSpeed = ready ? 4 : 2.5;
      puffAmount += ((ready ? 1 : 0) - puffAmount) * Math.min(1, delta * fadeSpeed);
      const strength = puffAmount;
      const speedBoost = 1.6;
      for (const p of particles) {
        p.life += (delta * style.rise * p.speedJitter * speedBoost) / RISE_HEIGHT;
        if (p.life > 1) {
          p.life -= 1;
          p.radius = 0.45 + Math.random() * 0.35;
        }
        p.angle += delta * style.swirl * speedBoost;

        // Air spirals inward as it rises, like a little tornado.
        const radius = style === STYLES.air ? p.radius * (1 - 0.5 * p.life) : p.radius;
        p.sprite.position.set(Math.cos(p.angle) * radius, 0.15 + p.life * RISE_HEIGHT, Math.sin(p.angle) * radius);

        // Fade in at the bottom, fade out at the top.
        const fade = Math.sin(p.life * Math.PI);
        p.sprite.material.opacity = fade * strength * 0.85;
        const size = style.size * (0.6 + 0.6 * p.life) * (ready ? 1.25 : 1);
        p.sprite.scale.setScalar(size);
      }
    },
  };
}
