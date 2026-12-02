// sim-test.mjs — headless smoke test of the race logic (not part of the game).
// Drives the player with a simple autopilot and the rivals with their AI for
// 240 simulated seconds, then reports laps, positions and finish times.
import { CIRCUIT, gridSlot, maxCurveAhead, pointAt } from '../game/src/track.js';
import { makeCar, stepCar, PLAYER_TOP_SPEED } from '../game/src/car.js';
import { makeRivals, stepRival, mulberry32, raceOrder } from '../game/src/rivals.js';

const random = mulberry32(11);
const grid = gridSlot(0, -1);
const player = makeCar({
  name: 'You', color: '#ffd166', accent: '#e5484d', number: 1, isPlayer: true,
  x: grid.x, y: grid.y, angle: grid.angle, s: grid.s, topSpeed: PLAYER_TOP_SPEED,
});
const rivals = makeRivals(random);
const cars = [player, ...rivals.map((r) => r.car)];
for (const car of cars) car.lapStartTime = 0;

let now = 0;
const dt = 1 / 60;
let playerOffTrackFrames = 0;
console.log('track length px:', CIRCUIT.length);
for (let step = 0; step < 240 * 60; step++) {
  now += dt * 1000;
  // Autopilot: rival-style lookahead and corner-speed braking.
  if (!player.finished) {
    const lookAhead = 150 + Math.abs(player.speed) * 0.55;
    const aim = pointAt(player.s + lookAhead);
    const want = Math.atan2(aim.y - player.y, aim.x - player.x);
    let diff = want - player.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const curve = maxCurveAhead(player.s + Math.abs(player.speed) * 0.5, 420);
    const cornerSpeed = 560 - Math.min(1, curve * 260) * 330;
    const skid = stepCar(player, {
      throttle: player.speed < cornerSpeed ? 1 : 0,
      brake: player.speed > cornerSpeed + 25 ? 1 : 0,
      steer: Math.max(-1, Math.min(1, diff * 2.4)),
    }, dt, now);
    if (player.offTrack) playerOffTrackFrames++;
  }
  for (const rival of rivals) {
    if (!rival.car.finished) stepRival(rival, dt, now, player.totalProgress);
  }
  if (player.finished && rivals.every((r) => r.car.finished)) break;
}

const order = raceOrder(cars);
console.log('simulated ms:', Math.round(now));
console.log('player lap:', player.lap, 'finished:', player.finished, 'time:', player.finishTimeMs);
console.log('player best lap ms:', player.bestLapMs, 'last lap ms:', player.lastLapMs);
console.log('player off-track frames:', playerOffTrackFrames, 'of', Math.round(now / (1000 * dt)));
order.forEach((car, i) => {
  console.log(`${i + 1}. ${car.name} lap ${car.lap} finished=${car.finished} time=${car.finishTimeMs || '-'} best=${car.bestLapMs || '-'}`);
});
if (!player.finished) {
  console.log('PLAYER DID NOT FINISH — check lap logic');
  process.exitCode = 1;
}
