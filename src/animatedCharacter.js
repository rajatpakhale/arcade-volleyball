import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCharacter } from './character.js';

// ---------------------------------------------------------------------------
// Animated 3D Valley characters (Gobkit chibi fighters with Quaternius clips).
//
// IMPORTANT: this file is VISUAL ONLY.
// The head hitbox follows `player.userData.head`, which is an invisible marker
// at the SAME spot as the old character's head (y = 1.55 inside the player).
// The model and its animations never move that marker, so ball hits work
// exactly like before, however much the character bounces or jumps.
// ---------------------------------------------------------------------------

// Where the hit point sits inside the player (same as character.js's head).
const HEAD_ANCHOR_Y = 1.55;

// Faster than this (units per second) counts as running instead of standing.
const MOVING_SPEED = 0.4;
// Faster than this switches from jogging to sprinting.
const SPRINT_SPEED = 4;
// How long (seconds) one animation blends into the next.
const BLEND_TIME = 0.2;

const loader = new GLTFLoader();

/**
 * Creates a player that shows an animated model.
 * Until the model has loaded (or if it fails to load) the old chibi is shown.
 *
 * @param {object} options
 * @param {string} options.url        the .glb file, e.g. '/models/player-blue.glb'
 * @param {number} options.color      team color, used by the fallback chibi
 * @param {boolean} [options.makeBlue] repaint the model's red clothes blue
 * @returns {THREE.Group} the player (feet at y = 0, faces +Z, like before)
 */
export function createAnimatedCharacter({ url, color, makeBlue = false }) {
  const player = new THREE.Group();

  // 1. The invisible head marker the hitbox follows (never animated).
  const headAnchor = new THREE.Object3D();
  headAnchor.position.y = HEAD_ANCHOR_Y;
  player.add(headAnchor);
  player.userData.head = headAnchor;

  // 2. Everything you SEE sits in this group. Jumps move only this group,
  //    never the head marker above, so jumping never changes a hit.
  const visual = new THREE.Group();
  player.add(visual);

  // The old chibi, shown while the model loads.
  const fallback = createCharacter(color);
  visual.add(fallback);

  // Visual jump state (see jump()).
  const hop = { time: -1, duration: 0.5, height: 0 };

  // 3. Animation state, filled in once the model arrives.
  const anim = {
    mixer: null,
    actions: {}, //       clip name -> AnimationAction
    current: null, //     the action playing now
    oneShot: null, //     a one-time move (e.g. casting a spell) playing over the run/idle
    lastPosition: new THREE.Vector3(),
    hasLastPosition: false,
    smoothSpeed: 0,
  };

  loader.load(
    url,
    (gltf) => {
      const model = gltf.scene;
      model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false; // animated bones can leave the bind-pose box
        const material = obj.material;
        material.roughness = 0.62; // a little sheen instead of fully matte
        material.metalness = 0;
        if (makeBlue && material.map) material.map = repaintRedAsBlue(material.map);
        material.needsUpdate = true;
      });

      anim.mixer = new THREE.AnimationMixer(model);
      // When a one-time move ends, go back to idle / jog / sprint.
      anim.mixer.addEventListener('finished', (event) => {
        if (event.action !== anim.oneShot) return;
        anim.oneShot = null;
        event.action.fadeOut(BLEND_TIME);
        anim.current = null; // pick the right run/idle clip next frame
      });
      for (const clip of gltf.animations) {
        // Some clip names appear twice: keep the first one.
        if (!anim.actions[clip.name]) anim.actions[clip.name] = anim.mixer.clipAction(clip);
      }

      // Strike the idle pose, then size the model so its head lines up
      // with the hit point (measured in that pose).
      play(anim, 'Idle');
      anim.mixer.update(0);
      fitModel(model);

      visual.remove(fallback);
      visual.add(model);
    },
    undefined,
    (error) => {
      // Keep the chibi if the file can't be loaded: the game still works.
      console.warn(`Could not load ${url}, using the classic character.`, error);
    }
  );

  // Called every frame from the game loop.
  player.userData.animation = {
    update(delta) {
      updateHop(delta);
      if (!anim.mixer) return;

      // How fast is the player moving? (Measured, so it works for keys,
      // joysticks and the CPU alike, without touching movement code.)
      if (anim.hasLastPosition && delta > 0) {
        const dx = player.position.x - anim.lastPosition.x;
        const dz = player.position.z - anim.lastPosition.z;
        const speed = Math.hypot(dx, dz) / delta;
        anim.smoothSpeed += (speed - anim.smoothSpeed) * Math.min(1, delta * 12);
      }
      anim.lastPosition.copy(player.position);
      anim.hasLastPosition = true;

      if (!anim.oneShot) {
        if (anim.smoothSpeed > SPRINT_SPEED) play(anim, 'Sprint');
        else if (anim.smoothSpeed > MOVING_SPEED) play(anim, 'Jog');
        else play(anim, 'Idle');
      }

      anim.mixer.update(delta);
    },

    /**
     * Play a clip once (e.g. 'Cast a spell'), then go back to idle / running.
     * @param {number} [speed] playback speed (2 = twice as fast)
     */
    playOnce(name, speed = 1, repetitions = 1) {
      const action = anim.actions[name];
      if (!action) return;
      action.setLoop(THREE.LoopRepeat, repetitions); // repeat N times, then "finished"
      if (repetitions === 1) action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.timeScale = speed;
      action.reset().setEffectiveWeight(1).fadeIn(0.1).play();
      if (anim.current && anim.current !== action) anim.current.fadeOut(0.1);
      if (anim.oneShot && anim.oneShot !== action) anim.oneShot.fadeOut(0.1);
      anim.current = action;
      anim.oneShot = action;
    },

    /**
     * A visual hop: the body jumps up and lands with a little squash.
     * The hit point does NOT move (it isn't inside the jumping group).
     * @param {number} height    peak height in player units (e.g. 0.4)
     * @param {number} duration  seconds in the air
     */
    jump(height = 0.4, duration = 0.5) {
      hop.time = 0;
      hop.height = height;
      hop.duration = duration;
    },

    /** True while a hop is playing. */
    isJumping: () => hop.time >= 0,

    /** How high the body is lifted right now (player units, 0 on the ground). */
    hopHeight: () => visual.position.y,

    /** Forget the last position (after a teleport, e.g. a new serve). */
    resetMotion() {
      anim.hasLastPosition = false;
      anim.smoothSpeed = 0;
    },
  };

  /**
   * Moves the visible body for the hop: a short crouch, up, down, then a
   * squash on landing. Times are fractions of the hop (0 = start, 1 = end).
   */
  function updateHop(delta) {
    if (hop.time < 0) return;
    hop.time += delta;
    const t = hop.time / hop.duration;
    let y = 0;
    let squash = 1; // < 1 = flatter and wider, > 1 = taller and thinner
    if (t < 0.15) {
      squash = 1 - 0.12 * Math.sin((t / 0.15) * Math.PI); //    crouch (anticipation)
    } else if (t < 0.85) {
      const air = (t - 0.15) / 0.7; //                           0..1 in the air
      y = hop.height * Math.sin(air * Math.PI);
      squash = 1 + 0.08 * Math.sin(air * Math.PI); //           stretch while flying
    } else if (t < 1) {
      squash = 1 - 0.1 * Math.sin(((t - 0.85) / 0.15) * Math.PI); // landing squash
    } else {
      hop.time = -1; // done
    }
    visual.position.y = y;
    visual.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
  }

  return player;
}

/** Blend smoothly into the clip called `name` (does nothing if it's already playing). */
function play(anim, name) {
  const next = anim.actions[name];
  if (!next || next === anim.current) return;
  next.reset().setEffectiveWeight(1).fadeIn(BLEND_TIME).play();
  if (anim.current) anim.current.fadeOut(BLEND_TIME);
  anim.current = next;
}

/**
 * Sizes and places the model (in its current pose) so that:
 *   - its feet stand on y = 0, and
 *   - the middle of its head sits exactly on the hit point (HEAD_ANCHOR_Y),
 * so the ball visibly bounces off the head, like with the old chibi.
 */
function fitModel(model) {
  model.updateMatrixWorld(true);

  // The head bone is the highest bone (it sits at the base of the head).
  const bones = [];
  model.traverse((obj) => obj.isBone && bones.push(obj));
  const bonePos = (bone) => bone.getWorldPosition(new THREE.Vector3());
  const headBone = bones.reduce((best, bone) => (bonePos(bone).y > bonePos(best).y ? bone : best));

  // The body in this pose: lowest point = feet, highest point = top of the head.
  let feetY = Infinity;
  let topY = -Infinity;
  model.traverse((obj) => {
    if (!obj.isSkinnedMesh) return;
    obj.computeBoundingBox(); // follows the bones (current pose)
    const box = obj.boundingBox.clone().applyMatrix4(obj.matrixWorld);
    feetY = Math.min(feetY, box.min.y);
    topY = Math.max(topY, box.max.y);
  });

  // The middle of the head: halfway between the head bone and the top.
  const headCenter = bonePos(headBone);
  headCenter.y = (headCenter.y + topY) / 2;

  const scale = HEAD_ANCHOR_Y / (headCenter.y - feetY);
  model.scale.multiplyScalar(scale);
  // Head straight above the player's center, feet on the floor.
  model.position.set(-headCenter.x * scale, -feetY * scale, -headCenter.z * scale);
}

/**
 * Makes a copy of the texture with every strong red pixel turned blue,
 * so the Street Brawler wears the blue team's color. Skin, black and white stay.
 */
function repaintRedAsBlue(texture) {
  const image = texture.image;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    // "Red" = red is clearly the strongest channel and the color is saturated.
    const isRed = max === r && max > 60 && (max - min) / max > 0.45 && g < r * 0.6 && b < r * 0.6;
    if (isRed) {
      // Swap red into blue, keep the brightness: dark red -> dark blue.
      data[i] = Math.round(g * 0.6);
      data[i + 1] = Math.round(r * 0.42 + g * 0.2);
      data[i + 2] = r;
    }
  }
  ctx.putImageData(pixels, 0, 0);

  const repainted = new THREE.CanvasTexture(canvas);
  repainted.flipY = texture.flipY;
  repainted.colorSpace = texture.colorSpace;
  repainted.wrapS = texture.wrapS;
  repainted.wrapT = texture.wrapT;
  repainted.magFilter = texture.magFilter;
  repainted.minFilter = texture.minFilter;
  repainted.channel = texture.channel;
  texture.dispose(); // free the original red texture
  return repainted;
}
