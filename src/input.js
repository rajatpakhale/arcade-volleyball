// Keyboard input: remembers which keys are currently held down.
//
// We use `event.code` (e.g. "KeyW", "ArrowUp") instead of `event.key`
// because it names the physical key, so it works the same on any
// keyboard layout and isn't affected by Caps Lock.

const keysDown = new Set();

// Keys the game uses. We stop the browser's default action for these
// (for example, arrow keys scrolling the page).
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

window.addEventListener('keydown', (event) => {
  if (GAME_KEYS.has(event.code)) event.preventDefault();
  keysDown.add(event.code);
});

window.addEventListener('keyup', (event) => {
  keysDown.delete(event.code);
});

// If the window loses focus (e.g. you alt-tab away), the browser never
// sends the "keyup", so a player would keep running. Clear everything.
window.addEventListener('blur', () => keysDown.clear());

/**
 * Run `callback` once each time `code` is pressed (good for one-off actions
 * like "reset"). Holding the key down does NOT repeat it.
 */
export function onKeyPress(code, callback) {
  window.addEventListener('keydown', (event) => {
    if (event.code === code && !event.repeat) callback();
  });
}

/** Is this key held down right now? */
export function isKeyDown(code) {
  return keysDown.has(code);
}

// Which keys control which player.
export const PLAYER1_KEYS = { forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD' };
export const PLAYER2_KEYS = { forward: 'ArrowUp', backward: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

/**
 * Turns a player's held keys into a direction on the ground.
 * x: -1 (left) .. +1 (right)
 * z: -1 (forward, away from the camera) .. +1 (backward, toward the camera)
 */
export function getMoveDirection(keys) {
  let x = 0;
  let z = 0;
  if (isKeyDown(keys.left)) x -= 1;
  if (isKeyDown(keys.right)) x += 1;
  if (isKeyDown(keys.forward)) z -= 1;
  if (isKeyDown(keys.backward)) z += 1;
  return { x, z };
}
