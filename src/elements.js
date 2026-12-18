// ---------------------------------------------------------------------------
// The four elements. Each time a player's power bar fills, they get a random
// element for that one power spike. Elements are LOOKS + a special attack
// name; they do not change any rule or how points are scored.
// ---------------------------------------------------------------------------

export const ELEMENTS = {
  fire: {
    id: 'fire',
    name: 'FIRE',
    icon: '🔥',
    attack: 'Inferno Strike',
    color: 0xff5a1f, //  main aura color (orange-red)
    glow: 0xffc23a, //   second color for sparks (yellow-orange)
    css: '#ff5a1f',
  },
  water: {
    id: 'water',
    name: 'WATER',
    icon: '💧',
    attack: 'Tidal Smash',
    color: 0x1e9bff, // blue
    glow: 0x5ff2ff, //  cyan
    css: '#1e9bff',
  },
  air: {
    id: 'air',
    name: 'AIR',
    icon: '🌪️',
    attack: 'Cyclone Strike',
    color: 0xd8f4ff, // white-blue
    glow: 0x8fd3ff, //  light blue
    css: '#8fd3ff',
  },
  rock: {
    id: 'rock',
    name: 'ROCK',
    icon: '🪨',
    attack: 'Earthquake Smash',
    color: 0x9a6b3f, // brown
    glow: 0xf2c14e, //  gold
    css: '#b98544',
  },
};

const ELEMENT_IDS = Object.keys(ELEMENTS);

/**
 * While a power bar is still charging, nobody knows which element is coming:
 * the player wears this neutral "mystery" look. It is never used for an attack.
 */
export const MYSTERY_ELEMENT = {
  id: 'mystery',
  name: 'RANDOM',
  icon: '❓',
  attack: 'A random element when the power is full',
  color: 0xfff1a8, // soft gold
  glow: 0xffffff,
  css: '#ffe27a',
};

/**
 * A random element for a power that just filled up. Every time a player's
 * power fills they get a NEW roll, so one match can use several elements.
 * @param {string} [notId] the element they had last time: never the same twice in a row
 */
export function pickRandomElement(notId) {
  const choices = ELEMENT_IDS.filter((id) => id !== notId);
  return ELEMENTS[choices[Math.floor(Math.random() * choices.length)]];
}
