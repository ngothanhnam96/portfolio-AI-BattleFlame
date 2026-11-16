import test from "node:test";
import assert from "node:assert/strict";
import { ARENAS, WALKABLE, parseArena, worldToCell } from "../src/core/levels.js";
import { findPath, nearestWalkable, pathLength, reachable } from "../src/core/path.js";

const grid = (map) => parseArena({ id: "t", palette: {}, fog: [1, 2], map });

/** Plain BFS-with-weights (Dijkstra) for comparing path costs. */
function dijkstra(L, s, g) {
  const dist = new Map([[`${s}`, 0]]);
  const open = [[0, s]];
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, [x, z]] = open.shift();
    if (x === g[0] && z === g[1]) return d;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (!L.walkable(nx, nz)) continue;
      if (dx && dz && (!L.walkable(x + dx, z) || !L.walkable(x, z + dz))) continue;
      const nd = d + (dx && dz ? Math.SQRT2 : 1);
      const k = `${[nx, nz]}`;
      if (nd < (dist.get(k) ?? Infinity)) { dist.set(k, nd); open.push([nd, [nx, nz]]); }
    }
  }
  return Infinity;
}

test("A* walks straight across open floor", () => {
  const L = grid(["#######", "#.....#", "#.....#", "#######"]);
  const p = findPath(L, [1, 1], [5, 1]);
  assert.deepEqual(p, [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]);
  assert.equal(pathLength(p), 4);
});

test("A* goes around walls and never cuts a corner", () => {
  const L = grid([
    "#########",
    "#.......#",
    "#.#####.#",
    "#.#...#.#",
    "#.#.#.#.#",
    "#...#...#",
    "#########",
  ]);
  const p = findPath(L, [3, 3], [5, 3]);
  assert.ok(p, "a path exists");
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i];
    assert.ok(Math.max(Math.abs(ax - bx), Math.abs(az - bz)) === 1, "adjacent steps");
    if (ax !== bx && az !== bz) {
      assert.ok(L.walkable(bx, az) && L.walkable(ax, bz), `corner cut at ${p[i - 1]} → ${p[i]}`);
    }
    assert.ok(L.walkable(bx, bz));
  }
  assert.ok(Math.abs(pathLength(p) - dijkstra(L, [3, 3], [5, 3])) < 1e-9, "and it is the shortest");
});

test("A* matches Dijkstra on every arena between spawns and objectives", () => {
  for (const def of ARENAS) {
    const L = parseArena(def);
    const from = worldToCell(L.spawns.A[0]);
    for (const pt of L.points) {
      const p = findPath(L, from, pt.cell);
      assert.ok(p, `${def.id}: path to point ${pt.id}`);
      assert.ok(Math.abs(pathLength(p) - dijkstra(L, from, pt.cell)) < 1e-9, `${def.id}: optimal to ${pt.id}`);
    }
  }
});

test("an unreachable goal gives null; a wall goal snaps to the nearest floor", () => {
  const L = grid(["#######", "#..#..#", "#..#..#", "#######"]);
  assert.equal(findPath(L, [1, 1], [5, 1]), null);
  const p = findPath(L, [1, 1], [3, 1]);
  assert.ok(p && L.walkable(...p[p.length - 1]));
  assert.deepEqual(nearestWalkable(L, 3, 2), [2, 2]);
});

test("every arena is a closed rectangle with three points, both spawns and pickups", () => {
  for (const def of ARENAS) {
    const widths = new Set(def.map.map((r) => r.length));
    assert.equal(widths.size, 1, `${def.id}: rows have equal width`);
    const L = parseArena(def);
    for (let x = 0; x < L.w; x++) { assert.equal(L.grid[0][x], "#"); assert.equal(L.grid[L.h - 1][x], "#"); }
    for (let z = 0; z < L.h; z++) { assert.equal(L.grid[z][0], "#"); assert.equal(L.grid[z][L.w - 1], "#"); }
    for (const row of def.map) for (const ch of row) assert.ok(WALKABLE.has(ch) || "#Cc".includes(ch), `${def.id}: unknown cell '${ch}'`);
    assert.deepEqual(L.points.map((p) => p.id), [1, 2, 3], `${def.id}: points 1, 2, 3`);
    assert.ok(L.spawns.A.length >= 4 && L.spawns.B.length >= 4, `${def.id}: spawns`);
    assert.ok(L.pickups.some((p) => p.kind === "health") && L.pickups.some((p) => p.kind === "ammo"), `${def.id}: pickups`);
  }
});

test("level connectivity: every spawn reaches every objective, pickup and floor cell", () => {
  for (const def of ARENAS) {
    const L = parseArena(def);
    const all = reachable(L, worldToCell(L.spawns.A[0]));
    let floor = 0;
    for (let z = 0; z < L.h; z++) for (let x = 0; x < L.w; x++) if (L.walkable(x, z)) { floor++; assert.ok(all.has(z * L.w + x), `${def.id}: island at ${x},${z}`); }
    assert.equal(all.size, floor);
    for (const s of [...L.spawns.A, ...L.spawns.B]) {
      const from = worldToCell(s);
      for (const target of [...L.points.map((p) => p.cell), ...L.pickups.map((p) => p.cell)]) {
        assert.ok(findPath(L, from, target), `${def.id}: ${from} → ${target}`);
      }
    }
  }
});

test("the two teams start far apart, and each point is reachable in fair distance", () => {
  for (const def of ARENAS) {
    const L = parseArena(def);
    const a = worldToCell(L.spawns.A[0]), b = worldToCell(L.spawns.B[0]);
    assert.ok(pathLength(findPath(L, a, b)) >= 18, `${def.id}: spawns are far apart`);
    // The middle point is roughly equally far from both sides (within 35%).
    const mid = L.points.find((p) => p.id === 2).cell;
    const da = pathLength(findPath(L, a, mid)), db = pathLength(findPath(L, b, mid));
    assert.ok(Math.abs(da - db) / Math.max(da, db) < 0.35, `${def.id}: mid point fair (${da.toFixed(1)} vs ${db.toFixed(1)})`);
  }
});
