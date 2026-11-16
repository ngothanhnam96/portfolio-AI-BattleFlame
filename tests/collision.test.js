import test from "node:test";
import assert from "node:assert/strict";
import { blocked, lineOfSight, moveBody, rayAABB, rayCapsule, raySphere, raycastLevel } from "../src/core/collision.js";
import { arenaById, parseArena } from "../src/core/levels.js";
import { normalize } from "../src/core/math.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

/** A tiny arena: a wall column, a crate and a stack, for precise checks. */
function tiny() {
  return parseArena({
    id: "tiny", palette: {}, fog: [1, 2],
    map: [
      "#######",
      "#.....#",
      "#..#..#",
      "#..c..#",
      "#..C..#",
      "#.....#",
      "#######",
    ],
  });
}

test("ray vs box: entry distance, miss, starting inside, and parallel rays", () => {
  const min = [0, 0, 0], max = [2, 2, 2];
  near(rayAABB([-3, 1, 1], [1, 0, 0], min, max), 3);
  assert.equal(rayAABB([-3, 3, 1], [1, 0, 0], min, max), Infinity);
  assert.equal(rayAABB([1, 1, 1], [0, 0, 1], min, max), 0);
  assert.equal(rayAABB([-3, 1, 1], [-1, 0, 0], min, max), Infinity, "box behind the ray");
  assert.equal(rayAABB([-3, 1, 1], [1, 0, 0], min, max, 2), Infinity, "beyond maxT");
  near(rayAABB([1, 5, 1], [0, -1, 0], min, max), 3);
});

test("ray vs sphere", () => {
  near(raySphere([0, 0, -5], [0, 0, 1], [0, 0, 0], 1), 4);
  assert.equal(raySphere([0, 2, -5], [0, 0, 1], [0, 0, 0], 1), Infinity);
  assert.equal(raySphere([0, 0, 0], [0, 0, 1], [0, 0, 0], 1), 0);
});

test("ray vs capsule: side, cap, miss, and a ray straight down its axis", () => {
  const a = [0, 0.4, 0], b = [0, 1.4, 0], r = 0.4;
  near(rayCapsule([-5, 1, 0], [1, 0, 0], a, b, r), 4.6);
  // Above the segment: hits the top sphere.
  near(rayCapsule([-5, 1.6, 0], [1, 0, 0], a, b, r), 5 - Math.sqrt(r * r - 0.2 * 0.2));
  assert.equal(rayCapsule([-5, 1, 0.5], [1, 0, 0], a, b, r), Infinity);
  near(rayCapsule([0, 5, 0], [0, -1, 0], a, b, r), 5 - 1.8);
  // A diagonal ray that grazes the cylinder.
  const d = normalize([1, 0, 0.05]);
  assert.ok(Number.isFinite(rayCapsule([-5, 1, 0], d, a, b, r)));
});

test("level ray march stops at the first wall, crate or floor", () => {
  const L = tiny();
  // From cell (1,2) east toward the wall column at x = 3 (world x 6..8).
  near(raycastLevel(L, [3, 1, 5], [1, 0, 0]).t, 3);
  // Over the crate (0.9 m high) but not over the 2.4 m stack.
  assert.equal(raycastLevel(L, [3, 1.5, 7], [1, 0, 0], 6).t, Infinity);
  near(raycastLevel(L, [3, 0.5, 7], [1, 0, 0]).t, 3);
  near(raycastLevel(L, [3, 1.5, 9], [1, 0, 0]).t, 3);
  // Straight down onto the floor.
  near(raycastLevel(L, [3, 2, 3], [0, -1, 0]).t, 2);
  // The outer wall always stops a ray.
  assert.ok(raycastLevel(L, [3, 1, 3], [-1, 0, 0]).t <= 1.0001);
});

test("line of sight is blocked by walls, and crates only block low lines", () => {
  const L = tiny();
  assert.equal(lineOfSight(L, [3, 1.6, 5], [11, 1.6, 5]), false);
  assert.equal(lineOfSight(L, [3, 1.6, 3], [11, 1.6, 3]), true);
  assert.equal(lineOfSight(L, [3, 1.6, 7], [11, 1.6, 7]), true, "eye height clears a crate");
  assert.equal(lineOfSight(L, [3, 0.5, 7], [11, 0.5, 7]), false, "crouched behind a crate");
});

test("a body walking diagonally into a wall slides along it", () => {
  const L = tiny();
  const body = { pos: [5, 0, 3], vel: [4, 0, 4], radius: 0.35, height: 1.8, onGround: true };
  // Wall column occupies x 6..8, z 4..6. Walk +x +z for a while.
  for (let i = 0; i < 30; i++) { body.vel[0] = 4; body.vel[2] = 0; moveBody(L, body, 1 / 60); }
  assert.ok(body.pos[0] <= 6 - 0.35 + 1e-3 || body.pos[2] < 4 - 0.35, "never inside the wall");
  const body2 = { pos: [5.5, 0, 4.5], vel: [0, 0, 0], radius: 0.35, height: 1.8, onGround: true };
  for (let i = 0; i < 60; i++) { body2.vel[0] = 3; body2.vel[2] = 3; moveBody(L, body2, 1 / 60); }
  assert.ok(body2.pos[0] <= 6 - 0.35 + 1e-3, "x is stopped by the wall");
  assert.ok(body2.pos[2] > 4.5 + 1.5, "but z keeps moving: it slides");
  assert.equal(blocked(L, body2.pos, 0.35, 1.8), false);
});

test("gravity lands a body on the floor, a jump reaches the crate top, not the stack", () => {
  const L = tiny();
  const b = { pos: [3, 3, 3], vel: [0, 0, 0], radius: 0.35, height: 1.8, onGround: false };
  for (let i = 0; i < 120; i++) moveBody(L, b, 1 / 60);
  assert.equal(b.pos[1], 0);
  assert.equal(b.onGround, true);

  // Stand west of the crate (cell 3,3 → x 6..8, z 6..8), jump and walk east.
  const j = { pos: [5, 0, 7], vel: [0, 5.4, 0], radius: 0.35, height: 1.8, onGround: false };
  for (let i = 0; i < 42; i++) { j.vel[0] = 4; moveBody(L, j, 1 / 60); }
  near(j.pos[1], 0.9, 1e-3);
  assert.ok(j.pos[0] > 6.4, "standing on the crate");

  const s = { pos: [5, 0, 9], vel: [0, 5.4, 0], radius: 0.35, height: 1.8, onGround: false };
  for (let i = 0; i < 90; i++) { s.vel[0] = 4; moveBody(L, s, 1 / 60); }
  assert.equal(s.pos[1], 0);
  assert.ok(s.pos[0] <= 6 - 0.35 + 1e-3, "the 2.4 m stack cannot be jumped");
});

test("bodies never end up inside the real arenas' walls", () => {
  const L = parseArena(arenaById("harbour"));
  const b = { pos: [...L.spawns.A[0]], vel: [0, 0, 0], radius: 0.4, height: 1.8, onGround: true };
  let a = 0;
  for (let i = 0; i < 3000; i++) {
    a += 0.013;
    b.vel[0] = Math.cos(a * 1.7) * 6;
    b.vel[2] = Math.sin(a) * 6;
    moveBody(L, b, 1 / 60);
    assert.equal(blocked(L, b.pos, b.radius, b.height), false, `stuck at step ${i}: ${b.pos}`);
  }
});
