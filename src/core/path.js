// Grid path finding for the bots: A* over walkable cells with 8-way moves that never cut a
// corner, plus a flood fill used to prove every spawn can reach every objective.

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

function neighbours(level, x, z, out) {
  out.length = 0;
  for (const [dx, dz, cost] of DIRS) {
    const nx = x + dx, nz = z + dz;
    if (!level.walkable(nx, nz)) continue;
    if (dx && dz && (!level.walkable(x + dx, z) || !level.walkable(x, z + dz))) continue;
    out.push(nx, nz, cost);
  }
  return out;
}

const octile = (ax, az, bx, bz) => {
  const dx = Math.abs(ax - bx), dz = Math.abs(az - bz);
  return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
};

/** Binary heap keyed by f. */
class Heap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(node) {
    const a = this.items;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Shortest path between two cells as a list of [x, z] cells (start and goal included), or null.
 * If the goal is not walkable the nearest walkable neighbour is used.
 */
export function findPath(level, start, goal, maxNodes = 4000) {
  const [sx, sz] = start;
  let [gx, gz] = goal;
  if (!level.walkable(sx, sz)) return null;
  if (!level.walkable(gx, gz)) {
    const near = nearestWalkable(level, gx, gz);
    if (!near) return null;
    [gx, gz] = near;
  }
  const w = level.w;
  const key = (x, z) => z * w + x;
  const g = new Map([[key(sx, sz), 0]]);
  const from = new Map();
  const closed = new Set();
  const open = new Heap();
  open.push({ x: sx, z: sz, f: octile(sx, sz, gx, gz) });
  const nb = [];
  let expanded = 0;
  while (open.size && expanded < maxNodes) {
    const cur = open.pop();
    const ck = key(cur.x, cur.z);
    if (closed.has(ck)) continue;
    closed.add(ck);
    expanded++;
    if (cur.x === gx && cur.z === gz) {
      const path = [[gx, gz]];
      let k = ck;
      while (from.has(k)) {
        k = from.get(k);
        path.push([k % w, Math.floor(k / w)]);
      }
      return path.reverse();
    }
    neighbours(level, cur.x, cur.z, nb);
    for (let i = 0; i < nb.length; i += 3) {
      const nx = nb[i], nz = nb[i + 1];
      const nk = key(nx, nz);
      if (closed.has(nk)) continue;
      const cost = g.get(ck) + nb[i + 2];
      if (cost < (g.get(nk) ?? Infinity)) {
        g.set(nk, cost);
        from.set(nk, ck);
        open.push({ x: nx, z: nz, f: cost + octile(nx, nz, gx, gz) });
      }
    }
  }
  return null;
}

/** Length of a cell path in cells (diagonals count √2). */
export function pathLength(path) {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i][0] - path[i - 1][0]), dz = Math.abs(path[i][1] - path[i - 1][1]);
    len += dx && dz ? Math.SQRT2 : dx + dz;
  }
  return len;
}

/** Nearest walkable cell to (x, z) by ring search. */
export function nearestWalkable(level, x, z, maxR = 6) {
  if (level.walkable(x, z)) return [x, z];
  for (let r = 1; r <= maxR; r++) {
    let best = null, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (!level.walkable(x + dx, z + dz)) continue;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = [x + dx, z + dz]; }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Set of cell keys (z * w + x) reachable from a cell. */
export function reachable(level, start) {
  const seen = new Set();
  if (!level.walkable(start[0], start[1])) return seen;
  const stack = [start];
  const nb = [];
  seen.add(start[1] * level.w + start[0]);
  while (stack.length) {
    const [x, z] = stack.pop();
    neighbours(level, x, z, nb);
    for (let i = 0; i < nb.length; i += 3) {
      const k = nb[i + 1] * level.w + nb[i];
      if (seen.has(k)) continue;
      seen.add(k);
      stack.push([nb[i], nb[i + 1]]);
    }
  }
  return seen;
}
