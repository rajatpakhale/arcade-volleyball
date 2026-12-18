import { LEFT, RIGHT } from './rally.js';

// Mobile touch controls: one movement joystick per player.
//
// This file only reads fingers and turns them into:
//   - a direction { x, z } (same shape as keyboard input in input.js)
// It never moves characters or touches physics itself.
//
// MULTI-TOUCH: every finger has its own `pointerId`. Each joystick remembers
// the ONE pointerId that started on it and ignores every other finger, so
// two players can use their own controls at the same time without interfering.

// Pushes smaller than this (fraction of the joystick radius) count as "not moving".
const DEAD_ZONE = 0.18;

/** Should we show touch controls? Phones/tablets, or force with ?touch in the URL. */
export function shouldUseTouchControls() {
  const forced = new URLSearchParams(window.location.search).has('touch');
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  return forced || coarsePointer;
}

/**
 * One "floating" virtual joystick.
 *
 * The joystick lives inside a big invisible touch ZONE (one half of the
 * screen). It rests in its corner so players can see it, but wherever a
 * thumb first lands in the zone, the joystick jumps to sit right under it.
 * So you never have to hit a small circle exactly.
 *
 * @param {HTMLElement} zone   the touch area for this player
 * @param {string} colorClass  'blue' or 'red'
 */
function createJoystick(zone, colorClass) {
  const base = document.createElement('div');
  base.className = `joystick ${colorClass}`;
  const knob = document.createElement('div');
  knob.className = 'joystick-knob';
  base.appendChild(knob);
  zone.appendChild(base);

  const state = {
    pointerId: null, // the finger currently controlling this joystick
    centerX: 0, //      where the joystick's center is on screen (pixels)
    centerY: 0,
    x: 0, //            -1 (left) .. +1 (right)
    y: 0, //            -1 (up / forward) .. +1 (down / backward)
  };

  function moveKnob(dxPixels, dyPixels) {
    knob.style.setProperty('--dx', `${dxPixels}px`);
    knob.style.setProperty('--dy', `${dyPixels}px`);
  }

  /** Move the whole joystick so its center is under the finger (kept inside the zone). */
  function placeBaseUnderFinger(event) {
    const zoneRect = zone.getBoundingClientRect();
    const radius = base.offsetWidth / 2;
    const margin = 6;
    const minX = zoneRect.left + radius + margin;
    const maxX = zoneRect.right - radius - margin;
    const minY = zoneRect.top + radius + margin;
    const maxY = zoneRect.bottom - radius - margin;
    state.centerX = Math.min(Math.max(event.clientX, minX), maxX);
    state.centerY = Math.min(Math.max(event.clientY, minY), maxY);

    base.style.left = `${state.centerX - zoneRect.left - radius}px`;
    base.style.top = `${state.centerY - zoneRect.top - radius}px`;
    base.style.right = 'auto';
    base.style.bottom = 'auto';
    base.classList.add('active');
  }

  function update(event) {
    const radius = base.offsetWidth / 2;
    let dx = event.clientX - state.centerX;
    let dy = event.clientY - state.centerY;

    // Keep the knob inside the outer circle.
    const distance = Math.hypot(dx, dy);
    if (distance > radius) {
      dx = (dx / distance) * radius;
      dy = (dy / distance) * radius;
    }
    moveKnob(dx, dy);

    // Turn pixels into -1..1, then apply the dead zone.
    let x = dx / radius;
    let y = dy / radius;
    const length = Math.hypot(x, y); // 0..1
    if (length < DEAD_ZONE) {
      x = 0;
      y = 0;
    } else {
      // Rescale so movement starts smoothly from 0 just outside the dead zone.
      const scale = (length - DEAD_ZONE) / (1 - DEAD_ZONE) / length;
      x *= scale;
      y *= scale;
    }
    state.x = x;
    state.y = y;
  }

  function release() {
    state.pointerId = null;
    state.x = 0;
    state.y = 0;
    knob.classList.add('returning'); // animate the knob back to the center
    moveKnob(0, 0);
    // Send the joystick back to its resting corner (its CSS position).
    base.classList.remove('active');
    base.style.left = '';
    base.style.top = '';
    base.style.right = '';
    base.style.bottom = '';
  }

  zone.addEventListener('pointerdown', (event) => {
    if (state.pointerId !== null) return; // already held by another finger
    event.preventDefault();
    state.pointerId = event.pointerId;
    knob.classList.remove('returning');
    // "Capture" this finger: we keep getting its moves even if it slides
    // out of the zone, and no other element receives them.
    try {
      zone.setPointerCapture(event.pointerId);
    } catch {
      // Not critical: the window listeners below still see the finger lift.
    }
    placeBaseUnderFinger(event);
    update(event);
  });

  zone.addEventListener('pointermove', (event) => {
    if (event.pointerId !== state.pointerId) return; // someone else's finger
    update(event);
  });

  // Finger lifted, or the browser cancelled the touch (system gesture,
  // incoming call...). We listen on the zone AND the whole window, so the
  // joystick can't get stuck even if the lift happens somewhere unexpected.
  const endTouch = (event) => {
    if (event.pointerId !== state.pointerId) return;
    release();
  };
  for (const target of [zone, window]) {
    target.addEventListener('pointerup', endTouch);
    target.addEventListener('pointercancel', endTouch);
  }
  zone.addEventListener('lostpointercapture', endTouch);

  return {
    /** Direction in game terms: screen-up = forward (-z), screen-right = +x. */
    getDirection: () => ({ x: state.x, z: state.y }),
    isHeld: () => state.pointerId !== null,
    release: () => {
      if (state.pointerId !== null) release();
    },
  };
}

/**
 * Builds the mobile controls for local 2-player mode.
 *
 * @returns {{ enabled: boolean, getDirection: (side:number) => {x:number,z:number}, isPortraitBlocked: () => boolean }}
 */
export function createTouchControls() {
  const none = { x: 0, z: 0 };

  if (!shouldUseTouchControls()) {
    // Desktop: no overlay, directions are always zero.
    return {
      enabled: false,
      getDirection: () => none,
      isPortraitBlocked: () => false,
    };
  }

  document.body.classList.add('touch-mode');

  const overlay = document.createElement('div');
  overlay.id = 'touch-controls';

  // Blue: left half of the screen (joystick rests bottom-left).
  const leftZone = document.createElement('div');
  leftZone.className = 'touch-zone left';
  const blueStick = createJoystick(leftZone, 'blue');

  // Red: right half of the screen (joystick rests bottom-right).
  const rightZone = document.createElement('div');
  rightZone.className = 'touch-zone right';
  const redStick = createJoystick(rightZone, 'red');

  overlay.append(leftZone, rightZone);
  document.body.appendChild(overlay);

  // "Please rotate" message, shown by CSS only in portrait.
  const rotate = document.createElement('div');
  rotate.id = 'rotate-message';
  rotate.innerHTML = `
    <div class="rotate-phone"></div>
    <div class="rotate-text">Rotate your device to landscape to play</div>
  `;
  document.body.appendChild(rotate);

  // Block browser gestures that could interrupt play.
  document.addEventListener('contextmenu', (e) => e.preventDefault()); // long-press menu
  document.addEventListener('gesturestart', (e) => e.preventDefault()); // iOS pinch zoom
  document.addEventListener('dblclick', (e) => e.preventDefault()); //     double-tap zoom

  // Try to lock landscape. Most browsers only allow this in fullscreen,
  // so if it fails we simply rely on the rotate message.
  window.addEventListener(
    'pointerdown',
    () => {
      screen.orientation?.lock?.('landscape').catch(() => {});
    },
    { once: true }
  );

  // Safety: let go of both joysticks whenever play is interrupted, so a
  // stick can never stay "held" with no finger on it.
  const releaseAll = () => {
    blueStick.release();
    redStick.release();
  };
  const portraitQuery = window.matchMedia('(orientation: portrait)');
  window.addEventListener('blur', releaseAll); //                app switch / phone call
  document.addEventListener('visibilitychange', releaseAll); //  tab hidden
  window.addEventListener('resize', releaseAll); //              screen size changed
  portraitQuery.addEventListener('change', releaseAll); //       phone rotated

  return {
    enabled: true,
    getDirection: (side) => (side === LEFT ? blueStick : redStick).getDirection(),
    /** True while the phone is upright: the game pauses behind the rotate message. */
    isPortraitBlocked: () => portraitQuery.matches,
  };
}
