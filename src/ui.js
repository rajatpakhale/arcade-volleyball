import { LEFT, RIGHT } from './rally.js';

// On-screen UI drawn with plain HTML on top of the 3D canvas:
//   - scoreboard (top of the screen)
//   - point announcement ("Blue scores!")
//   - match-over screen with a Restart Match button
//   - Play/Pause button (middle of the scoreboard) and the pause screen
//
// This file only SHOWS things. The scoring rules live in rally.js / match.js.

// Display names. Red becomes "CPU" in Player vs Computer mode (see setMode).
const NAMES = { [LEFT]: 'Blue', [RIGHT]: 'Red' };
const CLASSES = { [LEFT]: 'blue', [RIGHT]: 'red' };

/**
 * Builds the UI and returns functions to update it.
 * @param {object} options
 * @param {number} options.pointsToWin
 * @param {() => void} options.onRestart     called when Restart Match is clicked
 * @param {() => void} options.onToggleMode  called when the mode button is clicked
 * @param {object} options.sound             the sound system (for the on/off + volume controls)
 * @param {() => void} options.onTogglePause      called by the Play/Pause button and Resume Match
 * @param {() => void} options.onToggleFullscreen called by the fullscreen buttons (touch screens)
 */
export function createUI({ pointsToWin, onRestart, onToggleMode, sound, onTogglePause, onToggleFullscreen }) {
  const root = document.createElement('div');
  root.id = 'ui';
  root.innerHTML = `
    <div class="scoreboard">
      <div class="score-side">
        <div class="score-card blue">
          <span class="score-name">BLUE</span>
          <span class="score-value" data-side="blue">0</span>
        </div>
        ${powerMeterHTML('blue')}
      </div>
      <div class="score-middle">
        <button class="pause-button" type="button" title="Pause (P)" aria-label="Pause match">${PAUSE_ICON}</button>
        <div class="score-target">FIRST TO <strong>${pointsToWin}</strong></div>
      </div>
      <div class="score-side">
        <div class="score-card red">
          <span class="score-value" data-side="red">0</span>
          <span class="score-name red-name">RED</span>
        </div>
        ${powerMeterHTML('red')}
      </div>
    </div>


    <div class="sound-control">
      <button class="sound-button" type="button" title="Sound on/off (N)" aria-label="Sound on/off"></button>
      <input class="sound-volume" type="range" min="0" max="100" step="5" aria-label="Volume" />
    </div>

    <div class="hud-right">
      <button class="fullscreen-button hidden" type="button" title="Fullscreen" aria-label="Enter fullscreen">${FULLSCREEN_ICON}</button>
      <button class="mode-button" type="button" title="Switch mode (M)"></button>
    </div>

    <div class="announcement"></div>
    <div class="screen-tint"></div>

    <div class="pause-screen hidden">
      <div class="pause-panel">
        <div class="pause-title">MATCH PAUSED</div>
        <button class="resume-button" type="button">▶ Resume Match</button>
        <div class="pause-row">
          <button class="pause-sound-button" type="button"></button>
          <button class="pause-fullscreen-button hidden" type="button"></button>
        </div>
      </div>
    </div>

    <div class="match-over hidden">
      <div class="match-over-panel">
        <div class="match-over-title">MATCH OVER</div>
        <div class="match-over-winner"></div>
        <div class="match-over-score"></div>
        <button class="restart-button" type="button">Restart Match</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const scoreEls = {
    [LEFT]: root.querySelector('[data-side="blue"]'),
    [RIGHT]: root.querySelector('[data-side="red"]'),
  };
  const announcement = root.querySelector('.announcement');
  const screenTint = root.querySelector('.screen-tint');
  const scoreCards = {
    [LEFT]: root.querySelector('.score-card.blue'),
    [RIGHT]: root.querySelector('.score-card.red'),
  };
  const matchOver = root.querySelector('.match-over');
  const winnerText = root.querySelector('.match-over-winner');
  const finalScore = root.querySelector('.match-over-score');
  const restartButton = root.querySelector('.restart-button');
  const modeButton = root.querySelector('.mode-button');
  const redName = root.querySelector('.red-name');
  const powerEls = {
    [LEFT]: root.querySelector('.power-meter[data-side="blue"]'),
    [RIGHT]: root.querySelector('.power-meter[data-side="red"]'),
  };

  // --- Play / Pause -----------------------------------------------------------
  const pauseButton = root.querySelector('.pause-button');
  const pauseScreen = root.querySelector('.pause-screen');
  const pauseSoundButton = root.querySelector('.pause-sound-button');
  const fullscreenButton = root.querySelector('.fullscreen-button');
  const pauseFullscreenButton = root.querySelector('.pause-fullscreen-button');
  pauseButton.addEventListener('click', () => {
    pauseButton.blur();
    onTogglePause();
  });
  root.querySelector('.resume-button').addEventListener('click', (event) => {
    event.currentTarget.blur();
    onTogglePause();
  });
  pauseSoundButton.addEventListener('click', () => {
    pauseSoundButton.blur();
    sound.toggle();
  });
  for (const button of [fullscreenButton, pauseFullscreenButton]) {
    button.addEventListener('click', () => {
      button.blur();
      onToggleFullscreen();
    });
  }
  // Touches on buttons must never also grab a joystick underneath.
  for (const el of root.querySelectorAll('button, .sound-control, .pause-screen')) {
    el.addEventListener('pointerdown', (event) => event.stopPropagation());
  }

  modeButton.addEventListener('click', () => {
    modeButton.blur(); // keep keyboard keys going to the game
    onToggleMode();
  });

  // --- Sound on/off + master volume --------------------------------------
  const soundButton = root.querySelector('.sound-button');
  const soundVolume = root.querySelector('.sound-volume');
  function showSoundSettings({ enabled, volume }) {
    soundButton.textContent = enabled && volume > 0 ? '🔊' : '🔇';
    soundButton.classList.toggle('off', !enabled || volume === 0);
    soundVolume.value = Math.round(volume * 100);
    pauseSoundButton.textContent = enabled && volume > 0 ? '🔊 Sound: ON' : '🔇 Sound: OFF';
  }
  showSoundSettings(sound.getSettings());
  sound.onChange(showSoundSettings);
  soundButton.addEventListener('click', () => {
    soundButton.blur();
    sound.toggle();
  });
  soundVolume.addEventListener('input', () => sound.setVolume(soundVolume.value / 100));
  soundVolume.addEventListener('change', () => soundVolume.blur()); // keys go back to the game

  restartButton.addEventListener('click', () => {
    restartButton.blur(); // so Space/Enter go back to the game, not the button
    onRestart();
  });

  // Restart a CSS animation on an element (remove class, force reflow, add back).
  function replayAnimation(el, className) {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  return {
    /** Show which mode we're in: 'ai' (Player vs CPU) or '2p' (2 Players). */
    setMode(mode) {
      const vsCpu = mode === 'ai';
      NAMES[RIGHT] = vsCpu ? 'CPU' : 'Red';
      redName.textContent = vsCpu ? 'CPU' : 'RED';
      modeButton.textContent = vsCpu ? 'VS CPU' : '2 PLAYERS';
    },

    /** Show the current score. `scoredSide` (optional) gets a little bump animation. */
    updateScore(match, scoredSide = null) {
      scoreEls[LEFT].textContent = match.score[LEFT];
      scoreEls[RIGHT].textContent = match.score[RIGHT];
      if (scoredSide !== null) {
        replayAnimation(scoreEls[scoredSide], 'bump');
        replayAnimation(scoreCards[scoredSide], 'celebrate'); // the card flashes and grows
      }
    },

    /** Big "POINT! Blue scores" banner in the middle of the screen. */
    showPointAnnouncement(side) {
      announcement.innerHTML = `<span class="announcement-big">POINT!</span><span class="announcement-small">${NAMES[side]} scores</span>`;
      announcement.className = `announcement point ${CLASSES[side]}`;
      replayAnimation(announcement, 'show');
    },

    /** Show a player's current element next to their power bar ("❓ RANDOM" while charging). */
    setElement(side, element) {
      const el = powerEls[side];
      el.querySelector('.power-element').textContent = `${element.icon} ${element.name}`;
      el.style.setProperty('--element-color', element.css);
      el.title = element.attack;
    },

    /** Banner when a power fills and its random element is revealed: "🔥 BLUE GOT FIRE!". */
    showPowerReadyAnnouncement(side, element) {
      const team = side === LEFT ? 'BLUE' : 'RED';
      announcement.textContent = `${element.icon} ${team} GOT ${element.name}!`;
      announcement.className = 'announcement power-ready';
      announcement.style.setProperty('--element-color', element.css);
      replayAnimation(announcement, 'show');
    },

    /**
     * Fill a player's power bar. charge: 0..1.
     * state: 'charging' or 'armed' (full: the next head hit is a power spike).
     */
    updatePower(side, charge, state) {
      const el = powerEls[side];
      el.style.setProperty('--charge', state === 'armed' ? '1' : charge.toFixed(3));
      if (el.dataset.state === state) return; // nothing changed: skip the DOM work
      el.dataset.state = state;
      el.classList.toggle('armed', state === 'armed');
      const labels = { charging: 'POWER', armed: '⚡ POWER SPIKE READY!' };
      el.querySelector('.power-label').textContent = labels[state];
    },

    /** Big attack-name banner, e.g. "🔥 INFERNO STRIKE!", in the element's color. */
    showAttackAnnouncement(element) {
      announcement.textContent = `${element.icon} ${element.attack.toUpperCase()}!`;
      announcement.className = 'announcement attack';
      announcement.style.setProperty('--element-color', element.css);
      replayAnimation(announcement, 'show');
    },

    /** A quick full-screen color flash, e.g. the element color on a big impact. */
    flashScreen(cssColor, strength = 0.35) {
      screenTint.style.setProperty('--tint', cssColor);
      screenTint.style.setProperty('--tint-strength', strength);
      replayAnimation(screenTint, 'flash');
    },

    hideAnnouncement() {
      announcement.classList.remove('show');
    },

    showMatchOver(match) {
      const side = match.winner;
      winnerText.textContent = `${NAMES[side]} wins!`;
      winnerText.className = `match-over-winner ${CLASSES[side]}`;
      finalScore.textContent = `${match.score[LEFT]} - ${match.score[RIGHT]}`;
      matchOver.classList.remove('hidden');
    },

    hideMatchOver() {
      matchOver.classList.add('hidden');
    },

    /** Paused: play icon + the MATCH PAUSED screen. Running: pause icon. */
    setPaused(paused) {
      pauseButton.innerHTML = paused ? PLAY_ICON : PAUSE_ICON;
      pauseButton.title = paused ? 'Resume (P)' : 'Pause (P)';
      pauseButton.setAttribute('aria-label', paused ? 'Resume match' : 'Pause match');
      pauseButton.classList.toggle('paused', paused);
      pauseScreen.classList.toggle('hidden', !paused);
    },

    /** The Play/Pause button is hidden once the match is over (Restart Match takes over). */
    setPauseAvailable(available) {
      pauseButton.classList.toggle('hidden', !available);
    },

    /** Fullscreen buttons: only where the browser supports fullscreen. */
    setFullscreenState({ supported, active }) {
      fullscreenButton.classList.toggle('hidden', !supported);
      pauseFullscreenButton.classList.toggle('hidden', !supported);
      fullscreenButton.innerHTML = active ? EXIT_FULLSCREEN_ICON : FULLSCREEN_ICON;
      fullscreenButton.title = active ? 'Exit fullscreen' : 'Fullscreen';
      fullscreenButton.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
      pauseFullscreenButton.textContent = active ? '✕ Exit Fullscreen' : '⛶ Fullscreen';
    },
  };
}

// Small inline SVG icons (no image files needed, crisp at any size).
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const PAUSE_ICON = svg('<rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/>');
const PLAY_ICON = svg('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/>');
const FULLSCREEN_ICON = svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>');
const EXIT_FULLSCREEN_ICON = svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>');

/** The element name + power bar shown under each score card. */
function powerMeterHTML(colorClass) {
  return `
    <div class="power-meter ${colorClass}" data-side="${colorClass}">
      <span class="power-element"></span>
      <div class="power-bar">
        <div class="power-fill"></div>
        <span class="power-label">POWER</span>
      </div>
    </div>`;
}
