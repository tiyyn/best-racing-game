// track.js — the Ember Coast circuit: its shape, sampling and progress queries.
//
// The circuit is a closed loop built from a Catmull-Rom spline through a set of
// hand-placed control points. The road is the band around the sampled centreline;
// everything else (sand, grass, sea, kerbs, brake boards) is drawn from the same
// samples, so the track, the minimap and the physics all agree on one shape.

export const TRACK = {
  name: 'Ember Coast Grand Prix',
  laps: 3,
  roadHalfWidth: 62,
  // World size in pixels. The loop lives inside this box with room for runoff.
  worldWidth: 2300,
  worldHeight: 1500,
};

/** Control points of the centreline, in world coordinates, in driving order. */
export const CONTROL_POINTS = [
  { x: 350, y: 1150 }, // start straight, heading east along the south edge
  { x: 800, y: 1180 },
  { x: 1250, y: 1150 },
  { x: 1680, y: 1080 }, // Sunset Sweep, a long fast right-hander
  { x: 1980, y: 900 },
  { x: 2050, y: 620 }, // Cliff Straight, the fastest part of the lap
  { x: 1980, y: 360 },
  { x: 1750, y: 210 }, // Gull Hairpin, the slowest corner on the lap
  { x: 1450, y: 260 },
  { x: 1300, y: 430 }, // the Esses, left-right-left
  { x: 1080, y: 330 },
  { x: 900, y: 180 },
  { x: 620, y: 260 }, // Lighthouse Loop, a tightening left
  { x: 420, y: 480 },
  { x: 330, y: 760 }, // Harbour Bend, a long left back to the straight
  { x: 300, y: 980 },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Sample the closed spline into evenly spaced points with a tangent, a normal
 * and a curvature estimate at each one. `step` is the target spacing in pixels.
 */
export function sampleTrack(step = 6) {
  const n = CONTROL_POINTS.length;
  const raw = [];
  const perSegment = 24;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / perSegment));
    }
  }
  // Resample to even spacing by walking the dense polyline and emitting a
  // sample every `step` pixels of real road, so `s` measures true distance.
  const samples = [];
  let acc = 0;
  let prev = raw[raw.length - 1];
  let nextEmit = 0;
  const totalLen = (() => {
    let l = 0;
    let p = raw[raw.length - 1];
    for (const q of raw) {
      l += Math.hypot(q.x - p.x, q.y - p.y);
      p = q;
    }
    return l;
  })();
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    let seg = Math.hypot(p.x - prev.x, p.y - prev.y);
    let px = prev.x;
    let py = prev.y;
    while (acc + seg >= nextEmit) {
      const f = seg === 0 ? 0 : (nextEmit - acc) / seg;
      const x = px + (p.x - px) * f;
      const y = py + (p.y - py) * f;
      samples.push({ x, y });
      nextEmit += step;
      if (nextEmit > totalLen) break;
    }
    acc += seg;
    prev = p;
  }
  const count = samples.length;
  const out = samples.map((p, i) => {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    // Curvature from the turn of the tangent between neighbours.
    const c = samples[(i + 2) % count];
    const t1 = Math.atan2(b.y - a.y, b.x - a.x);
    const t2 = Math.atan2(c.y - b.y, c.x - b.x);
    let turn = t2 - t1;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    return {
      x: p.x,
      y: p.y,
      angle: Math.atan2(ty, tx),
      nx,
      ny,
      curve: turn,
    };
  });
  return { points: out, length: count * step, step };
}

/** The sampled circuit, built once when the module loads. */
export const CIRCUIT = sampleTrack(6);

/** Point on the centreline at distance `s` along the lap (wraps). */
export function pointAt(s) {
  const pts = CIRCUIT.points;
  const wrapped = ((s % CIRCUIT.length) + CIRCUIT.length) % CIRCUIT.length;
  const i = Math.floor(wrapped / CIRCUIT.step) % pts.length;
  const f = wrapped / CIRCUIT.step - Math.floor(wrapped / CIRCUIT.step);
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle,
    nx: a.nx,
    ny: a.ny,
    curve: a.curve,
  };
}

/**
 * Find the nearest centreline sample to a world position and return the
 * distance along the lap, the lateral offset from the centreline and the
 * straight-line distance to it. The search starts from a hint index so it
 * stays cheap when called every frame for every car.
 */
export function nearestOnTrack(x, y, hint = 0) {
  const pts = CIRCUIT.points;
  const count = pts.length;
  let best = hint % count;
  let bestD = Infinity;
  // Scan a window around the hint; cars never teleport far in one frame.
  for (let k = -40; k <= 40; k++) {
    const i = (((hint + k) % count) + count) % count;
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the window missed (a reset or a teleport), fall back to a full scan.
  if (bestD > 400 * 400) {
    for (let i = 0; i < count; i++) {
      const dx = x - pts[i].x;
      const dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const p = pts[best];
  const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return {
    s: best * CIRCUIT.step,
    index: best,
    lateral,
    distance: Math.sqrt(bestD),
    point: p,
  };
}

/** Sharpest curvature in the next `ahead` pixels after distance `s`. */
export function maxCurveAhead(s, ahead = 320) {
  const pts = CIRCUIT.points;
  const start = Math.floor(s / CIRCUIT.step) % pts.length;
  const steps = Math.ceil(ahead / CIRCUIT.step);
  let worst = 0;
  for (let k = 0; k < steps; k++) {
    const c = Math.abs(pts[(start + k) % pts.length].curve);
    if (c > worst) worst = c;
  }
  return worst;
}

/** Where the start/finish line sits: distance 0 on the lap, on the south straight. */
export const START = pointAt(0);

/** Grid slot `i` (0 = pole) behind the start line, `lane` -1/0/1 across the road. */
export function gridSlot(i, lane) {
  const row = Math.floor(i / 2);
  const side = i % 2 === 0 ? -1 : 1;
  const back = 55 + row * 78;
  const s = CIRCUIT.length - back;
  const p = pointAt(s);
  const across = (lane ?? side) * 30;
  return {
    x: p.x + p.nx * across,
    y: p.y + p.ny * across,
    angle: p.angle,
    s,
  };
}
