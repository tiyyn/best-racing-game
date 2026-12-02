// rivals.js — the four AI drivers: same physics, a racing line for a brain.
//
// Each rival picks a target speed from the curvature ahead (brake early for
// the hairpin, flat out on Cliff Straight), steers toward a point a little
// way up the road, and holds its own lane offset so the field spreads out.
// A gentle rubber band keeps the pack together without ever gifting a win.

import { CIRCUIT, maxCurveAhead, pointAt } from './track.js';
import { makeCar, stepCar } from './car.js';

/** The four rivals: distinct colours, silhouettes and temperaments. */
export const RIVAL_DEFS = [
  { name: 'Mara Voss', color: '#e5484d', accent: '#ffd166', number: 7, topSpeed: 548, accel: 335, grip: 1.0, lane: -26, skill: 0.97 },
  { name: 'Kaito Ren', color: '#3a86ff', accent: '#ffffff', number: 12, topSpeed: 556, accel: 330, grip: 0.98, lane: 24, skill: 0.94 },
  { name: 'Ines Duarte', color: '#06d6a0', accent: '#073b4c', number: 23, topSpeed: 540, accel: 345, grip: 1.02, lane: -8, skill: 0.9 },
  { name: 'Tomas Beck', color: '#f4a259', accent: '#5c374c', number: 31, topSpeed: 532, accel: 325, grip: 0.96, lane: 10, skill: 0.86 },
];

/** Seeded random in [0, 1): the same seed always deals the same race. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build the rival cars on the grid behind the player. */
export function makeRivals(random) {
  return RIVAL_DEFS.map((def, i) => {
    const slot = i + 1;
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const back = 55 + row * 78;
    const s = CIRCUIT.length - back;
    const p = pointAt(s);
    const across = side * 30;
    const jitter = (random() - 0.5) * 8;
    return {
      car: makeCar({
        name: def.name,
        color: def.color,
        accent: def.accent,
        number: def.number,
        x: p.x + p.nx * (across + jitter),
        y: p.y + p.ny * (across + jitter),
        angle: p.angle,
        s,
        topSpeed: def.topSpeed,
        accel: def.accel,
        grip: def.grip,
      }),
      def,
      // Each rival wobbles around its lane so no two drive the same line.
      wobble: random() * Math.PI * 2,
      wobbleSpeed: 0.4 + random() * 0.5,
    };
  });
}

/**
 * One AI step: look ahead, choose a speed, steer at the racing line.
 * `playerProgress` lets the band pull a straggler up or hold a runaway back.
 */
export function stepRival(rival, dt, nowMs, playerProgress) {
  const car = rival.car;
  if (car.finished) {
    // A finished rival cruises home gently instead of parking on the line.
    return stepCar(car, { throttle: 0.25, brake: 0, steer: 0 }, dt, nowMs);
  }
  const lookAhead = 150 + Math.abs(car.speed) * 0.55;
  const aim = pointAt(car.s + lookAhead);
  const wob = Math.sin(nowMs / 1000 * rival.wobbleSpeed + rival.wobble) * 14;
  const targetX = aim.x + aim.nx * (rival.def.lane + wob);
  const targetY = aim.y + aim.ny * (rival.def.lane + wob);

  // Steer toward the aim point.
  const wantAngle = Math.atan2(targetY - car.y, targetX - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Target speed from the corner ahead: tight bends want a lift, the
  // straights want everything. Skill scales how late the rival brakes.
  const curve = maxCurveAhead(car.s + Math.abs(car.speed) * 0.5, 420);
  const cornerSpeed = 560 - Math.min(1, curve * 260) * 330;
  let targetSpeed = Math.min(car.topSpeed, cornerSpeed * rival.def.skill + 40);

  // Rubber band: a rival more than a lap's quarter behind the player gets a
  // nudge; one far ahead gets a small lift of the throttle.
  const gap = playerProgress - car.totalProgress;
  if (gap > CIRCUIT.length * 0.25) targetSpeed *= 1.06;
  if (gap < -CIRCUIT.length * 0.3) targetSpeed *= 0.94;

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 25 ? 1 : 0;
  return stepCar(car, { throttle, brake, steer }, dt, nowMs);
}

/** Race order by total progress, best first. */
export function raceOrder(cars) {
  return [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
}
