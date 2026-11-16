import test from "node:test";
import assert from "node:assert/strict";
import {
  CAPTURE, createPoint, skirmishWinner, starsFor, ticketsFor, updatePoint, waveBonus, waveSpec,
} from "../src/core/modes.js";

test("waves grow every round and stay winnable in size", () => {
  let prev = 0;
  for (let n = 1; n <= 15; n++) {
    const s = waveSpec(n);
    assert.equal(s.total, s.grunt + s.scout + s.brute);
    assert.ok(s.total > prev, `wave ${n} bigger than ${n - 1}`);
    assert.ok(s.grunt >= 1);
    prev = s.total;
  }
  assert.equal(waveSpec(1).scout, 0);
  assert.equal(waveSpec(1).brute, 0);
  assert.ok(waveSpec(2).scout > 0, "scouts join from wave 2");
  assert.equal(waveSpec(2).brute, 0);
  assert.ok(waveSpec(3).brute > 0, "brutes join from wave 3");
  assert.ok(waveSpec(5).hpScale > waveSpec(1).hpScale);
  assert.ok(waveSpec(5).damageScale > waveSpec(1).damageScale);
  assert.ok(waveSpec(3, "hard").total > waveSpec(3, "normal").total);
  assert.ok(waveSpec(3, "easy").total < waveSpec(3, "normal").total);
  assert.ok(waveBonus(4) > waveBonus(1));
});

test("a point fills toward the team that outnumbers, and is owned at full", () => {
  const p = createPoint({ id: 1, pos: [0, 0, 0] });
  let took = null;
  for (let i = 0; i < 600 && !took; i++) took = updatePoint(p, 1, 0, 1 / 60);
  assert.equal(took, "A");
  assert.equal(p.owner, "A");
  assert.equal(p.progress, 1);
  const time = 1 / CAPTURE.rate;
  // Two people capture twice as fast.
  const q = createPoint({ id: 2, pos: [0, 0, 0] });
  let steps = 0;
  while (!updatePoint(q, 0, 2, 1 / 60)) steps++;
  assert.ok(Math.abs(steps / 60 - time / 2) < 0.05);
});

test("equal numbers stall a point; the other side must drain it to neutral before taking it", () => {
  const p = createPoint({ id: 1, pos: [0, 0, 0] });
  p.owner = "A"; p.progress = 1;
  for (let i = 0; i < 300; i++) assert.equal(updatePoint(p, 2, 2, 1 / 60), null);
  assert.equal(p.progress, 1);
  let neutral = false;
  for (let i = 0; i < 1200; i++) {
    const took = updatePoint(p, 0, 1, 1 / 60);
    if (p.owner === null) neutral = true;
    if (took) { assert.equal(took, "B"); break; }
  }
  assert.ok(neutral, "passed through neutral");
  assert.equal(p.owner, "B");
});

test("tickets, the 100-point win and the time limit", () => {
  const pts = [{ owner: "A" }, { owner: "A" }, { owner: "B" }];
  assert.deepEqual(ticketsFor(pts), { A: 2, B: 1 });
  assert.equal(skirmishWinner({ A: 50, B: 60 }, 10), null);
  assert.equal(skirmishWinner({ A: 100, B: 60 }, 10), "A");
  assert.equal(skirmishWinner({ A: 20, B: 100 }, 10), "B");
  assert.equal(skirmishWinner({ A: 30, B: 20 }, CAPTURE.timeLimit), "A");
  assert.equal(skirmishWinner({ A: 30, B: 30 }, CAPTURE.timeLimit), "draw");
});

test("stars reward surviving longer and winning by more", () => {
  assert.equal(starsFor({ mode: "waves", wave: 1 }), 0);
  assert.equal(starsFor({ mode: "waves", wave: 3 }), 1);
  assert.equal(starsFor({ mode: "waves", wave: 5 }), 2);
  assert.equal(starsFor({ mode: "waves", wave: 9 }), 3);
  assert.equal(starsFor({ mode: "skirmish", winner: "B", tickets: { A: 90, B: 100 } }), 0);
  assert.equal(starsFor({ mode: "skirmish", winner: "A", tickets: { A: 100, B: 95 } }), 1);
  assert.equal(starsFor({ mode: "skirmish", winner: "A", tickets: { A: 100, B: 70 } }), 2);
  assert.equal(starsFor({ mode: "skirmish", winner: "A", tickets: { A: 100, B: 20 } }), 3);
});
