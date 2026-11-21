import { LEFT, RIGHT } from './rally.js';

// On-screen UI drawn with plain HTML on top of the 3D canvas:
//   - scoreboard (top of the screen)
//   - point announcement ("Blue scores!")
//   - match-over screen with a Restart Match button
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
 */
export function createUI({ pointsToWin, onRestart, onToggleMode }) {
  const root = document.createElement('div');
  root.id = 'ui';
  root.innerHTML = `
    <div class="scoreboard">
      <div class="score-card blue">
        <span class="score-name">BLUE</span>
        <span class="score-value" data-side="blue">0</span>
      </div>
      <div class="score-target">FIRST TO<strong>${pointsToWin}</strong></div>
      <div class="score-card red">
        <span class="score-value" data-side="red">0</span>
        <span class="score-name red-name">RED</span>
      </div>
    </div>

    <button class="mode-button" type="button" title="Switch mode (M)"></button>

    <div class="announcement"></div>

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
  const matchOver = root.querySelector('.match-over');
  const winnerText = root.querySelector('.match-over-winner');
  const finalScore = root.querySelector('.match-over-score');
  const restartButton = root.querySelector('.restart-button');
  const modeButton = root.querySelector('.mode-button');
  const redName = root.querySelector('.red-name');

  modeButton.addEventListener('click', () => {
    modeButton.blur(); // keep keyboard keys going to the game
    onToggleMode();
  });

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
      if (scoredSide !== null) replayAnimation(scoreEls[scoredSide], 'bump');
    },

    /** Big "Blue scores!" banner in the middle of the screen. */
    showPointAnnouncement(side) {
      announcement.textContent = `${NAMES[side]} scores!`;
      announcement.className = `announcement ${CLASSES[side]}`;
      replayAnimation(announcement, 'show');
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
  };
}
