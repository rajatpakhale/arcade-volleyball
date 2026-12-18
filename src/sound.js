// ---------------------------------------------------------------------------
// Sound system (Web Audio API, built into every browser: no library needed).
//
// - Browsers block audio until the player interacts with the page, so the
//   audio engine starts on the first tap / click / key press.
// - One MASTER volume and an ON/OFF switch, both remembered between visits.
// - Every sound has a short "cooldown" so the same sound can't machine-gun,
//   and at most MAX_VOICES sounds play at once. No loops, no music.
//
// Sounds are CC0 from 3D Valley (see CREDITS.md). Files live in public/sounds/.
// ---------------------------------------------------------------------------

// name -> file, how loud it is in the mix (0..1), and its cooldown (seconds).
const SOUNDS = {
  jump: { file: 'jump.mp3', volume: 0.35, cooldown: 0.15 }, //       short air whoosh
  hit: { file: 'hit.mp3', volume: 0.8, cooldown: 0.08 }, //          clean ball impact
  land: { file: 'land.mp3', volume: 0.9, cooldown: 0.2 }, //         strong court impact
  charge: { file: 'charge.mp3', volume: 0.35, cooldown: 1 }, //       energy build-up
  ready: { file: 'ready.mp3', volume: 0.6, cooldown: 0.5 }, //        power is ready
  fire: { file: 'fire.mp3', volume: 0.9, cooldown: 0.2 }, //          flame burst
  water: { file: 'water.mp3', volume: 0.85, cooldown: 0.2 }, //        splash / wave
  air: { file: 'air.mp3', volume: 0.8, cooldown: 0.2 }, //            wind rush
  rock: { file: 'rock.mp3', volume: 0.9, cooldown: 0.2 }, //          heavy stone
  boom: { file: 'boom.mp3', volume: 0.75, cooldown: 0.3 }, //         big impact (all power spikes)
  point: { file: 'point.mp3', volume: 0.6, cooldown: 0.3 }, //        short victory sound
  victory: { file: 'victory.mp3', volume: 0.7, cooldown: 1 }, //      match won
  error: { file: 'error.mp3', volume: 0.45, cooldown: 0.3 }, //       point lost / failed
  // Element "awakening" sounds: played when a power fills and its element is revealed.
  'fire-ready': { file: 'fire-ready.mp3', volume: 0.55, cooldown: 0.5 },
  'water-ready': { file: 'water-ready.mp3', volume: 0.8, cooldown: 0.5 },
  'air-ready': { file: 'air-ready.mp3', volume: 0.8, cooldown: 0.5 },
  'rock-ready': { file: 'rock-ready.mp3', volume: 1, cooldown: 0.5 },
  // Character voices at the end of a match.
  'voice-you-win': { file: 'voice-you-win.mp3', volume: 0.75, cooldown: 1 },
  'voice-winner': { file: 'voice-winner.mp3', volume: 0.75, cooldown: 1 },
  'voice-flawless': { file: 'voice-flawless.mp3', volume: 0.75, cooldown: 1 },
  'voice-you-lose': { file: 'voice-you-lose.mp3', volume: 0.7, cooldown: 1 },
};

const MAX_VOICES = 8;
const STORAGE_KEY = 'arcade-volleyball-sound';

export function createSoundSystem() {
  // Saved settings (or defaults: on, 70% volume).
  const saved = readSettings();
  const state = {
    enabled: saved.enabled ?? true,
    volume: saved.volume ?? 0.7,
  };

  let context = null; //        the AudioContext (made on the first interaction)
  let master = null; //         master volume node: every sound goes through it
  const buffers = {}; //        name -> decoded audio
  const lastPlayed = {}; //     name -> time it last played (for cooldowns)
  let voices = 0; //            sounds playing right now
  const listeners = []; //      UI callbacks when settings change

  /** Start the audio engine and load the sounds (only after a user gesture). */
  function unlock() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return; // very old browser: the game just stays silent
    context = new AudioContextClass();
    master = context.createGain();
    master.connect(context.destination);
    applyVolume();

    for (const [name, sound] of Object.entries(SOUNDS)) {
      fetch(`/sounds/${sound.file}`)
        .then((response) => response.arrayBuffer())
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => {
          buffers[name] = buffer;
        })
        .catch((error) => console.warn(`Sound "${name}" could not be loaded.`, error));
    }
  }
  // The first tap, click or key press anywhere starts the audio.
  for (const type of ['pointerdown', 'keydown', 'touchend']) {
    // capture: true = hear it even if a button stops the tap from bubbling up.
    window.addEventListener(type, unlock, { passive: true, capture: true });
  }

  function applyVolume() {
    if (!master) return;
    const target = state.enabled ? state.volume : 0;
    master.gain.setTargetAtTime(target, context.currentTime, 0.02); // tiny fade, no clicks
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private browsing etc.: settings just won't be remembered.
    }
    listeners.forEach((callback) => callback({ ...state }));
  }

  return {
    /**
     * Play a sound by name.
     * @param {string} name     one of the SOUNDS keys
     * @param {object} [options]
     * @param {number} [options.volume=1]  extra loudness for this one play (0..1+)
     * @param {number} [options.rate=1]    playback speed: < 1 = deeper, > 1 = higher
     * @param {number} [options.vary=0.06] random pitch wobble, so repeats don't sound robotic
     */
    play(name, { volume = 1, rate = 1, vary = 0.06 } = {}) {
      if (!context || !state.enabled) return;
      const buffer = buffers[name];
      const sound = SOUNDS[name];
      if (!buffer || !sound) return; // not loaded yet
      const now = context.currentTime;
      if (now - (lastPlayed[name] ?? -99) < sound.cooldown) return; // too soon
      if (voices >= MAX_VOICES) return; // already busy enough
      lastPlayed[name] = now;

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
      const gain = context.createGain();
      gain.gain.value = sound.volume * volume;
      source.connect(gain).connect(master);
      voices++;
      source.onended = () => {
        voices--;
        gain.disconnect();
      };
      source.start();
    },

    /** Sound on/off. */
    setEnabled(enabled) {
      state.enabled = enabled;
      applyVolume();
      save();
    },
    toggle() {
      this.setEnabled(!state.enabled);
    },

    /** Master volume, 0..1. */
    setVolume(volume) {
      state.volume = Math.min(1, Math.max(0, volume));
      if (state.volume > 0 && !state.enabled) state.enabled = true; // moving the slider turns sound on
      applyVolume();
      save();
    },

    getSettings: () => ({ ...state }),

    /** callback({ enabled, volume }) whenever the settings change. */
    onChange(callback) {
      listeners.push(callback);
    },
  };
}

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}
