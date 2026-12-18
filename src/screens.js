// ---------------------------------------------------------------------------
// Phone / tablet screens: the welcome overlay (fullscreen offer) and
// fullscreen helpers. Phones can be held either way: portrait (taller view
// of the court) or landscape. The game never asks you to rotate.
//
// Browser rules this file respects:
//   - Fullscreen may ONLY be requested from a tap (a "user gesture"),
//     never automatically on page load.
//   - iPhone Safari has no Fullscreen API for web pages. Everything still
//     works without it: the player just keeps playing in the browser view.
//   - Nothing here ever blocks the game for good: the welcome overlay
//     always has a button that closes it.
//
// This file never touches gameplay. It only tells main.js when the game
// must be held still (welcome overlay showing) via onBlockChange.
// ---------------------------------------------------------------------------

const root = document.documentElement;

/** Can this browser put the page in fullscreen? (No on iPhone Safari.) */
export function isFullscreenSupported() {
  const canRequest = Boolean(root.requestFullscreen || root.webkitRequestFullscreen);
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false;
  return canRequest && enabled;
}

export function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

/**
 * Fullscreen (no orientation lock: portrait and landscape both work).
 * Must be called from a tap/click.
 * @returns {Promise<boolean>} true if fullscreen started
 */
export async function enterFullscreen() {
  if (!isFullscreenSupported()) return false;
  try {
    const request = root.requestFullscreen
      ? root.requestFullscreen({ navigationUI: 'hide' })
      : root.webkitRequestFullscreen(); // older Safari: no promise
    // Some embedded browsers never answer: give up after 2.5 s instead of waiting forever.
    await Promise.race([request, new Promise((resolve) => setTimeout(resolve, 2500))]);
  } catch {
    return false; // refused (e.g. not from a tap): stay in the browser view
  }
  if (!isFullscreen()) {
    // Old Safari reports fullscreen a moment late; check once more.
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!isFullscreen()) return false;
  }
  return true;
}

export function exitFullscreen() {
  if (!isFullscreen()) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try {
    const result = exit?.call(document);
    result?.catch?.(() => {});
  } catch {
    // ignore
  }
}

export function toggleFullscreen() {
  return isFullscreen() ? (exitFullscreen(), Promise.resolve(false)) : enterFullscreen();
}

/** callback() whenever fullscreen starts or ends (button, Esc, Android back gesture...). */
export function onFullscreenChange(callback) {
  document.addEventListener('fullscreenchange', callback);
  document.addEventListener('webkitfullscreenchange', callback);
}

/** Already running as an installed home-screen app (so already fullscreen-ish)? */
function isInstalledApp() {
  return (
    window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/**
 * Builds the welcome overlay for touch devices.
 * @param {object} options
 * @param {boolean} options.touch  true on phones/tablets (only then are overlays used)
 * @param {(reason: string, blocked: boolean) => void} options.onBlockChange
 *        'welcome': hold the game still while the welcome overlay shows
 * @returns {{ refresh: () => void, showFullscreenProblem: () => void }}
 */
export function createScreens({ touch, onBlockChange }) {
  if (!touch) return { refresh() {}, showFullscreenProblem() {} };

  let welcomeOpen = !isInstalledApp();

  // --- Welcome overlay ------------------------------------------------------
  const welcome = document.createElement('div');
  welcome.className = 'screen-overlay welcome-screen';
  welcome.innerHTML = `
    <div class="screen-panel">
      <div class="screen-ball" aria-hidden="true">🏐</div>
      <h1 class="screen-title">Ready for the match?</h1>
      <p class="screen-text">For the best experience, play in fullscreen.</p>
      <button class="screen-primary" type="button">ENTER FULLSCREEN</button>
      <button class="screen-secondary" type="button">Continue in Browser</button>
    </div>`;
  document.body.appendChild(welcome);

  // --- Small message (e.g. "fullscreen isn't available here") -----------------
  const toast = document.createElement('div');
  toast.className = 'screen-toast';
  document.body.appendChild(toast);
  let toastTimer = 0;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
  }

  // Taps on these screens are only for their buttons: keep them away from the joysticks.
  welcome.addEventListener('pointerdown', (event) => event.stopPropagation());

  function refresh() {
    welcome.classList.toggle('open', welcomeOpen);
    onBlockChange('welcome', welcomeOpen);
  }

  function showFullscreenProblem() {
    showToast(
      isFullscreenSupported()
        ? 'Fullscreen was blocked by the browser. You can keep playing here.'
        : 'Fullscreen isn’t available in this browser. Tip: use “Add to Home Screen” to play fullscreen.'
    );
  }

  welcome.querySelector('.screen-primary').addEventListener('click', async () => {
    welcomeOpen = false;
    refresh();
    if (!(await enterFullscreen())) showFullscreenProblem();
  });
  welcome.querySelector('.screen-secondary').addEventListener('click', () => {
    welcomeOpen = false;
    refresh();
  });
  refresh();

  return { refresh, showFullscreenProblem };
}
