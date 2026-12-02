// render.js — everything the player sees, drawn on one canvas.
//
// The camera follows the player car (north-up, no rotation, so the track
// keeps its shape on screen). The world is drawn in layers: sea and sand,
// grass, the asphalt with kerbs and brake boards, skid marks, the cars, then
// the HUD — lap, position, speed, times, start lights and the minimap —
// kept at the screen edges so it never sits on the road.

import { CIRCUIT, TRACK, pointAt } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from './car.js';

export function createCamera(canvas) {
  return {
    x: 0,
    y: 0,
    zoom: 0.72,
    width: canvas.width,
    height: canvas.height,
    follow(car) {
      this.x = car.x;
      this.y = car.y;
    },
    screenToWorld(sx, sy) {
      return {
        x: this.x + (sx - this.width / 2) / this.zoom,
        y: this.y + (sy - this.height / 2) / this.zoom,
      };
    },
    apply(ctx) {
      ctx.setTransform(this.zoom, 0, 0, this.zoom, this.width / 2 - this.x * this.zoom, this.height / 2 - this.y * this.zoom);
    },
  };
}

/** Pre-render the ground (sea, sand, grass) once: it never changes. */
export function buildGroundLayer() {
  const off = document.createElement('canvas');
  off.width = TRACK.worldWidth;
  off.height = TRACK.worldHeight;
  const g = off.getContext('2d');
  // Sea along the east edge, sand beside it.
  g.fillStyle = '#1d6f8f';
  g.fillRect(0, 0, off.width, off.height);
  g.fillStyle = '#e8d5a3';
  g.fillRect(0, 0, 1990, off.height);
  // Grass infield and outfield.
  g.fillStyle = '#5d9b4a';
  g.fillRect(0, 0, 1990, off.height);
  // Mow stripes for a kept-park look.
  g.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < off.height; y += 120) {
    g.fillRect(0, y, 1990, 60);
  }
  // A few trees and bushes, placed by hand so the park reads at a glance.
  const trees = [
    [560, 620, 26], [760, 480, 30], [1500, 700, 28], [1150, 800, 24],
    [980, 950, 30], [1650, 500, 26], [520, 900, 24], [1350, 950, 28],
    [700, 1050, 22], [1850, 780, 24], [1050, 560, 26], [1450, 480, 22],
  ];
  for (const [x, y, r] of trees) {
    g.fillStyle = '#3f7d33';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5da244';
    g.beginPath();
    g.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6b4a2b';
    g.fillRect(x - 3, y + r * 0.5, 6, 12);
  }
  // Beach umbrellas on the sand strip.
  const umbrellas = [[2100, 300], [2160, 700], [2080, 1100], [2200, 1250]];
  for (const [x, y] of umbrellas) {
    g.fillStyle = '#e5484d';
    g.beginPath();
    g.arc(x, y, 16, Math.PI, 0);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(x, y, 16, Math.PI * 1.5, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#8a6d3b';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y + 22);
    g.stroke();
  }
  return off;
}

/** Draw the asphalt, kerbs, centre dashes and brake boards from the samples. */
export function drawTrack(ctx, circuit) {
  const pts = circuit.points;
  const half = TRACK.roadHalfWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Kerb edge (red/white) — a fat stroke under the asphalt.
  ctx.strokeStyle = '#d8d8d8';
  ctx.lineWidth = half * 2 + 16;
  traceCentreline(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = '#c8443c';
  ctx.lineWidth = half * 2 + 16;
  ctx.setLineDash([34, 34]);
  traceCentreline(ctx, pts);
  ctx.stroke();
  ctx.setLineDash([]);
  // Asphalt.
  ctx.strokeStyle = '#3c4148';
  ctx.lineWidth = half * 2;
  traceCentreline(ctx, pts);
  ctx.stroke();
  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  traceOffset(ctx, pts, half - 6);
  ctx.stroke();
  traceOffset(ctx, pts, -(half - 6));
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  traceCentreline(ctx, pts);
  ctx.stroke();
  ctx.setLineDash([]);
  // Brake boards before the hairpin and the Esses: "100 / 50" markers.
  drawBrakeBoard(ctx, 0.86, '100');
  drawBrakeBoard(ctx, 0.9, '50');
  drawBrakeBoard(ctx, 0.62, '100');
  drawBrakeBoard(ctx, 0.66, '50');
  // Start/finish line: a chequered band across the road at s = 0.
  drawFinishLine(ctx);
}

function traceCentreline(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function traceOffset(ctx, pts, off) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = p.x + p.nx * off;
    const y = p.y + p.ny * off;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function drawBrakeBoard(ctx, lapFraction, text) {
  const p = pointAt(CIRCUIT.length * lapFraction);
  ctx.save();
  ctx.translate(p.x + p.nx * (TRACK.roadHalfWidth + 26), p.y + p.ny * (TRACK.roadHalfWidth + 26));
  ctx.fillStyle = '#f5f0e1';
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 3;
  ctx.fillRect(-20, -15, 40, 30);
  ctx.strokeRect(-20, -15, 40, 30);
  ctx.fillStyle = '#c8443c';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawFinishLine(ctx) {
  const p = pointAt(0);
  const half = TRACK.roadHalfWidth;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const cols = 8;
  const rows = 2;
  const cw = (half * 2) / cols;
  const ch = 13;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(-half + c * cw, -ch + r * ch, cw, ch);
    }
  }
  // A small gantry over the line so the finish reads from far away.
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-half - 8, -52);
  ctx.lineTo(-half - 8, -26);
  ctx.moveTo(half + 8, -52);
  ctx.lineTo(half + 8, -26);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-half - 8, -64, half * 2 + 16, 14);
  ctx.fillStyle = '#1d1d1d';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', 0, -57);
  ctx.restore();
}

/** One car, drawn top-down: body, cabin, stripes, number and headlights. */
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 8);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
  ctx.fill();
  // Nose taper.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(CAR_LENGTH / 2 - 8, -CAR_WIDTH / 2 + 3);
  ctx.lineTo(CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2 + 9);
  ctx.lineTo(CAR_LENGTH / 2 + 4, CAR_WIDTH / 2 - 9);
  ctx.lineTo(CAR_LENGTH / 2 - 8, CAR_WIDTH / 2 - 3);
  ctx.closePath();
  ctx.fill();
  // Racing stripe.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 + 4, -3, CAR_LENGTH - 8, 6);
  // Cabin.
  ctx.fillStyle = '#1c2733';
  ctx.beginPath();
  ctx.roundRect(-8, -8, 18, 16, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,210,235,0.85)';
  ctx.beginPath();
  ctx.roundRect(-4, -6, 10, 12, 3);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = '#222';
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 6, CAR_WIDTH + 4);
  // Number roundel on the roof.
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-2, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -2, 0.5);
  // Headlights.
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(CAR_LENGTH / 2 + 1, -CAR_WIDTH / 2 + 6, 3, 4);
  ctx.fillRect(CAR_LENGTH / 2 + 1, CAR_WIDTH / 2 - 10, 3, 4);
  // Drift smoke puff.
  if (car.drifting) {
    ctx.fillStyle = 'rgba(240,240,240,0.5)';
    ctx.beginPath();
    ctx.arc(-CAR_LENGTH / 2 - 6, -8, 7, 0, Math.PI * 2);
    ctx.arc(-CAR_LENGTH / 2 - 10, 8, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Name tag above rivals so the field reads at a glance.
  if (!car.isPlayer) {
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(car.name, car.x + 1, car.y - CAR_WIDTH / 2 - 5);
    ctx.fillStyle = '#fff';
    ctx.fillText(car.name, car.x, car.y - CAR_WIDTH / 2 - 6);
    ctx.restore();
  }
}

/** Speed lines and dust while the player is flat out or off the road. */
export function drawSpeedLines(ctx, car, camera) {
  if (Math.abs(car.speed) < 300) return;
  const count = Math.min(10, Math.floor((Math.abs(car.speed) - 300) / 25));
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 120 + Math.random() * 260;
    const x = car.x + Math.cos(a) * r;
    const y = car.y + Math.sin(a) * r;
    const dir = Math.atan2(car.y - y, car.x - x);
    const len = 14 + Math.random() * 22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(dir) * len, y + Math.sin(dir) * len);
    ctx.stroke();
  }
  ctx.restore();
}

/** Format a millisecond time as M:SS.mmm. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const mm = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
}

/** The HUD: lap, position, speed, times — pinned to the screen edges. */
export function drawHud(ctx, canvas, state) {
  const { player, cars, raceTimeMs, phase, countdown } = state;
  const order = [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
  const position = order.indexOf(player) + 1;
  ctx.save();
  ctx.textBaseline = 'middle';

  // Top-left: lap and position.
  panel(ctx, 16, 14, 250, 92);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, TRACK.laps)}/${TRACK.laps}`, 32, 40);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`P${position} / ${cars.length}`, 32, 76);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(player.finished ? 'FINISHED' : `RACE ${formatTime(raceTimeMs)}`, 250, 40);
  ctx.fillStyle = '#cfe3ef';
  ctx.fillText(`BEST ${formatTime(player.bestLapMs)}`, 250, 76);

  // Top-centre: start lights.
  if (phase === 'countdown' || phase === 'title') {
    const cx = canvas.width / 2;
    ctx.fillStyle = 'rgba(10,14,18,0.85)';
    ctx.beginPath();
    ctx.roundRect(cx - 96, 16, 192, 52, 10);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const lit = countdown >= 3 - i;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a2020';
      ctx.beginPath();
      ctx.arc(cx - 56 + i * 56, 42, 17, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,80,60,0.4)';
        ctx.beginPath();
        ctx.arc(cx - 56 + i * 56, 42, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (phase === 'go') {
    ctx.fillStyle = '#06d6a0';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', canvas.width / 2, 90);
  }

  // Bottom-left: big speedometer.
  panel(ctx, 16, canvas.height - 108, 220, 92);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(speedKmh(player)), 34, canvas.height - 76);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('km/h', 118, canvas.height - 52);
  ctx.fillStyle = '#cfe3ef';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(player.offTrack ? 'OFF TRACK — SLOW DOWN' : player.drifting ? 'DRIFT!' : 'EMBER COAST GP', 34, canvas.height - 32);

  // Bottom-right: minimap.
  drawMinimap(ctx, canvas, cars, player);

  // Top-right: live standings.
  panel(ctx, canvas.width - 236, 14, 220, 30 + order.length * 24);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('STANDINGS', canvas.width - 220, 32);
  order.forEach((car, i) => {
    const y = 56 + i * 24;
    ctx.fillStyle = car.color;
    ctx.fillRect(canvas.width - 220, y - 7, 14, 14);
    ctx.fillStyle = car.isPlayer ? '#ffd166' : '#fff';
    ctx.font = (car.isPlayer ? 'bold ' : '') + '15px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${car.name}${car.finished ? '  ✓' : ''}`, canvas.width - 200, y);
  });
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,12,16,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawMinimap(ctx, canvas, cars, player) {
  const mw = 220;
  const mh = 142;
  const x0 = canvas.width - mw - 16;
  const y0 = canvas.height - mh - 16;
  panel(ctx, x0, y0, mw, mh);
  const sx = mw / TRACK.worldWidth;
  const sy = mh / TRACK.worldHeight;
  const scale = Math.min(sx, sy) * 0.94;
  const ox = x0 + (mw - TRACK.worldWidth * scale) / 2;
  const oy = y0 + (mh - TRACK.worldHeight * scale) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, mw, mh);
  ctx.clip();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  CIRCUIT.points.forEach((p, i) => {
    const x = ox + p.x * scale;
    const y = oy + p.y * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  // Finish line tick on the map.
  const fp = pointAt(0);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(ox + fp.x * scale - 3, oy + fp.y * scale - 3, 6, 6);
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Title screen overlay with the race name and the start button. */
export function drawTitle(ctx, canvas, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(6,10,14,0.45)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('MAKE.FUN  PRESENTS', canvas.width / 2, 150);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('EMBER COAST', canvas.width / 2, 235);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('GRAND PRIX', canvas.width / 2, 315);
  ctx.fillStyle = '#e8f1f6';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('3 laps around the coast  •  5 cars  •  brake late, drift the hairpin', canvas.width / 2, 368);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#b9cdd9';
  ctx.fillText('Drive:  ↑ / W accelerate   ↓ / S brake   ← → / A D steer   —   or hold the mouse on the road to steer', canvas.width / 2, 402);
  ctx.fillText('R restart   •   P pause   •   M mute', canvas.width / 2, 430);
  // Start button.
  const bx = canvas.width / 2 - 130;
  const by = 480;
  ctx.fillStyle = '#e5484d';
  ctx.beginPath();
  ctx.roundRect(bx, by, 260, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('START RACE', canvas.width / 2, by + 33);
  ctx.restore();
  return { x: bx, y: by, w: 260, h: 64 };
}

/** Finish overlay: final standings, lap times and the restart button. */
export function drawResults(ctx, canvas, state) {
  const { cars, player, raceTimeMs } = state;
  const order = [...cars].sort((a, b) => (a.finishTimeMs || Infinity) - (b.finishTimeMs || Infinity));
  ctx.save();
  ctx.fillStyle = 'rgba(6,10,14,0.62)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('🏁  RACE FINISHED', cx, 130);
  const pos = order.indexOf(player) + 1;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`You finished P${pos} — ${formatTime(raceTimeMs)}`, cx, 185);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3ef';
  ctx.fillText(`Best lap ${formatTime(player.bestLapMs)}   •   Last lap ${formatTime(player.lastLapMs)}`, cx, 222);
  // Standings table.
  const tw = 520;
  const tx = cx - tw / 2;
  panel(ctx, tx, 250, tw, 40 + order.length * 34);
  order.forEach((car, i) => {
    const y = 280 + i * 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.color;
    ctx.fillRect(tx + 22, y - 9, 16, 16);
    ctx.fillStyle = car.isPlayer ? '#ffd166' : '#fff';
    ctx.font = (car.isPlayer ? 'bold ' : '') + '20px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${car.name}`, tx + 50, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cfe3ef';
    ctx.fillText(car.finishTimeMs ? formatTime(car.finishTimeMs) : '—', tx + tw - 22, y);
  });
  // Restart button.
  const bx = cx - 130;
  const by = 250 + 40 + order.length * 34 + 28;
  ctx.fillStyle = '#e5484d';
  ctx.beginPath();
  ctx.roundRect(bx, by, 260, 60, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RACE AGAIN  (R)', cx, by + 31);
  ctx.restore();
  return { x: bx, y: by, w: 260, h: 60 };
}
