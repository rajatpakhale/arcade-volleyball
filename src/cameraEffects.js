import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Short camera moments: a shake on big impacts and a small push-in toward
// a point during special attacks. Both fade out by themselves, and the camera
// always returns EXACTLY to its normal gameplay position.
// ---------------------------------------------------------------------------

/**
 * @param {THREE.PerspectiveCamera} camera
 */
export function createCameraEffects(camera) {
  const basePosition = new THREE.Vector3(); // the normal gameplay camera
  const baseTarget = new THREE.Vector3(); //   where it normally looks
  const shake = { time: 0, duration: 0, strength: 0 };
  const zoom = { time: 0, duration: 0, amount: 0, point: new THREE.Vector3() };
  // Wide view: the camera backs away a little to show the whole court
  // (during power spikes). 0 = normal, 1 = fully zoomed out.
  const wide = { on: false, amount: 0 };
  const WIDE_PULL_BACK = 0.22; // 22% farther away when fully zoomed out

  const offset = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const towardPoint = new THREE.Vector3();

  return {
    /** Remember the normal camera (call after the camera is fitted to the screen). */
    setBase(position, target) {
      basePosition.copy(position);
      baseTarget.copy(target);
    },

    /** Quick random shake. strength ~0.1 (light) .. 0.4 (huge). */
    shake(strength, duration = 0.35) {
      // A new shake never makes a stronger one weaker.
      if (shake.time < shake.duration && shake.strength > strength) return;
      shake.time = 0;
      shake.duration = duration;
      shake.strength = strength;
    },

    /**
     * Slight push-in toward `point` and back. amount = fraction of the way
     * (0.06 = 6% closer), small enough that the whole court stays in view.
     */
    emphasize(point, amount = 0.06, duration = 0.7) {
      zoom.time = 0;
      zoom.duration = duration;
      zoom.amount = amount;
      zoom.point.copy(point);
    },

    /** Zoom out to show the whole court (true), or come back (false). */
    setWide(on) {
      wide.on = on;
    },

    update(delta) {
      offset.set(0, 0, 0);
      lookAt.copy(baseTarget);

      // Wide view: ease out quickly, ease back in gently.
      const wideSpeed = wide.on ? 5 : 2.2;
      wide.amount += ((wide.on ? 1 : 0) - wide.amount) * Math.min(1, delta * wideSpeed);
      if (wide.amount > 0.0005) {
        offset.addScaledVector(towardPoint.subVectors(basePosition, baseTarget), WIDE_PULL_BACK * wide.amount);
      } else {
        wide.amount = 0;
      }

      // Push-in: rises quickly, then eases back out (a smooth "bump").
      if (zoom.time < zoom.duration) {
        zoom.time += delta;
        const t = Math.min(zoom.time / zoom.duration, 1);
        const curve = Math.sin(Math.PI * t) ** 2 * zoom.amount;
        towardPoint.subVectors(zoom.point, basePosition).multiplyScalar(curve);
        offset.add(towardPoint);
        lookAt.lerp(zoom.point, curve * 0.5);
      }

      // Shake: random wobble that fades to zero.
      if (shake.time < shake.duration) {
        shake.time += delta;
        const fade = 1 - Math.min(shake.time / shake.duration, 1);
        const s = shake.strength * fade * fade;
        offset.x += (Math.random() - 0.5) * 2 * s;
        offset.y += (Math.random() - 0.5) * 2 * s;
      }

      camera.position.copy(basePosition).add(offset);
      camera.lookAt(lookAt);
    },
  };
}
