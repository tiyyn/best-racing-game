// main.js — Ember Coast Grand Prix: the game loop and its states.
//
// States: title → countdown (start lights) → racing → finished, plus paused.
// ?shot=title|race|corner|finish&seed=11 freezes a deterministic scene for
// screenshots: cars are placed by the seed, the camera is framed, and one
// frame is rendered without starting the loop.

import { CIRCUIT, TRACK, gridSlot, pointAt } from './track.js';
import { makeCar, stepCar, resetCarToTrack, PLAYER_TOP_SPEED } from './car.js';
import { makeRivals, stepRival, mulberry32, raceOrder } from './rivals.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  createCamera,
  buildGroundLayer,
  drawTrack,
  drawCar,
  drawSpeedLines,
  drawHud,
  drawTitle,
  drawResults,
  formatTime,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const camera = createCamera(canvas);
const ground = buildGroundLayer();
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);

const PLAYER_DEF = { name: 'You', color: '#ffd166', accent: '#e5484d', number: 1 };

let player;
let rivals = [];
let cars = [];
let skidMarks = [];
let phase = 'title'; // title | countdown | racing | finished
let paused = false;
let countdownStep = 3;
let countdownMs = 0;
let raceStartMs = 0;
let raceTimeMs = 0;
let goFlashMs = 0;
let lastFrameMs = 0;
let startButton = null;
let resultsButton = null;
let seed = 11;
// A frozen camera for screenshot scenes; when set, render() uses it instead
// of following the player, so a shot can frame the grid below the title.
let shotCamera = null;

function buildRace(rngSeed) {
  const random = mulberry32(rngSeed);
  const slot = gridSlot(0, -1);
  player = makeCar({
    name: PLAYER_DEF.name,
    color: PLAYER_DEF.color,
    accent: PLAYER_DEF.accent,
    number: PLAYER_DEF.number,
    isPlayer: true,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    s: slot.s,
    topSpeed: PLAYER_TOP_SPEED,
  });
  rivals = makeRivals(random);
  cars = [player, ...rivals.map((r) => r.car)];
  skidMarks = [];
  raceTimeMs = 0;
  goFlashMs = 0;
  countdownStep = 3;
  countdownMs = 0;
}

function startCountdown() {
  phase = 'countdown';
  countdownStep = 3;
  countdownMs = 0;
  for (const car of cars) {
    car.lapStartTime = 0;
    car.lap = 1;
    car.checkpoints = 0;
    car.finished = false;
    car.finishTimeMs = 0;
    car.totalProgress = car.s;
  }
  audio.countBeep(false);
}

function beginRace(nowMs) {
  phase = 'racing';
  raceStartMs = nowMs;
  for (const car of cars) car.lapStartTime = nowMs;
  goFlashMs = 900;
  audio.countBeep(true);
}

function restart() {
  buildRace(seed);
  phase = 'title';
  paused = false;
}

function step(dt, nowMs) {
  if (phase === 'countdown') {
    countdownMs += dt * 1000;
    const step = 3 - Math.floor(countdownMs / 700);
    if (step !== countdownStep) {
      countdownStep = step;
      if (countdownStep > 0) audio.countBeep(false);
    }
    if (countdownMs >= 2100) beginRace(nowMs);
    return;
  }
  if (phase !== 'racing') return;

  raceTimeMs = nowMs - raceStartMs;
  if (goFlashMs > 0) goFlashMs -= dt * 1000;

  const driving = input.driving(player.angle, player.x, player.y, camera);
  const skid = stepCar(player, driving, dt, nowMs);
  laySkid(skid);
  for (const rival of rivals) {
    const rskid = stepRival(rival, dt, nowMs, player.totalProgress);
    laySkid(rskid);
  }
  if (skidMarks.length > 900) skidMarks.splice(0, skidMarks.length - 900);

  audio.update(player.speed, PLAYER_TOP_SPEED, player.drifting, player.offTrack, true);

  if (player.finished && phase === 'racing') {
    phase = 'finished';
    audio.fanfare();
    audio.update(0, PLAYER_TOP_SPEED, false, false, false);
  }
}

function laySkid(skid) {
  if (skid.left) skidMarks.push(skid.left);
  if (skid.right) skidMarks.push(skid.right);
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (shotCamera) {
    camera.x = shotCamera.x;
    camera.y = shotCamera.y;
    camera.zoom = shotCamera.zoom;
  } else {
    camera.follow(player);
  }
  camera.apply(ctx);
  ctx.drawImage(ground, 0, 0);
  drawTrack(ctx, CIRCUIT);
  // Skid marks, oldest faintest.
  ctx.save();
  for (const mark of skidMarks) {
    ctx.fillStyle = `rgba(20,20,22,${mark.a})`;
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawSpeedLines(ctx, player, camera);
  for (const car of cars) drawCar(ctx, car);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const hudPhase = phase === 'racing' && goFlashMs > 0 ? 'go' : phase;
  drawHud(ctx, canvas, {
    player,
    cars,
    raceTimeMs,
    phase: hudPhase,
    countdown: countdownStep,
  });
  if (phase === 'title') startButton = drawTitle(ctx, canvas, { player, cars });
  if (phase === 'finished') resultsButton = drawResults(ctx, canvas, { player, cars, raceTimeMs });
  if (paused) {
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,14,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2 - 10);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#cfe3ef';
    ctx.fillText('P — resume    •    R — restart', canvas.width / 2, canvas.height / 2 + 32);
    ctx.restore();
  }
}

function frame(nowMs) {
  const dt = Math.min((nowMs - lastFrameMs) / 1000 || 0.016, 0.05);
  lastFrameMs = nowMs;
  if (!paused) step(dt, nowMs);
  render();
  handleKeys();
  input.endFrame();
  requestAnimationFrame(frame);
}

function handleKeys() {
  if (input.wasPressed('KeyM')) audio.setMuted(!audio.isMuted());
  if (input.wasPressed('KeyR')) restart();
  if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
    if (phase === 'racing' || phase === 'countdown') paused = !paused;
  }
  if (input.wasPressed('Enter') || input.wasPressed('Space')) {
    if (phase === 'title') startCountdown();
  }
  if (input.wasPressed('KeyT')) {
    // Quick reset to the road if the car gets truly stuck.
    resetCarToTrack(player);
  }
  if (input.mouse.down) {
    audio.unlock();
    const { x, y } = input.mouse;
    if (phase === 'title' && startButton && inside(x, y, startButton)) {
      startCountdown();
      input.mouse.down = false;
    } else if (phase === 'finished' && resultsButton && inside(x, y, resultsButton)) {
      restart();
      input.mouse.down = false;
    }
  }
}

function inside(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

// ---------------------------------------------------------------------------
// Screenshot mode: ?shot=<scene>&seed=<n> renders one frozen, deterministic
// scene so the screenshots are repeatable. No loop runs, no clock is read.
// ---------------------------------------------------------------------------

function applyShot(shot, shotSeed) {
  const random = mulberry32(shotSeed);
  buildRace(shotSeed);
  phase = 'racing';
  raceStartMs = 0;

  if (shot === 'title') {
    phase = 'title';
    countdownStep = 3;
    // Frame the grid below the title text: camera north of the start line,
    // zoomed out so the straight and the first bend read in one frame.
    shotCamera = { x: player.x + 320, y: player.y - 330, zoom: 0.62 };
  } else if (shot === 'race') {
    // Lap 2, mid-pack fight on the Cliff Straight: player P3, rivals around.
    placeAlongTrack(0.55, 2, random);
  } else if (shot === 'corner') {
    // The Gull Hairpin: player drifting through, rivals on its tail, with
    // skid marks already laid down the corner.
    placeAlongTrack(0.32, 2, random);
    layCornerSkids();
    player.drifting = true;
    player.speed = 330;
  } else if (shot === 'finish') {
    // The chequered flag: player crossing the line to win, rivals behind.
    placeAlongTrack(0.995, 3, random);
    player.finished = true;
    player.finishTimeMs = 53200;
    player.lap = 4;
    player.bestLapMs = 16900;
    player.lastLapMs = 17400;
    raceTimeMs = 53200;
    phase = 'finished';
    // Rivals cross a few seconds later, in race order.
    const order = raceOrder(cars);
    order.forEach((car, i) => {
      if (car.isPlayer) return;
      car.finished = true;
      car.finishTimeMs = 53200 + 1100 * i + Math.floor(random() * 500);
    });
    // Frame the finish line below the results panel, not behind it.
    shotCamera = { x: player.x - 150, y: player.y - 380, zoom: 0.62 };
  }
  camera.follow(player);
  render();
  document.title = 'shot-ready';
}

function placeAlongTrack(lapFraction, lap, random) {
  const order = raceOrder(cars);
  const base = CIRCUIT.length * lapFraction;
  const gaps = [0, -95, -190, -300, -420];
  order.forEach((car, i) => {
    const s = ((base + gaps[i]) % CIRCUIT.length + CIRCUIT.length) % CIRCUIT.length;
    const p = pointAt(s);
    const lane = (random() - 0.5) * 55;
    car.x = p.x + p.nx * lane;
    car.y = p.y + p.ny * lane;
    car.angle = p.angle + (random() - 0.5) * 0.12;
    car.s = s;
    car.lap = lap;
    car.speed = 380 + random() * 130;
    car.totalProgress = (lap - 1) * CIRCUIT.length + s;
    car.lapStartTime = 0;
    car.bestLapMs = 16800 + Math.floor(random() * 1200);
    car.lastLapMs = 17400 + Math.floor(random() * 1200);
  });
  // A lap takes about 17.5 s at race pace on this circuit.
  raceTimeMs = Math.floor((lap - 1) * 17500 + lapFraction * 17500);
  for (const car of cars) car.lapStartTime = 0;
}

/** Skid marks through the hairpin, as if the player just drifted it. */
function layCornerSkids() {
  const start = CIRCUIT.length * 0.30;
  for (let d = 0; d < 170; d += 9) {
    const p = pointAt(start + d);
    const drift = Math.sin(d / 40) * 12;
    skidMarks.push({ x: p.x + p.nx * (-18 + drift), y: p.y + p.ny * (-18 + drift), a: 0.5 });
    skidMarks.push({ x: p.x + p.nx * (18 + drift), y: p.y + p.ny * (18 + drift), a: 0.5 });
  }
}

// ---------------------------------------------------------------------------

function boot() {
  seed = Number(params.get('seed') || 11) || 11;
  const shot = params.get('shot');
  buildRace(seed);
  if (shot) {
    applyShot(shot, seed);
    return;
  }
  canvas.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });
  lastFrameMs = performance.now();
  requestAnimationFrame(frame);
}

boot();
