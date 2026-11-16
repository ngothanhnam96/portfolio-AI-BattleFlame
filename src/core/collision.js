// Collision and hit detection: ray vs box, ray vs capsule, a grid ray march through the arena,
// and moving a body (player, bot, grenade) so it slides along walls and lands on crates.

import { CELL } from "./levels.js";

export const GRAVITY = 15;
const EPS = 1e-4;

/** Ray vs axis-aligned box (slab test). Returns the entry distance, 0 if inside, or Infinity. */
export function rayAABB(o, d, min, max, maxT = Infinity) {
  let t0 = 0;
  let t1 = maxT;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    const inv = 1 / d[i];
    let tn = (min[i] - o[i]) * inv;
    let tf = (max[i] - o[i]) * inv;
    if (tn > tf) [tn, tf] = [tf, tn];
    if (tn > t0) t0 = tn;
    if (tf < t1) t1 = tf;
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/** Ray (unit direction) vs sphere. */
export function raySphere(o, d, c, r) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc;
  if (h < 0) return Infinity;
  const s = Math.sqrt(h);
  const t = -b - s;
  if (t >= 0) return t;
  return -b + s >= 0 ? 0 : Infinity;
}

/**
 * Ray (unit direction) vs capsule with segment a–b and radius r. Returns the hit distance or
 * Infinity. Cylinder part first, then the two end spheres.
 */
export function rayCapsule(o, d, a, b, r) {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const oa = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const baba = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const bard = ba[0] * d[0] + ba[1] * d[1] + ba[2] * d[2];
  const baoa = ba[0] * oa[0] + ba[1] * oa[1] + ba[2] * oa[2];
  const rdoa = d[0] * oa[0] + d[1] * oa[1] + d[2] * oa[2];
  const oaoa = oa[0] * oa[0] + oa[1] * oa[1] + oa[2] * oa[2];
  const A = baba - bard * bard;
  let best = Infinity;
  if (A > 1e-12) {
    const B = baba * rdoa - baoa * bard;
    const C = baba * oaoa - baoa * baoa - r * r * baba;
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A;
      const y = baoa + t * bard;
      if (t >= 0 && y > 0 && y < baba) best = t;
    }
  }
  return Math.min(best, raySphere(o, d, a, r), raySphere(o, d, b, r));
}

/**
 * March a ray through the arena grid and return the nearest solid hit (walls, crates) or the
 * floor. `d` must be a unit vector. Returns { t, cell } with t = Infinity when nothing is hit
 * within maxT.
 */
export function raycastLevel(level, o, d, maxT = 200) {
  let best = Infinity;
  let cell = null;
  // Floor plane.
  if (d[1] < -1e-9) {
    const tf = -o[1] / d[1];
    if (tf >= 0 && tf < maxT) best = tf;
  }
  // 2D DDA over the cells the ray's ground shadow passes through.
  let cx = Math.floor(o[0] / CELL);
  let cz = Math.floor(o[2] / CELL);
  const stepX = d[0] > 0 ? 1 : -1;
  const stepZ = d[2] > 0 ? 1 : -1;
  const dx = Math.abs(d[0]) < 1e-12 ? Infinity : Math.abs(CELL / d[0]);
  const dz = Math.abs(d[2]) < 1e-12 ? Infinity : Math.abs(CELL / d[2]);
  let tx = Math.abs(d[0]) < 1e-12 ? Infinity : (((d[0] > 0 ? cx + 1 : cx) * CELL - o[0]) / d[0]);
  let tz = Math.abs(d[2]) < 1e-12 ? Infinity : (((d[2] > 0 ? cz + 1 : cz) * CELL - o[2]) / d[2]);
  let t = 0;
  for (let i = 0; i < 512 && t <= Math.min(maxT, best); i++) {
    const top = level.heightAt(cx, cz);
    if (top > 0) {
      const min = [cx * CELL, 0, cz * CELL];
      const max = [(cx + 1) * CELL, top, (cz + 1) * CELL];
      const hit = rayAABB(o, d, min, max, maxT);
      if (hit < best) { best = hit; cell = [cx, cz]; }
      if (cx < -1 || cz < -1 || cx > level.w || cz > level.h) break;
    }
    if (tx < tz) { t = tx; tx += dx; cx += stepX; } else { t = tz; tz += dz; cz += stepZ; }
  }
  return { t: best < maxT ? best : Infinity, cell };
}

/** True when nothing solid lies between a and b. */
export function lineOfSight(level, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len < 1e-6) return true;
  const u = [d[0] / len, d[1] / len, d[2] / len];
  return raycastLevel(level, a, u, len).t >= len - 1e-3;
}

/** Solid boxes in the cells a body of radius r at `pos` can touch. */
function nearbySolids(level, pos, r) {
  const out = [];
  const x0 = Math.floor((pos[0] - r) / CELL) - 1, x1 = Math.floor((pos[0] + r) / CELL) + 1;
  const z0 = Math.floor((pos[2] - r) / CELL) - 1, z1 = Math.floor((pos[2] + r) / CELL) + 1;
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const s = level.solidAt(x, z);
      if (s) out.push(s);
    }
  }
  return out;
}

const overlaps = (pos, r, h, s) =>
  pos[0] + r > s.min[0] && pos[0] - r < s.max[0]
  && pos[2] + r > s.min[2] && pos[2] - r < s.max[2]
  && pos[1] + h > s.min[1] + EPS && pos[1] < s.max[1] - EPS;

/**
 * Move a body by its velocity for dt seconds with gravity. The body is a box of half-width
 * `radius` and `height` standing on `pos` (feet). Horizontal axes are resolved one at a time so
 * a body slides along walls; it steps up ledges up to `step` high. Mutates and returns body.
 * Sets body.onGround and body.hitWall (axes that were blocked).
 */
export function moveBody(level, body, dt, { gravity = GRAVITY, step = 0.3, bounce = 0 } = {}) {
  const r = body.radius, h = body.height;
  body.vel[1] -= gravity * dt;
  body.hitWall = [false, false, false];
  const solids = nearbySolids(level, body.pos, r + Math.hypot(body.vel[0], body.vel[2]) * dt);

  for (const axis of [0, 2]) {
    const move = body.vel[axis] * dt;
    if (move === 0) continue;
    body.pos[axis] += move;
    for (const s of solids) {
      if (!overlaps(body.pos, r, h, s)) continue;
      // Step up low ledges when on the ground.
      if (body.onGround && s.max[1] - body.pos[1] <= step) {
        const lifted = [body.pos[0], s.max[1] + EPS, body.pos[2]];
        if (!solids.some((o) => o !== s && overlaps(lifted, r, h, o))) {
          body.pos[1] = s.max[1] + EPS;
          continue;
        }
      }
      body.pos[axis] = move > 0 ? s.min[axis] - r - EPS : s.max[axis] + r + EPS;
      body.hitWall[axis] = true;
      body.vel[axis] = bounce ? -body.vel[axis] * bounce : 0;
    }
  }

  const fall = body.vel[1] * dt;
  body.pos[1] += fall;
  body.onGround = false;
  for (const s of solids) {
    if (!overlaps(body.pos, r, h, s)) continue;
    if (fall <= 0) {
      body.pos[1] = s.max[1];
      body.onGround = true;
    } else {
      body.pos[1] = s.min[1] - h - EPS;
    }
    body.hitWall[1] = true;
    body.vel[1] = bounce && Math.abs(body.vel[1]) > 1 ? -body.vel[1] * bounce : 0;
  }
  if (body.pos[1] <= 0) {
    body.pos[1] = 0;
    body.hitWall[1] = body.vel[1] < 0 || body.hitWall[1];
    body.vel[1] = bounce && body.vel[1] < -1 ? -body.vel[1] * bounce : 0;
    body.onGround = true;
  }
  // A body standing exactly on a crate top counts as grounded.
  if (!body.onGround) {
    const probe = [body.pos[0], body.pos[1] - 0.02, body.pos[2]];
    if (solids.some((s) => overlaps(probe, r, h, s))) body.onGround = body.vel[1] <= 0;
  }
  return body;
}

/** True if a body of radius r and height h at pos would overlap any solid. */
export function blocked(level, pos, r, h) {
  return nearbySolids(level, pos, r).some((s) => overlaps(pos, r, h, s));
}
