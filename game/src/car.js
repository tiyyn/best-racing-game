// car.js — one race car: arcade physics with drift, grip and runoff.
//
// A car has a heading, a forward speed and a sideways (drift) velocity. The
// steering only bites while the car is moving, hard steering at speed breaks
// the rear loose and leaves skid marks, and leaving the asphalt costs grip and
// speed. All speeds are in world pixels per second.

import { CIRCUIT, TRACK, nearestOnTrack, pointAt } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

/** Player top speed on the straight, in px/s (about 235 km/h on the HUD scale). */
export const PLAYER_TOP_SPEED = 560;

export function makeCar(options) {
  return {
    // Identity / looks
    name: options.name,
    color: options.color,
    accent: options.accent,
    number: options.number,
    isPlayer: !!options.isPlayer,
    // Pose
    x: options.x,
    y: options.y,
    angle: options.angle,
    speed: 0,
    driftX: 0,
    driftY: 0,
    // Race state
    s: options.s || 0,
    trackIndex: 0,
    lateral: 0,
    offTrack: false,
    lap: 1,
    lapStartTime: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    totalProgress: 0,
    finished: false,
    finishTimeMs: 0,
    checkpoints: 0,
    // Feel
    drifting: false,
    skidLeft: 0,
    skidRight: 0,
    scrape: 0,
    topSpeed: options.topSpeed || PLAYER_TOP_SPEED,
    accel: options.accel || 340,
    grip: options.grip || 1,
  };
}

/**
 * Advance one car by `dt` seconds. `input` is { throttle, brake, steer }
 * with steer in [-1, 1]. Returns the skid events this step produced so the
 * renderer can lay down tyre marks.
 */
export function stepCar(car, input, dt, nowMs) {
  const onRoad = !car.offTrack;
  const grip = car.grip * (onRoad ? 1 : 0.45);

  // Throttle / brake / drag.
  if (input.throttle > 0) {
    car.speed += car.accel * input.throttle * dt * (onRoad ? 1 : 0.55);
  }
  if (input.brake > 0) {
    car.speed -= (input.brake > 0.5 ? 620 : 300) * input.brake * dt;
    if (car.speed < 0) car.speed = Math.max(car.speed, -120);
  }
  if (!input.throttle && !input.brake) {
    car.speed -= car.speed * 0.25 * dt;
  }
  // Air drag grows with the square of speed; top speed is the balance point.
  const drag = 0.00045 * car.speed * Math.abs(car.speed);
  car.speed -= drag * dt;
  if (car.speed > car.topSpeed) car.speed = car.topSpeed;
  if (Math.abs(car.speed) < 4 && !input.throttle) car.speed = 0;

  // Steering: sharper at low speed, lazier at full chat, and it needs motion.
  const speedFactor = Math.min(Math.abs(car.speed) / 220, 1);
  const steerAuthority = 2.5 * speedFactor * (1 - 0.45 * Math.min(Math.abs(car.speed) / car.topSpeed, 1));
  const steer = input.steer * steerAuthority * grip * (car.speed < 0 ? -1 : 1);
  const prevAngle = car.angle;
  car.angle += steer * dt;

  // Drift: hard steering at speed slides the tail out.
  const yawRate = Math.abs(car.angle - prevAngle) / Math.max(dt, 0.001);
  const wantDrift = Math.abs(input.steer) > 0.55 && Math.abs(car.speed) > 260 && onRoad;
  car.drifting = wantDrift;
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = -forwardY;
  const rightY = forwardX;

  // Split velocity into forward and sideways parts, then bleed the sideways
  // part away at the grip rate — slowly while drifting, fast while gripping.
  let vx = forwardX * car.speed + car.driftX;
  let vy = forwardY * car.speed + car.driftY;
  const sideSpeed = vx * rightX + vy * rightY;
  const bleed = wantDrift ? 1.6 : 7.5;
  const newSide = sideSpeed * Math.max(0, 1 - bleed * dt);
  const fwdSpeed = vx * forwardX + vy * forwardY;
  vx = forwardX * fwdSpeed + rightX * newSide;
  vy = forwardY * fwdSpeed + rightY * newSide;
  car.driftX = vx - forwardX * car.speed;
  car.driftY = vy - forwardY * car.speed;

  car.x += vx * dt;
  car.y += vy * dt;

  // Where are we on the circuit now?
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = near.lateral;
  car.offTrack = Math.abs(near.lateral) > TRACK.roadHalfWidth + 4;
  if (car.offTrack) {
    car.speed -= car.speed * 0.9 * dt;
    car.scrape = Math.min(1, car.scrape + dt * 3);
  } else {
    car.scrape = Math.max(0, car.scrape - dt * 2);
  }

  // Lap / checkpoint bookkeeping. A lap only counts when the car crosses
  // the start line having passed the three quarter-line boundaries since
  // the previous crossing — starting on the grid, in the last quarter,
  // must not count as a lap the moment the lights go out.
  const quarter = CIRCUIT.length / 4;
  const prevS = car.s;
  car.s = near.s;
  const prevQ = Math.floor(prevS / quarter);
  const newQ = Math.floor(car.s / quarter);
  const crossed = prevS > CIRCUIT.length * 0.75 && car.s < CIRCUIT.length * 0.25;
  if (crossed) {
    if (car.checkpoints >= 3) {
      car.lap += 1;
      const lapMs = nowMs - car.lapStartTime;
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lapStartTime = nowMs;
      if (car.lap > TRACK.laps) {
        car.finished = true;
        car.finishTimeMs = nowMs;
      }
    }
    car.checkpoints = 0;
  } else if (newQ > prevQ && car.s > prevS) {
    car.checkpoints += newQ - prevQ;
  }
  car.totalProgress = (Math.min(car.lap, TRACK.laps + 1) - 1) * CIRCUIT.length + car.s;

  // Skid mark anchors for the renderer.
  const skid = { left: null, right: null };
  if (car.drifting || (car.offTrack && Math.abs(car.speed) > 120)) {
    const bx = car.x - forwardX * 16;
    const by = car.y - forwardY * 16;
    skid.left = { x: bx + rightX * -9, y: by + rightY * -9, a: 0.55 };
    skid.right = { x: bx + rightX * 9, y: by + rightY * 9, a: 0.55 };
  }
  return skid;
}

/** Put a car back on the road at its nearest centreline point, slowly. */
export function resetCarToTrack(car) {
  const p = pointAt(car.s);
  car.x = p.x;
  car.y = p.y;
  car.angle = p.angle;
  car.speed = 0;
  car.driftX = 0;
  car.driftY = 0;
}

/** HUD speed: world px/s mapped to a road-car km/h scale. */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.42);
}
