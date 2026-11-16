import test from "node:test";
import assert from "node:assert/strict";
import {
  addBot, applyDamage, chestOf, createGame, drainEvents, eyeOf, headOf, step, traceShot,
} from "../src/core/game.js";
import { blocked } from "../src/core/collision.js";
import { cellCenter } from "../src/core/levels.js";
import { normalize, yawTo } from "../src/core/math.js";
import { WAVE_BREAK, waveBonus } from "../src/core/modes.js";
import { WEAPONS } from "../src/core/weapons.js";

const DT = 1 / 60;

/** A waves game on the Ridge with the waves held back, so a test can stage its own fight. */
function stage(seed = 1) {
  const g = createGame({ arena: "ridge", mode: "waves", seed });
  g.wave.breakUntil = 1e9;
  g.player.pos = cellCenter(5, 1);
  return g;
}

function aim(g, point) {
  const e = eyeOf(g.player);
  g.player.yaw = yawTo(e, point);
  g.player.pitch = Math.atan2(point[1] - e[1], Math.hypot(point[0] - e[0], point[2] - e[2]));
}

const run = (g, secs, input = {}) => {
  const events = [];
  for (let i = 0; i < Math.round(secs / DT); i++) { step(g, input, DT); events.push(...drainEvents(g)); }
  return events;
};

test("both modes start with the player on a Hộ Lửa spawn and a full rifle", () => {
  const w = createGame({ mode: "waves" });
  assert.equal(w.player.team, "A");
  assert.equal(w.player.current, "rifle");
  assert.equal(w.player.arsenal.rifle.mag, WEAPONS.rifle.mag);
  assert.equal(w.bots.length, 0, "waves begin after a short break");
  const s = createGame({ mode: "skirmish" });
  assert.equal(s.bots.filter((b) => b.team === "A").length, 3, "three allies");
  assert.equal(s.bots.filter((b) => b.team === "B").length, 5, "five Quân Tro");
  assert.equal(s.points.length, 3);
});

test("holding the trigger on a bot kills it and scores", () => {
  const g = stage();
  const bot = addBot(g, "B", "grunt", "Bia", cellCenter(9, 1));
  const events = [];
  for (let i = 0; i < 180 && bot.alive; i++) {
    aim(g, chestOf(bot));
    step(g, { fire: true }, DT);
    events.push(...drainEvents(g));
  }
  assert.equal(bot.alive, false);
  assert.equal(g.stats.kills, 1);
  assert.ok(g.stats.score >= 100);
  assert.ok(events.some((e) => e.type === "hitmarker" && e.kill));
  assert.ok(events.some((e) => e.type === "kill" && e.victim === "Bia"));
  assert.ok(g.stats.hits > 0 && g.stats.shots >= g.stats.hits);
});

test("a headshot deals the weapon's headshot multiplier", () => {
  const g = stage();
  const bot = addBot(g, "B", "grunt", "Bia", cellCenter(9, 1));
  aim(g, headOf(bot));
  step(g, { fire: true, firePressed: true }, DT);
  const ev = drainEvents(g).find((e) => e.type === "hitmarker");
  assert.ok(ev && ev.head, "registered as a headshot");
  assert.ok(Math.abs(bot.maxHp - bot.hp - WEAPONS.rifle.damage * WEAPONS.rifle.headshot) < 1e-6);
  assert.equal(g.stats.headshots, 1);
});

test("bullets pass teammates (no friendly fire) and stop at walls", () => {
  const g = createGame({ arena: "ridge", mode: "skirmish", seed: 2 });
  g.bots.length = 0;
  const p = g.player;
  p.pos = cellCenter(5, 1);
  const ally = addBot(g, "A", "grunt", "Khoa", cellCenter(7, 1));
  const foe = addBot(g, "B", "grunt", "Tro", cellCenter(10, 1));
  const eye = eyeOf(p);
  const d = normalize([chestOf(foe)[0] - eye[0], chestOf(foe)[1] - eye[1], chestOf(foe)[2] - eye[2]]);
  const hit = traceShot(g, p, eye, d, 100);
  assert.equal(hit.actor, foe);
  assert.notEqual(hit.actor, ally);
  // Behind the pillar at cell (4,3), seen from (4,1): the wall wins.
  const hidden = addBot(g, "B", "grunt", "Núp", cellCenter(4, 5));
  const from = eyeOf({ ...p, pos: cellCenter(4, 1) });
  const dd = normalize([chestOf(hidden)[0] - from[0], chestOf(hidden)[1] - from[1], chestOf(hidden)[2] - from[2]]);
  assert.equal(traceShot(g, p, from, dd, 100).actor, null);
});

test("armour absorbs 60% of damage until it runs out", () => {
  const g = stage();
  const p = g.player;
  assert.equal(p.armor, 50);
  applyDamage(g, p, 50, null);
  assert.equal(p.armor, 20);
  assert.equal(p.hp, 80);
  applyDamage(g, p, 50, null);
  assert.equal(p.armor, 0);
  assert.equal(p.hp, 50);
});

test("a grenade hurts what is in its radius, but not through a wall", () => {
  const g = stage();
  const near = addBot(g, "B", "grunt", "Gần", cellCenter(5, 4));
  const behind = addBot(g, "B", "grunt", "Sau tường", cellCenter(4, 2));
  const far = addBot(g, "B", "grunt", "Xa", cellCenter(12, 4));
  const at = cellCenter(4, 4);
  g.grenades.push({ id: 999, owner: g.player.id, team: "A", pos: [at[0], 0, at[2]], vel: [0, 0, 0], radius: 0.12, height: 0.24, onGround: true, hitWall: [false, false, false], explodeAt: g.time });
  step(g, {}, DT);
  const ev = drainEvents(g);
  assert.ok(ev.some((e) => e.type === "explosion"));
  assert.ok(near.hp < near.maxHp, "the bot 2 m away is hurt");
  assert.equal(behind.hp, behind.maxHp, "the wall shields the other one");
  assert.equal(far.hp, far.maxHp, "out of radius");
});

test("the flamer sets targets alight and they keep burning", () => {
  const g = stage();
  const bot = addBot(g, "B", "brute", "Khổng", cellCenter(7, 1));
  g.player.current = "flamer";
  for (let i = 0; i < 20; i++) { aim(g, chestOf(bot)); step(g, { fire: true }, DT); }
  drainEvents(g);
  assert.ok(bot.burn.until > g.time, "burning");
  const hpAfterFlame = bot.hp;
  run(g, 1);
  assert.ok(bot.hp < hpAfterFlame, "burn damage over time");
  assert.ok(g.player.arsenal.flamer.mag < WEAPONS.flamer.mag, "fuel used");
});

test("med kits heal and then respawn; ammo crates refill", () => {
  const g = stage();
  const kit = g.pickups.find((k) => k.kind === "health");
  g.player.pos = [...kit.pos];
  g.player.hp = 50;
  const ev = run(g, DT);
  assert.ok(ev.some((e) => e.type === "pickup" && e.kind === "health"));
  assert.equal(g.player.hp, 90);
  g.player.hp = 50;
  run(g, 1);
  assert.equal(g.player.hp, 50, "used up until it respawns");
  run(g, 20);
  assert.equal(g.player.hp, 90);

  const box = g.pickups.find((k) => k.kind === "ammo");
  g.player.pos = [...box.pos];
  g.player.arsenal.rifle.reserve = 3;
  run(g, DT * 2);
  assert.equal(g.player.arsenal.rifle.reserve, WEAPONS.rifle.reserve);
});

test("waves: clearing a wave pays the bonus and the next, bigger wave follows", () => {
  const g = createGame({ arena: "refinery", mode: "waves", seed: 4 });
  let events = run(g, 3.2);
  assert.ok(events.some((e) => e.type === "waveStart" && e.n === 1));
  let cleared = null;
  for (let i = 0; i < 60 * 20 && !cleared; i++) {
    for (const b of g.bots) if (b.alive) applyDamage(g, b, 1e4, g.player);
    step(g, {}, DT);
    cleared = drainEvents(g).find((e) => e.type === "waveClear");
  }
  assert.ok(cleared, "wave 1 cleared");
  assert.equal(cleared.bonus, waveBonus(1));
  assert.ok(g.stats.kills >= 5);
  events = run(g, WAVE_BREAK + 0.2);
  const next = events.find((e) => e.type === "waveStart");
  assert.equal(next.n, 2);
  assert.ok(next.total > 5);
});

test("waves end when the player falls, with a result", () => {
  const g = stage();
  const bot = addBot(g, "B", "grunt", "Tro", cellCenter(9, 1));
  applyDamage(g, g.player, 1e4, bot);
  assert.equal(g.over, true);
  assert.equal(g.result.mode, "waves");
  assert.equal(g.result.deaths, 1);
  const t = g.time;
  step(g, {}, DT);
  assert.equal(g.time, t, "a finished match does not advance");
});

test("skirmish: holding all three points wins the match for Hộ Lửa", () => {
  const g = createGame({ arena: "harbour", mode: "skirmish", seed: 5 });
  for (const b of g.bots) if (b.team === "B") { b.alive = false; b.respawnAt = 1e9; }
  for (const pt of g.points) { pt.owner = "A"; pt.progress = 1; }
  run(g, 90);
  assert.equal(g.over, true);
  assert.equal(g.result.winner, "A");
  assert.ok(g.tickets.A >= 100);
});

test("skirmish: the player respawns after falling", () => {
  const g = createGame({ arena: "refinery", mode: "skirmish", seed: 6 });
  applyDamage(g, g.player, 1e4, g.bots.find((b) => b.team === "B"));
  assert.equal(g.player.alive, false);
  assert.equal(g.over, false);
  const ev = run(g, 4.2);
  assert.equal(g.player.alive, true);
  assert.ok(ev.some((e) => e.type === "respawn"));
  assert.equal(g.player.hp, 100);
});

/** Compact fingerprint of a match. */
function fingerprint(g) {
  const r = (v) => Math.round(v * 1000) / 1000;
  return JSON.stringify({
    t: r(g.time), p: g.player.pos.map(r), hp: r(g.player.hp), stats: g.stats, tickets: g.tickets,
    bots: g.bots.map((b) => [b.type, b.alive, r(b.hp), ...b.pos.map(r), b.brain.state]),
    points: g.points.map((p) => [p.owner, r(p.progress)]),
  });
}

function scripted(seed, mode = "skirmish") {
  const g = createGame({ arena: "refinery", mode, seed });
  for (let i = 0; i < 60 * 25; i++) {
    const t = i / 60;
    step(g, {
      forward: Math.sin(t) > 0 ? 1 : 0, strafe: Math.cos(t * 0.7), look: [0.01 * Math.sin(t * 2), 0],
      fire: i % 90 < 30, firePressed: i % 90 === 0, jump: i % 200 === 0, quickThrow: i === 600,
      switchTo: i === 900 ? "shotgun" : i === 1200 ? "flamer" : null,
    }, DT);
    drainEvents(g);
  }
  return g;
}

test("the same seed and inputs replay the exact same match", () => {
  const a = fingerprint(scripted(42));
  const b = fingerprint(scripted(42));
  assert.equal(a, b);
  assert.notEqual(fingerprint(scripted(43)), a, "a different seed plays differently");
  assert.equal(fingerprint(scripted(7, "waves")), fingerprint(scripted(7, "waves")));
});

test("bots on their own fight, capture points, and never clip into walls (3 arenas)", () => {
  for (const arena of ["refinery", "harbour", "ridge"]) {
    const g = createGame({ arena, mode: "skirmish", seed: 9 });
    g.player.hp = g.player.maxHp = 1e9;
    g.player.pos = cellCenter(1, 1);
    const kinds = {};
    for (let i = 0; i < 60 * 150; i++) {
      step(g, {}, DT);
      for (const e of drainEvents(g)) kinds[e.type] = (kinds[e.type] ?? 0) + 1;
      if (i % 60 === 0) {
        for (const b of g.bots) {
          assert.ok(b.pos.every(Number.isFinite), `${arena}: finite position`);
          if (b.alive) assert.equal(blocked(g.level, b.pos, b.radius * 0.9, b.height), false, `${arena}: ${b.name} inside a wall at ${b.pos}`);
        }
      }
    }
    assert.ok((kinds.kill ?? 0) >= 3, `${arena}: bots fought (${kinds.kill ?? 0} kills)`);
    assert.ok((kinds.capture ?? 0) >= 2, `${arena}: points were captured (${kinds.capture ?? 0})`);
  }
});

test("in waves, Quân Tro find and attack the player on every arena", () => {
  for (const arena of ["refinery", "harbour", "ridge"]) {
    const g = createGame({ arena, mode: "waves", seed: 3, difficulty: "normal" });
    g.player.hp = g.player.maxHp = 1e9;
    let hurt = 0;
    for (let i = 0; i < 60 * 45 && !hurt; i++) {
      step(g, {}, DT);
      hurt += drainEvents(g).filter((e) => e.type === "hurt").length;
    }
    assert.ok(hurt > 0, `${arena}: the player came under fire within 45 s`);
  }
});
