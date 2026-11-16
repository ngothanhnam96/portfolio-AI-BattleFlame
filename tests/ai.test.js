import test from "node:test";
import assert from "node:assert/strict";
import { BOT_TYPES, DIFFICULTY, createBrain, decide, kill, onDamaged } from "../src/core/ai.js";
import { createRng } from "../src/core/rng.js";

const diff = DIFFICULTY.normal;
const target = { pos: [10, 0, 0], eye: [10, 1.1, 0] };
const sense = (over = {}) => ({ target: null, heard: null, hpFrac: 1, objective: [5, 0, 5], atGoal: false, dist: 10, coverSpot: null, ...over });
/** An rng that always returns the same number. */
const fixed = (v) => ({ ...createRng(1), next: () => v, chance: (p) => v < p });

test("patrol walks to its objective until it sees someone", () => {
  const b = createBrain();
  const i = decide(b, sense(), 0, createRng(1), diff);
  assert.equal(b.state, "patrol");
  assert.deepEqual(i.goal, [5, 0, 5]);
  assert.equal(i.fire, false);
});

test("seeing an enemy → alert, then shoot after the reaction time (not before)", () => {
  const b = createBrain();
  decide(b, sense({ target }), 0, fixed(0.5), diff);
  assert.equal(b.state, "alert");
  const i = decide(b, sense({ target }), diff.reaction * 0.5, fixed(0.5), diff);
  assert.equal(b.state, "alert");
  assert.equal(i.fire, false, "no shooting during the reaction delay");
  assert.deepEqual(i.face, target.eye);
  decide(b, sense({ target }), diff.reaction * 1.4, fixed(0.5), diff);
  assert.equal(b.state, "shoot");
  const s = decide(b, sense({ target }), diff.reaction * 1.5, fixed(0.5), diff);
  assert.equal(s.fire, true);
});

test("a noise makes a patrolling bot alert; if nothing is seen it chases the noise", () => {
  const b = createBrain();
  decide(b, sense({ heard: [20, 0, 4] }), 0, fixed(0.5), diff);
  assert.equal(b.state, "alert");
  decide(b, sense(), diff.reaction + 0.01, fixed(0.5), diff);
  assert.equal(b.state, "chase");
  const i = decide(b, sense(), diff.reaction + 0.1, fixed(0.5), diff);
  assert.deepEqual(i.goal, [20, 0, 4]);
});

test("shoot → chase after losing sight; chase → shoot on sight; chase → patrol at the spot", () => {
  const b = createBrain();
  b.state = "shoot";
  decide(b, sense({ target }), 1, fixed(0.5), diff);
  decide(b, sense(), 1.5, fixed(0.5), diff);
  assert.equal(b.state, "shoot", "a short loss of sight is tolerated");
  decide(b, sense(), 1.9, fixed(0.5), diff);
  assert.equal(b.state, "chase");
  const i = decide(b, sense(), 2, fixed(0.5), diff);
  assert.deepEqual(i.goal, target.pos);
  decide(b, sense({ target }), 2.1, fixed(0.5), diff);
  assert.equal(b.state, "shoot");
  b.state = "chase";
  decide(b, sense({ atGoal: true }), 9, fixed(0.5), diff);
  assert.equal(b.state, "patrol");
});

test("a hurt bot takes cover (when the dice say so), crouches there, then peeks out", () => {
  const b = createBrain();
  b.state = "shoot";
  decide(b, sense({ target, hpFrac: 0.3 }), 5, fixed(0.1), diff);
  assert.equal(b.state, "cover");
  const moving = decide(b, sense({ hpFrac: 0.3, coverSpot: [3, 0, 3] }), 5.5, fixed(0.1), diff);
  assert.equal(moving.wantCover, true);
  assert.deepEqual(moving.goal, [3, 0, 3]);
  assert.equal(moving.crouch, false);
  const hidden = decide(b, sense({ hpFrac: 0.3, coverSpot: [3, 0, 3], atGoal: true }), 6, fixed(0.1), diff);
  assert.equal(hidden.crouch, true);
  decide(b, sense({ target, hpFrac: 0.3, coverSpot: [3, 0, 3] }), 20, fixed(0.1), diff);
  assert.equal(b.state, "shoot");
  // The cover roll has a cooldown: hurt again right away, it keeps shooting.
  decide(b, sense({ target, hpFrac: 0.2 }), 20.1, fixed(0.1), diff);
  assert.equal(b.state, "shoot");
});

test("unlucky dice: a hurt bot keeps fighting instead of hiding", () => {
  const b = createBrain();
  b.state = "shoot";
  decide(b, sense({ target, hpFrac: 0.3 }), 5, fixed(0.99), diff);
  assert.equal(b.state, "shoot");
});

test("taking damage alerts a patrolling bot toward the shooter; dead bots do nothing", () => {
  const b = createBrain();
  onDamaged(b, [1, 2, 3], 0, diff);
  assert.equal(b.state, "alert");
  assert.deepEqual(b.lastKnown, [1, 2, 3]);
  kill(b, 1);
  const i = decide(b, sense({ target }), 2, createRng(1), diff);
  assert.equal(b.state, "dead");
  assert.equal(i.fire, false);
  assert.equal(i.goal, null);
});

test("brutes push in to close range; out-of-range targets are approached, not shot", () => {
  const b = createBrain();
  b.state = "shoot";
  const i = decide(b, sense({ target, dist: 15 }), 1, fixed(0.5), diff, BOT_TYPES.brute);
  assert.deepEqual(i.goal, target.pos);
  assert.equal(i.strafe, 0);
  const far = decide(b, sense({ target, dist: 60 }), 1.1, fixed(0.5), diff, BOT_TYPES.grunt);
  assert.equal(far.fire, false);
  assert.deepEqual(far.goal, target.pos);
});

test("difficulty levels get harder in every way", () => {
  const [e, n, h] = [DIFFICULTY.easy, DIFFICULTY.normal, DIFFICULTY.hard];
  for (const [a, b] of [[e, n], [n, h]]) {
    assert.ok(a.reaction > b.reaction);
    assert.ok(a.aimError > b.aimError);
    assert.ok(a.damageMul < b.damageMul);
    assert.ok(a.hpMul < b.hpMul);
    assert.ok(a.coverChance < b.coverChance);
    assert.ok(a.sight < b.sight);
  }
});
