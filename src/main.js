import * as THREE from 'three';
import { createAnimatedCharacter } from './animatedCharacter.js';
import { createCourt, COURT_LENGTH, COURT_WIDTH, COURT_SURFACE_Y } from './court.js';
import { createBall } from './ball.js';
import { createEnvironment } from './environment.js';
import { getMoveDirection, onKeyPress, PLAYER1_KEYS, PLAYER2_KEYS } from './input.js';
import { movePlayer, getCourtBounds } from './movement.js';
import { createBallPhysics, updateBall, resetBall, SERVE_HEIGHT } from './ballPhysics.js';
import { createHeadHitbox, updateHeadHit, toggleHitboxDebug, resetHeadHitbox, launchPowerSpike } from './headHit.js';
import { createRally, startRally, recordHit, ballTouchedGround, ballLeftPlayArea, resetRallyForNewMatch, LEFT, RIGHT } from './rally.js';
import { createMatch, addPoint, resetMatch, POINTS_TO_WIN } from './match.js';
import { createUI } from './ui.js';
import { createTouchControls } from './touchControls.js';
import { createAI, updateAI, resetAI } from './ai.js';
import { createTrajectoryIndicator } from './trajectory.js';
import { MYSTERY_ELEMENT, pickRandomElement } from './elements.js';
import { createElementAura } from './elementAura.js';
import { createPowerMeter, updatePowerMeter, resetPowerMeter, usePower } from './power.js';
import { createSpecialEffects } from './specialEffects.js';
import { createCameraEffects } from './cameraEffects.js';
import { createSoundSystem } from './sound.js';
import { createScreens, isFullscreen, isFullscreenSupported, onFullscreenChange, toggleFullscreen } from './screens.js';

// ---------------------------------------------------------------------------
// 1. Renderer: draws the 3D scene into a <canvas>
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // cap for phone performance
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // filtered (smoothed) shadow edges
document.body.appendChild(renderer.domElement);

// ---------------------------------------------------------------------------
// 2. Scene: the container for every object
// ---------------------------------------------------------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfe7ff, 70, 180); // distant things fade into the sky

// ---------------------------------------------------------------------------
// 3. Camera: fixed, slightly elevated, looking at the court
// ---------------------------------------------------------------------------
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 700);
const cameraTarget = new THREE.Vector3(0, 1.8, -1);
// From target toward camera. The y part sets how much the camera looks down:
// 0.34 is a little steeper than before (0.26) so more of the court floor is
// visible and it's easier to judge where the ball is going.
const cameraDirection = new THREE.Vector3(0, 0.34, 1).normalize();

// Short shakes and push-ins on big moments (always return to this camera).
const cameraFx = createCameraEffects(camera);

// Points that must always be visible on screen: the court corners, plus the
// highest the ball normally goes (serves drop from 6, hits peak ~5.9) above
// each player's side, so a high ball never leaves the top of the screen.
const mustSee = [
  new THREE.Vector3(-COURT_LENGTH / 2, 0, COURT_WIDTH / 2),
  new THREE.Vector3(COURT_LENGTH / 2, 0, COURT_WIDTH / 2),
  new THREE.Vector3(-COURT_LENGTH / 2, 0, -COURT_WIDTH / 2),
  new THREE.Vector3(COURT_LENGTH / 2, 0, -COURT_WIDTH / 2),
  new THREE.Vector3(-4.5, 6.5, 0),
  new THREE.Vector3(4.5, 6.5, 0),
];

/**
 * Moves the camera back along its viewing direction until every "mustSee"
 * point fits on screen. On a wide screen it stays close; on a narrow phone
 * in portrait it backs away so the whole court still fits.
 * The camera only moves: the court is never stretched or squashed.
 */
function fitCamera() {
  if (touch.enabled) fitCameraForTouch();
  else fitCameraToLimits(cameraTarget, (p, i) => Math.abs(p.x) < 0.94 && p.y > -0.94 && p.y < 0.94);
}

/** Smallest camera distance (biggest court) where every point passes `fits(projectedPoint, index)`. */
const projected = new THREE.Vector3();
function fitCameraToLimits(target, fits) {
  let distance = 14;
  for (; distance < 80; distance += 0.25) {
    camera.position.copy(target).addScaledVector(cameraDirection, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (mustSee.every((point, i) => fits(projected.copy(point).project(camera), i))) break;
  }
  cameraFx.setBase(camera.position, target); // this is the normal gameplay camera
  return distance;
}

/**
 * Phones and tablets: measure where the HUD (top) and the resting joystick
 * (bottom corner) really are, then frame the court as BIG as possible in the
 * space that is left. Tries a few heights for the camera's aim point and keeps
 * the one that gives the closest camera.
 */
function fitCameraForTouch() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const toNdcY = (px) => 1 - (2 * px) / height; // screen pixels -> -1..1 (up = +1)

  // Lowest edge of the top HUD: the far court edge must stay below it.
  let hudBottom = 0;
  for (const el of document.querySelectorAll('.scoreboard, .sound-control, .mode-button, .fullscreen-button')) {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0) hudBottom = Math.max(hudBottom, rect.bottom);
  }
  const farTop = toNdcY(hudBottom + 6);

  // Resting joystick (bottom-left; the right one mirrors it): the near court
  // corners must be ABOVE it or INSIDE it horizontally, never under it.
  const stick = document.querySelector('.touch-zone.left .joystick');
  const stickRect = stick?.getBoundingClientRect();
  const hasStick = stickRect && stickRect.width > 0;
  const stickTop = hasStick ? toNdcY(stickRect.top - 6) : -1;
  const stickInnerX = hasStick ? 1 - (2 * (stickRect.right + 6)) / width : 1;

  const fits = (p, i) => {
    if (Math.abs(p.x) > 0.96 || p.y < -0.96 || p.y > 0.96) return false;
    if (i === 2 || i === 3) return p.y < farTop; //                               far corners
    if (i === 0 || i === 1) return p.y > stickTop || Math.abs(p.x) < stickInnerX; // near corners
    return true; //                                                               highest ball points
  };

  let best = null;
  for (let offset = -3; offset <= 1.001; offset += 0.25) {
    const target = cameraTarget.clone().setY(cameraTarget.y + offset);
    const distance = fitCameraToLimits(target, fits);
    if (!best || distance < best.distance - 0.01) best = { distance, target };
  }
  fitCameraToLimits(best.target, fits);
}

// ---------------------------------------------------------------------------
// 4. Lights
// ---------------------------------------------------------------------------
// Hemisphere light: sky-colored light from above, warm bounce from below
const hemiLight = new THREE.HemisphereLight(0xdff1ff, 0xf3c9a0, 1.6);
scene.add(hemiLight);

// Directional light = the sun. It casts the shadows.
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(8, 18, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 14;
sun.shadow.camera.bottom = -14;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun);

// Rim light: a cool light from behind the players that outlines them,
// so the characters pop off the court like in an anime sports game.
// (No shadows, so it costs almost nothing.)
const rimLight = new THREE.DirectionalLight(0xbfe0ff, 1.1);
rimLight.position.set(-6, 9, -14);
scene.add(rimLight);

// ---------------------------------------------------------------------------
// 5. Build the world
// ---------------------------------------------------------------------------
scene.add(createEnvironment());
scene.add(createCourt());

// Player 1 (blue) on the left, Player 2 (red) on the right.
// Characters stand on top of the orange court surface.
const GROUND_Y = COURT_SURFACE_Y;

// Starting spots. Players return here every time a serve starts.
const PLAYER1_START = { x: -4.5, z: 0.5, rotationY: Math.PI / 4 }; //  turned toward net + camera
const PLAYER2_START = { x: 4.5, z: 0.5, rotationY: -Math.PI / 4 };

// Animated 3D Valley characters (see animatedCharacter.js). The hit point
// stays exactly where the old chibi's head was, so gameplay is unchanged.
const player1 = createAnimatedCharacter({ url: '/models/player-blue.glb', color: 0x2f6fe4, makeBlue: true });
player1.scale.setScalar(1.3); // chibi players a bit bigger, like the reference
scene.add(player1);

const player2 = createAnimatedCharacter({ url: '/models/player-red.glb', color: 0xe43b3b });
player2.scale.setScalar(1.3);
scene.add(player2);

// Where each player is allowed to stand (their own half of the court).
const player1Bounds = getCourtBounds(-1); // left half
const player2Bounds = getCourtBounds(1); //  right half

const ball = createBall();
scene.add(ball);
const ballPhysics = createBallPhysics(ball);

// Dotted flight path + "stand here" marker on the court (visual only).
const trajectory = createTrajectoryIndicator(scene);

// Mobile: dual joysticks (only shown on touch devices,
// or on desktop if you add ?touch to the URL).
const touch = createTouchControls();

/** Keyboard + joystick together. movePlayer() caps the length at 1. */
function combineDirections(a, b) {
  return { x: a.x + b.x, z: a.z + b.z };
}

// Invisible head hitboxes. Blue (left, -1) hits toward red; red (right, +1) toward blue.
const player1Head = createHeadHitbox(player1, -1, scene);
const player2Head = createHeadHitbox(player2, 1, scene);

// Elements + power (Day 15). Visual only: they never change the rules.
// Every time a player's power bar fills they roll a NEW random element, so one
// match can see several. While charging they wear the "❓ RANDOM" look.
const player1Aura = createElementAura(player1);
const player2Aura = createElementAura(player2);
const power = { [LEFT]: createPowerMeter(), [RIGHT]: createPowerMeter() };
let elements = { [LEFT]: MYSTERY_ELEMENT, [RIGHT]: MYSTERY_ELEMENT };
const lastElementId = { [LEFT]: null, [RIGHT]: null }; // so nobody gets the same one twice in a row
const auras = { [LEFT]: player1Aura, [RIGHT]: player2Aura };

/** Give a player an element (or the mystery look) and show it everywhere. */
function setPlayerElement(side, element) {
  elements[side] = element;
  auras[side].setElement(element);
  ui.setElement(side, element);
}
const effects = createSpecialEffects(scene);
const players = { [LEFT]: player1, [RIGHT]: player2 };

// --- Power spike -------------------------------------------------------------
// When a player's power is full, their next head hit is a POWER SPIKE:
//   1. the player jumps very high and the ball rises with them (LIFT), so they
//      smash it from high above the net,
//   2. launchPowerSpike() (headHit.js) fires it fast and deep into the other half.
// It's still ONE hit by that player: rally.js and match.js score it as usual.
const SPIKE_JUMP_HEIGHT = 1.7; // player units (x1.3 = about 2.2 world units)
const SPIKE_JUMP_TIME = 0.95; //  seconds in the air
const SPIKE_LIFT_TIME = 0.45; //  the ball is smashed near the top of the jump
let spike = null; //               { side, time } while the ball is being lifted

// Element of the power ball in flight (null = a normal ball).
let powerBallElement = null;

/** After any head hit: start the power spike if the power was full. */
function onHeadHit(side, wasPowerShot) {
  const player = players[side];
  const animation = player.userData.animation;

  if (wasPowerShot) {
    usePower(power[side]);
    powerBallElement = elements[side]; // this spike's element...
    setPlayerElement(side, MYSTERY_ELEMENT); // ...the next power will be a new surprise
    spike = { side, time: 0 };
    animation.jump(SPIKE_JUMP_HEIGHT, SPIKE_JUMP_TIME); // big jump, carrying the ball up
    sound.play('hit');
    sound.play('jump', { volume: 1.6, rate: 0.8 }); //    bigger, deeper whoosh
    animation.playOnce('Raise a spell', 1.4); //          wind-up in the air
    effects.powerHit(powerBallElement, ballPhysics.mesh.position);
    ui.showAttackAnnouncement(powerBallElement);
    ui.flashScreen(powerBallElement.css, 0.3);
    cameraFx.setWide(true); // zoom out so the whole court is in view
    return;
  }

  // A hop on every normal hit (if the "about to hit" hop didn't already start one).
  if (!animation.isJumping()) {
    animation.jump(0.4, 0.45);
    sound.play('jump');
  }
  sound.play('hit');
  if (effects.isPowerBallActive()) endPowerBall(); // a power spike was returned!
  effects.normalHit(ballPhysics.mesh.position);
  // Hit right at the net = a block: the player throws up their guard.
  if (Math.abs(player.position.x) < 2.4) animation.playOnce('Shield up', 3);
}

/** The ball is a normal ball again: stop the power look and the wide camera. */
function endPowerBall() {
  effects.endPowerBall();
  powerBallElement = null;
  spike = null;
  cameraFx.setWide(false);
}

/**
 * During the lift: keep the ball just above the jumping player's head, a
 * little toward the net. At the top of the jump, SMASH.
 */
const liftAnchor = new THREE.Vector3();
function updateSpike(delta) {
  if (!spike) return;
  spike.time += delta;
  const player = players[spike.side];
  const towardOpponent = spike.side === LEFT ? 1 : -1;
  player.userData.head.getWorldPosition(liftAnchor);
  liftAnchor.y += player.userData.animation.hopHeight() * player.scale.y + 1.1;
  liftAnchor.x += towardOpponent * 0.35;
  ballPhysics.mesh.position.lerp(liftAnchor, Math.min(1, delta * 20));

  if (spike.time >= SPIKE_LIFT_TIME) {
    launchPowerSpike(ballPhysics, towardOpponent);
    player.userData.animation.playOnce('Hook', 1.3); // the smash swing
    sound.play(powerBallElement.id); //                 fire / water / air / rock attack sound
    effects.normalHit(ballPhysics.mesh.position);
    cameraFx.shake(0.15, 0.2);
    spike = null;
  }
}

/**
 * Hop just BEFORE the ball meets the head, so it looks like a real header.
 * Visual only: the hit itself is still decided by headHit.js.
 * (Not when the power is full: the power spike does its own big jump.)
 */
const toBall = new THREE.Vector3();
function hopBeforeHit(side, hitbox) {
  const animation = players[side].userData.animation;
  if (animation.isJumping() || power[side].armed) return;
  toBall.subVectors(ballPhysics.mesh.position, hitbox.center);
  const distance = toBall.length();
  const horizontal = Math.hypot(toBall.x, toBall.z);
  // How fast the ball is closing in on the head (units per second).
  const closing = -ballPhysics.velocity.dot(toBall) / Math.max(distance, 0.001);
  if (closing <= 0 || horizontal > 1.3) return;
  const timeToContact = (distance - 1.12) / closing; // 1.12 = head + ball radius
  if (timeToContact < 0.14) {
    animation.jump(0.4, 0.45);
    sound.play('jump');
  }
}

// Press H to show/hide the hitboxes as green wireframe spheres (debug view).
onKeyPress('KeyH', toggleHitboxDebug);

// ---------------------------------------------------------------------------
// Serving: the ball drops onto the serving player's head.
// The first game always starts with the left (blue) player. After that,
// whoever won the last rally serves (see rally.js).
// ---------------------------------------------------------------------------
const rally = createRally();

// Match score (first to POINTS_TO_WIN) and the on-screen scoreboard.
const match = createMatch();
// Sound: starts on the first tap / click / key press (browser rule). N = on/off.
const sound = createSoundSystem();
onKeyPress('KeyN', () => sound.toggle());
const ui = createUI({
  pointsToWin: POINTS_TO_WIN,
  onRestart: restartMatch,
  onToggleMode: toggleMode,
  sound,
  onTogglePause: toggleUserPause,
  onToggleFullscreen: async () => {
    const wasFullscreen = isFullscreen();
    const started = await toggleFullscreen();
    if (!wasFullscreen && !started) screens.showFullscreenProblem();
  },
});

// --- Pause -----------------------------------------------------------------
// ONE central pause state. While anything is pausing the game, the game loop
// skips every update (players, CPU, ball physics, hits, power charging, power
// spike, point timer, animations, effects) and only redraws the frozen scene.
// Nothing is reset: resuming continues from the exact same moment.
// Reasons: 'user' (Play/Pause button, P / Esc), 'welcome' and 'orientation'
// (phone overlays from screens.js).
const pauseReasons = new Set();
const isPaused = () => pauseReasons.size > 0;
function setPauseReason(reason, paused) {
  if (paused) pauseReasons.add(reason);
  else pauseReasons.delete(reason);
  if (paused) touch.releaseAll(); // no joystick stays "held" through a pause
  ui.setPaused(pauseReasons.has('user')); // the MATCH PAUSED screen is for the user's own pause
}
function toggleUserPause() {
  if (match.isOver) return; // the match-over screen has its own Restart button
  setPauseReason('user', !pauseReasons.has('user'));
}
onKeyPress('KeyP', toggleUserPause);
onKeyPress('Escape', toggleUserPause);
// Phone call, app switch or tab hidden in the middle of a match: pause it.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !match.isOver) setPauseReason('user', true);
});

function showFullscreenState() {
  ui.setFullscreenState({ supported: touch.enabled && isFullscreenSupported(), active: isFullscreen() });
}
showFullscreenState();

// Phones/tablets: welcome (fullscreen) overlay + "rotate your device" overlay.
const screens = createScreens({ touch: touch.enabled, onBlockChange: setPauseReason });

// Game mode: 'ai' = Player (blue) vs Computer (red), '2p' = two players.
let gameMode = 'ai';
const ai = createAI(RIGHT, PLAYER2_START, player2Bounds);

// How long to wait after a point before the next serve (seconds).
// Long enough to read "Blue scores!".
const POINT_PAUSE = 1.8;
let pauseTimeLeft = 0; // > 0 while we're waiting after a point

function placePlayer(player, start, hitbox) {
  player.position.set(start.x, GROUND_Y, start.z); // always on the ground
  player.rotation.y = start.rotationY;
  player.userData.animation.resetMotion(); // a teleport is not "running"
  resetHeadHitbox(hitbox);
}

/** Reset both players to their spots and drop the ball above the server. */
function startServe() {
  pauseTimeLeft = 0; // cancel any waiting
  ui.hideAnnouncement();
  placePlayer(player1, PLAYER1_START, player1Head);
  placePlayer(player2, PLAYER2_START, player2Head);

  const serverStart = rally.server === LEFT ? PLAYER1_START : PLAYER2_START;
  resetBall(ballPhysics, new THREE.Vector3(serverStart.x, SERVE_HEIGHT, serverStart.z));
  startRally(rally);
  resetAI(ai);
  endPowerBall();
}

/** Called once when a rally is decided. */
function onPointScored(winner) {
  addPoint(match, winner); // may end the match
  if (match.isOver) ui.setPauseAvailable(false); // Restart Match takes over from here
  ui.updateScore(match, winner);
  ui.showPointAnnouncement(winner);
  pauseTimeLeft = POINT_PAUSE; // the ball stays dead; next serve after the pause
  celebratePoint(winner);
}

/**
 * Point celebration. Runs only AFTER match.js has counted the point, and it
 * only plays animations and particles: it never changes the score.
 */
function celebratePoint(winner) {
  const loser = winner === LEFT ? RIGHT : LEFT;
  const winnerPlayer = players[winner];
  const loserPlayer = players[loser];
  const element = powerBallElement ?? elements[winner];
  // In VS CPU, a point for the computer is a "failed" moment for the player.
  const humanWon = gameMode === '2p' || winner === LEFT;
  if (match.isOver) {
    sound.play(humanWon ? 'victory' : 'error');
    playMatchVoice(winner, loser, humanWon);
  } else sound.play(humanWon ? 'point' : 'error');
  const teamColor = winner === LEFT ? 0x2f6fe4 : 0xe43b3b;
  effects.celebrate(winnerPlayer.position, [teamColor, element.color, element.glow, 0xffffff]);

  if (match.isOver) {
    winnerPlayer.userData.animation.playOnce('Dance', 1, 3); //   victory dance
    loserPlayer.userData.animation.playOnce('Death', 1); //       dramatic defeat
    return;
  }
  winnerPlayer.userData.animation.jump(0.5, 0.5);
  winnerPlayer.userData.animation.playOnce('Dance', 1.2, 1);
  // Beaten by a power shot that landed close by? Get knocked back.
  const ballPos = ballPhysics.mesh.position;
  const nearby = Math.hypot(ballPos.x - loserPlayer.position.x, ballPos.z - loserPlayer.position.z) < 3;
  if (powerBallElement && nearby) loserPlayer.userData.animation.playOnce('Knocked back', 1.2);
  else loserPlayer.userData.animation.playOnce('Shake head no', 1.3);
}

/**
 * The character's voice at the end of a match, just after the jingle:
 * "You win!" / "Winner!" / "Flawless victory!" (won without losing a point),
 * or "You lose!" when the computer beats you.
 */
function playMatchVoice(winner, loser, humanWon) {
  let voice;
  if (!humanWon) voice = 'voice-you-lose';
  else if (match.score[loser] === 0) voice = 'voice-flawless';
  else voice = gameMode === 'ai' ? 'voice-you-win' : 'voice-winner';
  setTimeout(() => sound.play(voice), 650);
}

/** Called when the pause after a point runs out. */
function afterPointPause() {
  if (match.isOver) {
    ui.showMatchOver(match);
  } else {
    startServe();
  }
}

/** Restart Match button: scores to 0, blue serves, everyone back in place. */
function restartMatch() {
  resetMatch(match);
  resetRallyForNewMatch(rally);
  ui.updateScore(match);
  ui.hideMatchOver();
  ui.setPauseAvailable(true);
  startServe();
  startElementsForNewMatch();
}

/** New match: empty power meters, elements unknown until a bar fills. */
function startElementsForNewMatch() {
  for (const side of [LEFT, RIGHT]) {
    setPlayerElement(side, MYSTERY_ELEMENT);
    lastElementId[side] = null;
  }
  resetPowerMeter(power[LEFT]);
  resetPowerMeter(power[RIGHT]);
  // Test helper: add ?fullpower to the URL to start every match with full power.
  if (new URLSearchParams(window.location.search).has('fullpower')) {
    power[LEFT].charge = 1;
    power[RIGHT].charge = 1;
  }
}

/** Switch between Player vs CPU and 2 Players. Starts a fresh match. */
function setMode(mode) {
  gameMode = mode;
  ui.setMode(mode);
  document.body.classList.toggle('mode-ai', mode === 'ai');
  restartMatch();
}
function toggleMode() {
  if (isPaused()) return; // switching mode restarts the match: never while paused
  setMode(gameMode === 'ai' ? '2p' : 'ai');
}
// Press M to switch mode.
onKeyPress('KeyM', toggleMode);

// Start the game: show the mode, reset the score and do the first serve.
setMode(gameMode);

// Press R to re-serve the current rally (does not change the score).
// Disabled once the match is over: use the Restart Match button instead.
onKeyPress('KeyR', () => {
  if (!match.isOver && !isPaused()) startServe();
});

// ---------------------------------------------------------------------------
// 6. Responsive resizing
// ---------------------------------------------------------------------------
// The canvas always fills the visible screen; the camera aspect follows it,
// so rotating or going fullscreen never stretches the court.
function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // sharp, but capped for phone speed
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  fitCamera();
}
// Phones report their new size a moment AFTER rotating / entering fullscreen
// (iOS especially), so we also re-measure shortly afterwards.
let resizeTimer = 0;
function onScreenChange() {
  onResize();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(onResize, 350);
}
window.addEventListener('resize', onScreenChange);
window.addEventListener('orientationchange', onScreenChange);
window.visualViewport?.addEventListener('resize', onScreenChange);
onFullscreenChange(() => {
  showFullscreenState();
  onScreenChange();
});
onResize();

// ---------------------------------------------------------------------------
// 7. Game loop: runs about 60 times per second
// ---------------------------------------------------------------------------
// The timer tells us how many seconds passed since the last frame ("delta").
const timer = new THREE.Timer();
const NO_BALL_EVENTS = { touchedGround: false, hitBoundary: false, hitNet: false };
const CHARGE_SOUND_AT = 1 - 2 / 14; // the charge sound is 2 s long; the meter fills in 14 s

function gameLoop(timestamp) {
  requestAnimationFrame(gameLoop);

  // Cap delta at 0.1s so a long pause (e.g. switching tabs) can't
  // teleport the players on the next frame.
  timer.update(timestamp);
  const delta = Math.min(timer.getDelta(), 0.1);

  // PAUSED (pause button, or a phone overlay is showing): nothing moves,
  // nothing charges, no timers run. Just keep drawing the frozen scene.
  if (isPaused()) {
    renderer.render(scene, camera);
    return;
  }

  // Move both players based on the keys they're holding (frozen after the match ends).
  if (!match.isOver) {
    const p1Direction = combineDirections(getMoveDirection(PLAYER1_KEYS), touch.getDirection(LEFT));
    // Red: the computer in 'ai' mode, otherwise arrow keys / right joystick.
    const p2Direction =
      gameMode === 'ai'
        ? updateAI(ai, player2, ballPhysics, rally, delta)
        : combineDirections(getMoveDirection(PLAYER2_KEYS), touch.getDirection(RIGHT));
    movePlayer(player1, p1Direction, player1Bounds, delta);
    movePlayer(player2, p2Direction, player2Bounds, delta);
  }

  // Character animations (idle / jog / sprint). Visual only.
  player1.userData.animation.update(delta);
  player2.userData.animation.update(delta);

  // Power meters fill while a rally is being played; when full they arm
  // themselves (the next head hit is a power spike). Auras + bars show them.
  const rallyIsLive = !rally.isOver && !match.isOver;
  for (const side of [LEFT, RIGHT]) {
    const meter = power[side];
    const before = meter.charge;
    updatePowerMeter(meter, delta, rallyIsLive);
    // Build-up sound for the last ~2 seconds of charging, then "ready!".
    if (before < CHARGE_SOUND_AT && meter.charge >= CHARGE_SOUND_AT) sound.play('charge');
    if (meter.justArmed) {
      // Power full: roll this power's random element and reveal it.
      const element = pickRandomElement(lastElementId[side]);
      lastElementId[side] = element.id;
      setPlayerElement(side, element);
      ui.showPowerReadyAnnouncement(side, element);
      ui.flashScreen(element.css, 0.2);
      sound.play('ready');
      sound.play(`${element.id}-ready`); // fire crackle / water splash / wind / rocks
    }
    ui.updatePower(side, meter.charge, meter.armed ? 'armed' : 'charging');
  }
  player1Aura.update(delta, power[LEFT].armed ? 1 : power[LEFT].charge, power[LEFT].armed);
  player2Aura.update(delta, power[RIGHT].armed ? 1 : power[RIGHT].charge, power[RIGHT].armed);

  // Power spike lift: the ball rides up with the jumping player, then is smashed.
  // While it's lifted the ball is held (no physics), so it can't touch anything.
  updateSpike(delta);

  // Ball physics: gravity, movement, bouncing on the court.
  const ballEvents = spike ? NO_BALL_EVENTS : updateBall(ballPhysics, delta);

  // rally.js decides who won. It returns null once the rally is decided,
  // so later bounces or wall hits can never give a second point.
  let winner = null;
  if (ballEvents.hitBoundary) winner = ballLeftPlayArea(rally); //   flew into a stadium wall = out
  if (ballEvents.touchedGround && winner === null) winner = ballTouchedGround(rally, ballPhysics.mesh.position);
  // Impact feedback (visual only). A power ball explodes in its element,
  // with a camera shake and a color flash; a normal ball just puffs dust.
  if (ballEvents.touchedGround && winner !== null) {
    if (powerBallElement) {
      if (powerBallElement.id === 'water') sound.play('water'); // splash on impact
      sound.play('boom');
      sound.play('land');
      effects.powerLanded(ballPhysics.mesh.position);
      cameraFx.shake(0.35, 0.45);
      ui.flashScreen(powerBallElement.css, 0.45);
      cameraFx.setWide(false); // ease back to the normal camera
    } else {
      effects.ballLanded(ballPhysics.mesh.position);
      sound.play('land');
      cameraFx.shake(0.06, 0.2);
    }
  }
  if (ballEvents.hitBoundary && effects.isPowerBallActive()) endPowerBall();

  // Celebrate AFTER the impact effects, so the knock-back check still knows
  // whether it was a power ball.
  if (winner !== null) onPointScored(winner);
  if (winner !== null) powerBallElement = null;

  // After a point: count down, then start the next rally (or end the match).
  if (pauseTimeLeft > 0) {
    pauseTimeLeft -= delta;
    if (pauseTimeLeft <= 0) afterPointPause();
  }

  // Head hits: if the ball touches a head, launch it toward the other side.
  // Once the ball has touched the floor the rally is over: the ball is "dead"
  // and nobody can hit it again until the next serve.
  const ballIsLive = !rally.isOver && !spike; // no hits while a spike is lifting the ball
  if (ballIsLive) {
    hopBeforeHit(LEFT, player1Head);
    hopBeforeHit(RIGHT, player2Head);
  }
  // If a player's power is ARMED, their next hit is a power shot: faster and
  // flatter. Same rules: it still has to land in the other half to score.
  const p1Power = power[LEFT].armed;
  const p2Power = power[RIGHT].armed;
  if (updateHeadHit(player1Head, ballPhysics, delta, ballIsLive, p1Power)) {
    recordHit(rally, LEFT);
    onHeadHit(LEFT, p1Power);
  }
  if (updateHeadHit(player2Head, ballPhysics, delta, ballIsLive, p2Power)) {
    recordHit(rally, RIGHT);
    onHeadHit(RIGHT, p2Power);
  }

  effects.update(delta, ballPhysics.mesh.position);
  cameraFx.update(delta);

  // Show where the ball is going (only while the rally is live).
  // The marker is bright on a human player's side, faint on the CPU's side.
  const isHumanSide = (side) => gameMode === '2p' || side === LEFT;
  trajectory.update(ballPhysics, !rally.isOver && !spike, isHumanSide, delta);

  renderer.render(scene, camera);
}
requestAnimationFrame(gameLoop);
