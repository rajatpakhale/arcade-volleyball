// ---------------------------------------------------------------------------
// Phone / tablet screens: the welcome overlay (fullscreen offer), the
// "rotate your device" overlay, and fullscreen helpers.
//
// Browser rules this file respects:
//   - Fullscreen and orientation lock may ONLY be requested from a tap
//     (a "user gesture"), never automatically on page load.
//   - iPhone Safari has no Fullscreen API for web pages, and orientation
//     lock is not supported there either. Everything still works without
//     them: the player just keeps playing in the normal browser view.
//   - Nothing here ever blocks the game for good: every overlay has a button
//     that closes it, and the rotate overlay also closes by itself in landscape.
//
// This file never touches gameplay. It only tells main.js when the game
// must be held still (welcome / rotate overlay showing) via onBlockChange.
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
 * Fullscreen + landscape lock. Must be called from a tap/click.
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
  try {
    // Android Chrome allows this only while fullscreen. Others just refuse.
    await screen.orientation?.lock?.('landscape');
  } catch {
    // Not supported or not allowed: the rotate overlay still guides the player.
  }
  return true;
}

export function exitFullscreen() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    // ignore
  }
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
 * Builds the welcome + rotate overlays for touch devices.
 * @param {object} options
 * @param {boolean} options.touch  true on phones/tablets (only then are overlays used)
 * @param {(reason: string, blocked: boolean) => void} options.onBlockChange
 *        'welcome' / 'orientation': hold the game still while that overlay shows
 * @returns {{ refresh: () => void, showFullscreenProblem: () => void }}
 */
export function createScreens({ touch, onBlockChange }) {
  if (!touch) return { refresh() {}, showFullscreenProblem() {} };

  const portraitQuery = window.matchMedia('(orientation: portrait)');
  let welcomeOpen = !isInstalledApp();
  let portraitAccepted = false; // player chose "Continue in portrait"

  // --- Welcome overlay ------------------------------------------------------
  const welcome = document.createElement('div');
  welcome.className = 'screen-overlay welcome-screen';
  welcome.innerHTML = `
    <div class="screen-panel">
      <div class="screen-ball" aria-hidden="true">🏐</div>
      <h1 class="screen-title">Ready for the match?</h1>
      <p class="screen-text">For the best experience, play in fullscreen landscape mode.</p>
      <button class="screen-primary" type="button">ENTER FULLSCREEN</button>
      <button class="screen-secondary" type="button">Continue in Browser</button>
    </div>`;
  document.body.appendChild(welcome);

  // --- Rotate overlay (portrait) --------------------------------------------
  const rotate = document.createElement('div');
  rotate.className = 'screen-overlay rotate-screen';
  rotate.innerHTML = `
    <div class="screen-panel">
      <div class="rotate-phone" aria-hidden="true"><div class="rotate-phone-court"></div></div>
      <h1 class="screen-title">ROTATE YOUR DEVICE</h1>
      <p class="screen-text">For the best gameplay experience, turn your phone sideways.</p>
      <button class="screen-secondary" type="button">Continue in portrait</button>
    </div>`;
  document.body.appendChild(rotate);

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
  for (const overlay of [welcome, rotate]) {
    overlay.addEventListener('pointerdown', (event) => event.stopPropagation());
  }

  function refresh() {
    const rotateOpen = !welcomeOpen && portraitQuery.matches && !portraitAccepted;
    welcome.classList.toggle('open', welcomeOpen);
    rotate.classList.toggle('open', rotateOpen);
    onBlockChange('welcome', welcomeOpen);
    onBlockChange('orientation', rotateOpen);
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
  rotate.querySelector('.screen-secondary').addEventListener('click', () => {
    portraitAccepted = true;
    refresh();
  });

  // Landscape again? The rotate overlay closes by itself.
  portraitQuery.addEventListener('change', refresh);
  refresh();

  return { refresh, showFullscreenProblem };
}
