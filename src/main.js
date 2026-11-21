import * as THREE from 'three';
import { createCharacter } from './character.js';
import { createCourt, COURT_LENGTH, COURT_WIDTH, COURT_SURFACE_Y } from './court.js';
import { createBall } from './ball.js';
import { createEnvironment } from './environment.js';
import { getMoveDirection, onKeyPress, PLAYER1_KEYS, PLAYER2_KEYS } from './input.js';
import { movePlayer, getCourtBounds } from './movement.js';
import { createBallPhysics, updateBall, resetBall, SERVE_HEIGHT } from './ballPhysics.js';
import { createHeadHitbox, updateHeadHit, toggleHitboxDebug, resetHeadHitbox } from './headHit.js';
import { createRally, startRally, recordHit, ballTouchedGround, ballLeftPlayArea, resetRallyForNewMatch, LEFT, RIGHT } from './rally.js';
import { createMatch, addPoint, resetMatch, POINTS_TO_WIN } from './match.js';
import { createUI } from './ui.js';
import { createTouchControls } from './touchControls.js';
import { createAI, updateAI, resetAI } from './ai.js';
import { createTrajectoryIndicator } from './trajectory.js';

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
 */
function fitCamera() {
  // With touch controls, keep the bottom of the screen free for the
  // joysticks: the court must fit above this line (-1 = very bottom).
  const bottomLimit = touch.enabled ? -0.3 : -0.94;
  // Looking a little lower moves the court up the screen, away from the controls.
  const target = touch.enabled ? cameraTarget.clone().setY(cameraTarget.y - 1.4) : cameraTarget;

  const p = new THREE.Vector3();
  for (let distance = 14; distance < 80; distance += 0.25) {
    camera.position.copy(target).addScaledVector(cameraDirection, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const allVisible = mustSee.every((point) => {
      p.copy(point).project(camera); // convert to screen space (-1..1)
      return Math.abs(p.x) < 0.94 && p.y > bottomLimit && p.y < 0.94;
    });
    if (allVisible) return;
  }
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

const player1 = createCharacter(0x2f6fe4);
player1.scale.setScalar(1.3); // chibi players a bit bigger, like the reference
scene.add(player1);

const player2 = createCharacter(0xe43b3b);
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
const ui = createUI({ pointsToWin: POINTS_TO_WIN, onRestart: restartMatch, onToggleMode: toggleMode });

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
}

/** Called once when a rally is decided. */
function onPointScored(winner) {
  addPoint(match, winner); // may end the match
  ui.updateScore(match, winner);
  ui.showPointAnnouncement(winner);
  pauseTimeLeft = POINT_PAUSE; // the ball stays dead; next serve after the pause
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
  startServe();
}

/** Switch between Player vs CPU and 2 Players. Starts a fresh match. */
function setMode(mode) {
  gameMode = mode;
  ui.setMode(mode);
  document.body.classList.toggle('mode-ai', mode === 'ai');
  restartMatch();
}
function toggleMode() {
  setMode(gameMode === 'ai' ? '2p' : 'ai');
}
// Press M to switch mode.
onKeyPress('KeyM', toggleMode);

// Start the game: show the mode, reset the score and do the first serve.
setMode(gameMode);

// Press R to re-serve the current rally (does not change the score).
// Disabled once the match is over: use the Restart Match button instead.
onKeyPress('KeyR', () => {
  if (!match.isOver) startServe();
});

// ---------------------------------------------------------------------------
// 6. Responsive resizing
// ---------------------------------------------------------------------------
function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  fitCamera();
}
window.addEventListener('resize', onResize);
onResize();

// ---------------------------------------------------------------------------
// 7. Game loop: runs about 60 times per second
// ---------------------------------------------------------------------------
// The timer tells us how many seconds passed since the last frame ("delta").
const timer = new THREE.Timer();

function gameLoop(timestamp) {
  requestAnimationFrame(gameLoop);

  // Cap delta at 0.1s so a long pause (e.g. switching tabs) can't
  // teleport the players on the next frame.
  timer.update(timestamp);
  const delta = Math.min(timer.getDelta(), 0.1);

  // Phone held upright: the "rotate your device" screen is showing,
  // so pause the game (just keep drawing) until it's turned sideways.
  if (touch.isPortraitBlocked()) {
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


  // Ball physics: gravity, movement, bouncing on the court.
  const ballEvents = updateBall(ballPhysics, delta);

  // rally.js decides who won. It returns null once the rally is decided,
  // so later bounces or wall hits can never give a second point.
  let winner = null;
  if (ballEvents.hitBoundary) winner = ballLeftPlayArea(rally); //   flew into a stadium wall = out
  if (ballEvents.touchedGround && winner === null) winner = ballTouchedGround(rally, ballPhysics.mesh.position);
  if (winner !== null) onPointScored(winner);

  // After a point: count down, then start the next rally (or end the match).
  if (pauseTimeLeft > 0) {
    pauseTimeLeft -= delta;
    if (pauseTimeLeft <= 0) afterPointPause();
  }

  // Head hits: if the ball touches a head, launch it toward the other side.
  // Once the ball has touched the floor the rally is over: the ball is "dead"
  // and nobody can hit it again until the next serve.
  const ballIsLive = !rally.isOver;
  if (updateHeadHit(player1Head, ballPhysics, delta, ballIsLive)) recordHit(rally, LEFT);
  if (updateHeadHit(player2Head, ballPhysics, delta, ballIsLive)) recordHit(rally, RIGHT);

  // Show where the ball is going (only while the rally is live).
  // The marker is bright on a human player's side, faint on the CPU's side.
  const isHumanSide = (side) => gameMode === '2p' || side === LEFT;
  trajectory.update(ballPhysics, !rally.isOver, isHumanSide, delta);

  renderer.render(scene, camera);
}
requestAnimationFrame(gameLoop);
