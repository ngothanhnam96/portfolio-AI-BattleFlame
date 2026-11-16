// The match simulation. Pure logic with no DOM or WebGL: the UI feeds it input and a time step,
// then reads its state and drains game.events to draw, play sounds and update the HUD.
// Every random choice uses game.rng, so the same seed and inputs replay the same match.

import { BOT_TYPES, createBrain, decide, difficultyById, kill as killBrain, onDamaged } from "./ai.js";
import { lineOfSight, moveBody, raycastLevel, rayCapsule, raySphere, blocked } from "./collision.js";
import { arenaById, cellCenter, parseArena, worldToCell } from "./levels.js";
import { angleDiff, clamp, cross, dirFromAngles, dist, dist2d, normalize, yawTo } from "./math.js";
import {
  CAPTURE, MAX_ALIVE, SCORE, WAVE_BREAK, createPoint, skirmishWinner, ticketsFor, updatePoint, waveBonus, waveSpec,
} from "./modes.js";
import { findPath, nearestWalkable } from "./path.js";
import { createRng } from "./rng.js";
import {
  WEAPONS, WEAPON_ORDER, cancelReload, createArsenal, damageAt, effectiveSpread, restock, startReload, tryFire, updateWeapon,
} from "./weapons.js";

export const PLAYER = {
  radius: 0.35, height: 1.8, crouchHeight: 1.15, eye: 1.62, crouchEye: 1.0,
  walk: 5.4, sprint: 8, crouchSpeed: 2.6, jump: 5.4, accel: 45, airAccel: 9,
  maxHp: 100, maxArmor: 100, startArmor: 50,
};
export const ALLY_NAMES = ["Khoa", "Linh", "Bảo"];
const SENSE_EVERY = 0.12;
const PICKUP_RADIUS = 1.3;
const PICKUP_RESPAWN = { health: 20, ammo: 25 };

// ---- actors ----------------------------------------------------------------------------

function makeActor(game, { team, kind, type = null, name, pos, yaw = 0 }) {
  const t = type ? BOT_TYPES[type] : null;
  const hpMul = kind === "bot" && team === "B" ? game.difficulty.hpMul * (game.wave?.hpScale ?? 1) : 1;
  const maxHp = t ? Math.round(t.hp * hpMul) : PLAYER.maxHp;
  return {
    id: game.nextId++, team, kind, type, name,
    pos: [...pos], vel: [0, 0, 0], yaw, pitch: 0,
    radius: t ? t.radius : PLAYER.radius,
    height: t ? t.height : PLAYER.height,
    standHeight: t ? t.height : PLAYER.height,
    crouched: false, onGround: true, hitWall: [false, false, false],
    hp: maxHp, maxHp, armor: kind === "player" ? PLAYER.startArmor : 0,
    alive: true, diedAt: 0, respawnAt: 0, kills: 0, deaths: 0, score: 0,
    burn: { until: 0, dps: 0, by: null },
    // bots
    brain: kind === "bot" ? createBrain() : null,
    path: null, pathKey: -1, pathAt: -Infinity, wp: 0,
    gun: { burstLeft: t ? t.burst : 0, nextShot: 0 },
    senseAt: 0, targetId: null, heardAt: -Infinity, heard: null,
    objective: null, objectiveAt: -Infinity, coverSpot: null, atGoal: false,
    damageScale: 1, walkPhase: 0, firedAt: -Infinity,
  };
}

export const eyeOf = (a) => [a.pos[0], a.pos[1] + (a.kind === "player" ? (a.crouched ? PLAYER.crouchEye : PLAYER.eye) : a.height * 0.88), a.pos[2]];
export const chestOf = (a) => [a.pos[0], a.pos[1] + a.height * 0.6, a.pos[2]];
const headRadius = (a) => 0.2 * (a.standHeight / 1.8);
export const headOf = (a) => [a.pos[0], a.pos[1] + a.height * 0.955, a.pos[2]];
/** Body capsule: from the feet to the shoulders, below the head sphere. */
export const bodyOf = (a) => [[a.pos[0], a.pos[1] + a.radius, a.pos[2]], [a.pos[0], a.pos[1] + Math.max(a.radius, a.height * 0.855 - a.radius), a.pos[2]]];

/** Every actor (player first, then bots). */
export const actors = (game) => [game.player, ...game.bots];

// ---- creation --------------------------------------------------------------------------

export function createGame({ arena = "refinery", mode = "waves", difficulty = "normal", seed = 1, name = "Bạn" } = {}) {
  const def = arenaById(arena);
  const level = parseArena(def);
  const game = {
    arena: def, mode, difficulty: difficultyById(difficulty), level, seed,
    rng: createRng(seed), time: 0, nextId: 1,
    player: null, bots: [], grenades: [], noise: [], events: [], feed: [],
    pickups: level.pickups.map((p) => ({ ...p, readyAt: 0 })),
    stats: { score: 0, kills: 0, deaths: 0, shots: 0, hits: 0, headshots: 0, captures: 0, damage: 0 },
    wave: null, points: [], tickets: { A: 0, B: 0 }, ticketTimer: 0,
    over: false, result: null,
  };
  const spawn = level.spawns.A[0];
  const center = cellCenter(level.w / 2, level.h / 2);
  game.player = makeActor(game, { team: "A", kind: "player", name, pos: spawn, yaw: yawTo(spawn, center) });
  game.player.arsenal = createArsenal();
  game.player.current = "rifle";
  game.player.lastWeapon = "shotgun";

  if (mode === "waves") {
    game.wave = { n: 0, queue: [], breakUntil: 3, nextSpawnAt: 0, hpScale: 1, damageScale: 1, cleared: 0 };
  } else {
    game.points = level.points.map(createPoint);
    ALLY_NAMES.forEach((n, i) => {
      const pos = level.spawns.A[(i + 1) % level.spawns.A.length];
      addBot(game, "A", "grunt", n, pos);
    });
    ["grunt", "grunt", "scout", "scout", "brute"].forEach((t, i) => {
      addBot(game, "B", t, `${BOT_TYPES[t].name} ${i + 1}`, level.spawns.B[i % level.spawns.B.length]);
    });
  }
  return game;
}

/** Add a bot to the match (used by the modes, and by tests to stage fights). */
export function addBot(game, team, type, name, pos) {
  const center = cellCenter(game.level.w / 2, game.level.h / 2);
  const bot = makeActor(game, { team, kind: "bot", type, name, pos, yaw: yawTo(pos, center) });
  if (team === "B" && game.wave) bot.damageScale = game.wave.damageScale;
  game.bots.push(bot);
  return bot;
}

const emit = (game, type, data = {}) => game.events.push({ type, time: game.time, ...data });

/** Hand the UI everything that happened since the last call. */
export function drainEvents(game) {
  const out = game.events;
  game.events = [];
  return out;
}

// ---- main step -------------------------------------------------------------------------

export const EMPTY_INPUT = Object.freeze({
  forward: 0, strafe: 0, look: [0, 0], jump: false, crouch: false, sprint: false,
  fire: false, firePressed: false, reload: false, switchTo: null, cycle: 0, quickThrow: false,
});

/** Advance the match by dt seconds (the UI calls this at a fixed 1/60 s). */
export function step(game, input = EMPTY_INPUT, dt = 1 / 60) {
  if (game.over) return game;
  game.time += dt;
  const p = game.player;
  if (p.alive) stepPlayer(game, p, input, dt);
  else if (game.mode === "skirmish" && game.time >= p.respawnAt) respawn(game, p);

  for (const bot of game.bots) stepBot(game, bot, dt);
  for (const a of actors(game)) burnTick(game, a, dt);
  stepGrenades(game, dt);
  stepPickups(game);
  game.noise = game.noise.filter((n) => game.time - n.time < 0.5);
  game.feed = game.feed.filter((f) => game.time - f.time < 6);

  if (game.mode === "waves") stepWaves(game);
  else stepSkirmish(game, dt);
  return game;
}

// ---- player ----------------------------------------------------------------------------

function stepPlayer(game, p, input, dt) {
  const look = input.look ?? [0, 0];
  p.yaw += look[0];
  p.pitch = clamp(p.pitch + look[1], -1.45, 1.45);

  // Crouch: stand up only if there is head room.
  if (input.crouch && !p.crouched) { p.crouched = true; p.height = PLAYER.crouchHeight; }
  else if (!input.crouch && p.crouched) {
    if (!blocked(game.level, [p.pos[0], p.pos[1] + 0.01, p.pos[2]], p.radius, PLAYER.height)) {
      p.crouched = false; p.height = PLAYER.height;
    }
  }

  const fwd = clamp(input.forward ?? 0, -1, 1), side = clamp(input.strafe ?? 0, -1, 1);
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  let wx = -s * fwd + c * side, wz = -c * fwd - s * side;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  const sprinting = input.sprint && fwd > 0 && !p.crouched;
  const speed = p.crouched ? PLAYER.crouchSpeed : sprinting ? PLAYER.sprint : PLAYER.walk;
  const accel = (p.onGround ? PLAYER.accel : PLAYER.airAccel) * dt;
  for (const [axis, want] of [[0, wx * speed], [2, wz * speed]]) {
    const d = want - p.vel[axis];
    p.vel[axis] += clamp(d, -accel, accel);
  }
  if (input.jump && p.onGround && !p.crouched) {
    p.vel[1] = PLAYER.jump;
    p.onGround = false;
    emit(game, "jump");
  }
  moveBody(game.level, p, dt, { step: 0.3 });
  p.sprinting = sprinting && Math.hypot(p.vel[0], p.vel[2]) > PLAYER.walk;

  // Weapons.
  const ars = p.arsenal;
  for (const id of WEAPON_ORDER) updateWeapon(ars[id], game.time, dt);
  let want = input.switchTo;
  if (!want && input.cycle) {
    const usable = WEAPON_ORDER.filter((id) => id !== "grenade" || ars.grenade.mag > 0);
    const i = usable.indexOf(p.current);
    want = usable[(i + input.cycle + usable.length) % usable.length];
  }
  if (want && want !== p.current && WEAPONS[want] && (want !== "grenade" || ars.grenade.mag > 0)) switchWeapon(game, p, want);
  if (input.quickThrow && ars.grenade.mag > 0 && p.current !== "grenade") {
    const back = p.current;
    switchWeapon(game, p, "grenade", 0);
    fireWeapon(game, p, true);
    if (p.current === "grenade") switchWeapon(game, p, back, 0.25);
  }
  if (input.reload && startReload(ars[p.current], game.time)) emit(game, "reload", { weapon: p.current });

  const def = WEAPONS[p.current];
  const trigger = def.auto ? input.fire : input.firePressed;
  if (trigger && !p.sprinting) fireWeapon(game, p, input.firePressed);
}

function switchWeapon(game, p, id, draw = 0.35) {
  if (p.current === id) return;
  cancelReload(p.arsenal[p.current]);
  p.lastWeapon = p.current;
  p.current = id;
  const w = p.arsenal[id];
  w.nextFire = Math.max(w.nextFire, game.time + draw);
  emit(game, "switch", { weapon: id });
}

function fireWeapon(game, p, pressed) {
  const w = p.arsenal[p.current];
  const def = WEAPONS[w.id];
  const before = w.reloadUntil;
  if (!tryFire(w, game.time)) {
    if (w.reloadUntil && !before) emit(game, "reload", { weapon: w.id });
    else if (pressed && w.mag <= 0 && w.reserve <= 0 && def.kind !== "throw") emit(game, "dry", { weapon: w.id });
    return;
  }
  const eye = eyeOf(p);
  const aim = dirFromAngles(p.yaw, p.pitch);
  p.firedAt = game.time;
  if (def.kind === "hitscan") {
    const moving = Math.hypot(p.vel[0], p.vel[2]) > 1;
    const spread = effectiveSpread(w, { moving, crouched: p.crouched, airborne: !p.onGround });
    const tracers = [];
    for (let i = 0; i < def.pellets; i++) {
      const d = jitter(aim, spread, game.rng);
      const hit = traceShot(game, p, eye, d, def.range);
      game.stats.shots += def.pellets > 1 ? 1 / def.pellets : 1;
      tracers.push(hit.point);
      if (hit.actor) {
        const dmg = damageAt(def, hit.t) * (hit.head ? def.headshot : 1);
        applyDamage(game, hit.actor, dmg, p, { weapon: w.id, head: hit.head, point: hit.point });
      } else if (hit.point) {
        emit(game, "impact", { point: hit.point, normal: hit.normal });
      }
    }
    p.pitch = clamp(p.pitch + def.recoil * (0.8 + 0.4 * game.rng.next()), -1.45, 1.45);
    p.yaw += def.recoil * 0.35 * game.rng.gauss();
    emit(game, "shot", { by: p.id, weapon: w.id, from: eye, tracers, player: true });
    makeNoise(game, eye, def.pellets > 1 ? 36 : 30, p.team);
  } else if (def.kind === "flame") {
    flameCone(game, p, eye, aim, def);
    emit(game, "flame", { by: p.id, from: eye, dir: aim, player: true });
    makeNoise(game, eye, 14, p.team);
  } else if (def.kind === "throw") {
    const d = normalize([aim[0], aim[1] + 0.18, aim[2]]);
    game.grenades.push({
      id: game.nextId++, owner: p.id, team: p.team,
      pos: [eye[0] + d[0] * 0.5, eye[1] + d[1] * 0.5 - 0.15, eye[2] + d[2] * 0.5],
      vel: [d[0] * def.speed + p.vel[0] * 0.5, d[1] * def.speed + 1.5, d[2] * def.speed + p.vel[2] * 0.5],
      radius: 0.12, height: 0.24, onGround: false, hitWall: [false, false, false],
      explodeAt: game.time + def.fuse,
    });
    emit(game, "throw", { by: p.id });
    if (w.mag <= 0) switchWeapon(game, p, p.lastWeapon === "grenade" ? "rifle" : p.lastWeapon);
  }
}

/** Perturb a unit direction inside a cone of half-angle `spread`. */
export function jitter(d, spread, rng) {
  if (spread <= 0) return d;
  const up = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const r = normalize(cross(d, up));
  const u = cross(r, d);
  const a = rng.next() * Math.PI * 2;
  const m = spread * Math.sqrt(rng.next());
  const x = Math.cos(a) * m, y = Math.sin(a) * m;
  return normalize([d[0] + r[0] * x + u[0] * y, d[1] + r[1] * x + u[1] * y, d[2] + r[2] * x + u[2] * y]);
}

/**
 * Trace a bullet from o along d. Hits the nearest enemy actor (head sphere or body capsule)
 * in front of the nearest wall. Returns { t, point, actor, head, normal }.
 */
export function traceShot(game, shooter, o, d, range) {
  const world = raycastLevel(game.level, o, d, range);
  let best = world.t, actor = null, head = false;
  for (const a of actors(game)) {
    if (!a.alive || a === shooter || a.team === shooter.team) continue;
    const hr = headRadius(a);
    const th = raySphere(o, d, headOf(a), hr);
    const [ca, cb] = bodyOf(a);
    const tb = rayCapsule(o, d, ca, cb, a.radius);
    const t = Math.min(th, tb);
    if (t < best) { best = t; actor = a; head = th <= tb; }
  }
  const t = Number.isFinite(best) ? best : range;
  const point = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  let normal = null;
  if (!actor && Number.isFinite(world.t)) normal = world.cell ? null : [0, 1, 0];
  return { t, point, actor, head: actor ? head : false, normal, world: !actor && Number.isFinite(world.t) };
}

function flameCone(game, shooter, eye, aim, def) {
  const cosCone = Math.cos(def.cone);
  for (const a of actors(game)) {
    if (!a.alive || a.team === shooter.team) continue;
    const c = chestOf(a);
    const to = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
    const d = Math.hypot(to[0], to[1], to[2]);
    if (d > def.range + a.radius) continue;
    const cos = (to[0] * aim[0] + to[1] * aim[1] + to[2] * aim[2]) / Math.max(d, 1e-6);
    if (cos < cosCone && d > 1.2) continue;
    if (!lineOfSight(game.level, eye, c)) continue;
    applyDamage(game, a, def.damage, shooter, { weapon: def.id, quiet: true });
    a.burn = { until: game.time + def.burn.time, dps: def.burn.dps, by: shooter.id };
  }
}

function burnTick(game, a, dt) {
  if (!a.alive || a.burn.until <= game.time) return;
  const by = actors(game).find((x) => x.id === a.burn.by) ?? null;
  applyDamage(game, a, a.burn.dps * dt, by, { weapon: "flamer", quiet: true, burn: true });
}

function makeNoise(game, pos, radius, team) {
  game.noise.push({ pos, radius, team, time: game.time });
}

// ---- damage ----------------------------------------------------------------------------

export function applyDamage(game, target, amount, attacker, { weapon = "rifle", head = false, point = null, quiet = false, burn = false } = {}) {
  if (!target.alive || amount <= 0) return;
  let dmg = amount;
  if (target.kind === "player" && target.armor > 0) {
    const absorbed = Math.min(target.armor, dmg * 0.6);
    target.armor -= absorbed;
    dmg -= absorbed;
  }
  target.hp -= dmg;
  const byPlayer = attacker && attacker.kind === "player";
  if (byPlayer && target !== attacker) {
    game.stats.damage += amount;
    if (!burn) game.stats.hits += weapon === "shotgun" ? 1 / WEAPONS.shotgun.pellets : weapon === "flamer" ? 0 : 1;
    if (head) game.stats.headshots += 1;
  }
  if (target.kind === "player") {
    emit(game, "hurt", { amount, from: attacker ? [...attacker.pos] : null, burn });
  } else if (attacker && attacker !== target) {
    onDamaged(target.brain, eyeOf(attacker), game.time, game.difficulty);
  }
  const killed = target.hp <= 0;
  if (byPlayer && target !== attacker && (!quiet || killed)) emit(game, "hitmarker", { head, kill: killed, point });
  if (target.kind === "bot") emit(game, "botHurt", { id: target.id, point, quiet });
  if (killed) die(game, target, attacker, weapon, head);
}

function die(game, target, attacker, weapon, head) {
  target.alive = false;
  target.hp = 0;
  target.diedAt = game.time;
  target.deaths += 1;
  target.burn.until = 0;
  if (target.brain) killBrain(target.brain, game.time);
  if (game.mode === "skirmish") target.respawnAt = game.time + CAPTURE.respawn;
  const self = !attacker || attacker === target;
  if (!self) {
    attacker.kills += 1;
    if (game.mode === "skirmish") game.tickets[attacker.team] = Math.min(CAPTURE.win, game.tickets[attacker.team] + 1);
  }
  if (attacker && attacker.kind === "player" && !self) {
    const base = target.type ? BOT_TYPES[target.type].score : 100;
    const gain = base + (head ? SCORE.headshot : 0);
    game.stats.kills += 1;
    game.stats.score += gain;
    attacker.score += gain;
    emit(game, "score", { gain, head });
  }
  if (target.kind === "player") game.stats.deaths += 1;
  const entry = {
    time: game.time, killer: self ? null : attacker.name, killerTeam: self ? null : attacker.team,
    victim: target.name, victimTeam: target.team, weapon, head, player: target.kind === "player" || attacker?.kind === "player",
  };
  game.feed.push(entry);
  emit(game, "kill", { ...entry, pos: [...target.pos], victimId: target.id, bot: target.kind === "bot" });
  if (target.kind === "player" && game.mode === "waves") endWaves(game);
}

function respawn(game, a) {
  const spawns = game.level.spawns[a.team];
  const threats = actors(game).filter((x) => x.alive && x.team !== a.team);
  const scored = spawns.map((s) => ({ s, d: Math.min(...threats.map((t) => dist2d(s, t.pos)), 99) + game.rng.next() * 2 }));
  scored.sort((x, y) => y.d - x.d);
  const at = scored[0].s;
  a.pos = [...at];
  a.vel = [0, 0, 0];
  a.hp = a.maxHp;
  a.alive = true;
  a.crouched = false;
  a.height = a.standHeight;
  a.burn = { until: 0, dps: 0, by: null };
  a.yaw = yawTo(at, cellCenter(game.level.w / 2, game.level.h / 2));
  a.pitch = 0;
  if (a.kind === "player") {
    a.armor = PLAYER.startArmor;
    restock(a.arsenal);
    for (const id of WEAPON_ORDER) {
      const w = a.arsenal[id];
      w.mag = Math.max(w.mag, WEAPONS[id].mag);
      w.reloadUntil = 0;
    }
    a.current = "rifle";
    emit(game, "respawn");
  } else {
    a.brain = createBrain();
    a.path = null; a.pathKey = -1; a.coverSpot = null; a.targetId = null; a.objective = null; a.objectiveAt = -Infinity;
  }
}

// ---- bots ------------------------------------------------------------------------------

function stepBot(game, bot, dt) {
  if (!bot.alive) {
    if (game.mode === "skirmish" && game.time >= bot.respawnAt) respawn(game, bot);
    return;
  }
  const type = BOT_TYPES[bot.type];
  const diff = game.difficulty;

  // Senses, refreshed a few times a second (staggered by id).
  if (game.time >= bot.senseAt) {
    bot.senseAt = game.time + SENSE_EVERY + (bot.id % 5) * 0.004;
    bot.targetId = senseTarget(game, bot)?.id ?? null;
    for (const n of game.noise) {
      if (n.team !== bot.team && n.time > bot.heardAt && dist(n.pos, bot.pos) <= n.radius) {
        bot.heardAt = n.time;
        bot.heard = n.pos;
      }
    }
  }
  const target = bot.targetId != null ? actors(game).find((a) => a.id === bot.targetId && a.alive) ?? null : null;
  if (!target) bot.targetId = null;

  if (game.time >= bot.objectiveAt || !bot.objective) chooseObjective(game, bot);
  const heard = bot.heard;
  bot.heard = null;

  const sense = {
    target: target ? { pos: [...target.pos], eye: chestOf(target) } : null,
    heard,
    hpFrac: bot.hp / bot.maxHp,
    objective: bot.objective,
    atGoal: bot.atGoal,
    dist: target ? dist(eyeOf(bot), chestOf(target)) : Infinity,
    coverSpot: bot.coverSpot,
  };
  const intent = decide(bot.brain, sense, game.time, game.rng, diff, type);
  if (intent.wantCover && !bot.coverSpot) {
    const threat = target ? eyeOf(target) : bot.brain.lastKnown ? [bot.brain.lastKnown[0], 1.5, bot.brain.lastKnown[2]] : null;
    bot.coverSpot = threat ? findCover(game, bot, threat) : null;
    if (bot.coverSpot) intent.goal = bot.coverSpot;
  }
  if (!intent.wantCover) bot.coverSpot = null;

  // Crouch.
  bot.crouched = intent.crouch;
  bot.height = bot.crouched ? bot.standHeight * 0.65 : bot.standHeight;

  // Move along a path toward the goal, or strafe while shooting.
  let mx = 0, mz = 0;
  const speed = type.speed * (bot.crouched ? 0.45 : 1);
  bot.atGoal = false;
  if (intent.goal) {
    const step = followPath(game, bot, intent.goal);
    if (step) { mx = step[0] * speed; mz = step[1] * speed; } else bot.atGoal = true;
  } else if (intent.strafe) {
    const s = Math.sin(bot.yaw), c = Math.cos(bot.yaw);
    mx = c * intent.strafe * speed * 0.5;
    mz = -s * intent.strafe * speed * 0.5;
    if (bot.hitWall[0] || bot.hitWall[2]) bot.brain.strafe *= -1;
  }
  // Keep a little apart from friends.
  for (const o of game.bots) {
    if (o === bot || !o.alive) continue;
    const dx = bot.pos[0] - o.pos[0], dz = bot.pos[2] - o.pos[2];
    const d = Math.hypot(dx, dz);
    const min = bot.radius + o.radius + 0.25;
    if (d > 1e-4 && d < min) { mx += (dx / d) * 2.5; mz += (dz / d) * 2.5; }
  }
  const k = Math.min(1, 12 * dt);
  bot.vel[0] += (mx - bot.vel[0]) * k;
  bot.vel[2] += (mz - bot.vel[2]) * k;
  moveBody(game.level, bot, dt, { step: 0.3 });
  const moving = Math.hypot(bot.vel[0], bot.vel[2]);
  bot.walkPhase += moving * dt * 2.2;

  // Face the target, or where we are going.
  let wantYaw = bot.yaw, wantPitch = 0;
  if (intent.face) {
    const eye = eyeOf(bot);
    wantYaw = yawTo(eye, intent.face);
    wantPitch = Math.atan2(intent.face[1] - eye[1], dist2d(eye, intent.face));
  } else if (moving > 0.3) {
    wantYaw = Math.atan2(-bot.vel[0], -bot.vel[2]);
  }
  const turn = (diff.id === "hard" ? 8 : diff.id === "easy" ? 4.5 : 6) * dt;
  bot.yaw += clamp(angleDiff(bot.yaw, wantYaw), -turn, turn);
  bot.pitch += clamp(wantPitch - bot.pitch, -turn, turn);

  if (intent.fire && target && Math.abs(angleDiff(bot.yaw, wantYaw)) < 0.25) botShoot(game, bot, target, type);
}

/** The nearest enemy this bot can see, or null. */
function senseTarget(game, bot) {
  const diff = game.difficulty;
  const eye = eyeOf(bot);
  const aware = bot.brain.state !== "patrol";
  const fwd = [-Math.sin(bot.yaw), 0, -Math.cos(bot.yaw)];
  let best = null, bd = Infinity;
  for (const a of actors(game)) {
    if (!a.alive || a.team === bot.team) continue;
    const c = chestOf(a);
    const d = dist(eye, c);
    if (d > diff.sight || d >= bd) continue;
    if (!aware && d > 4) {
      const to = normalize([c[0] - eye[0], 0, c[2] - eye[2]]);
      if (to[0] * fwd[0] + to[2] * fwd[2] < 0.5) continue; // 120° field of view
    }
    if (!lineOfSight(game.level, eye, c) && !lineOfSight(game.level, eye, headOf(a))) continue;
    best = a; bd = d;
  }
  return best;
}

function chooseObjective(game, bot) {
  const rng = game.rng;
  bot.objectiveAt = game.time + 4 + rng.next() * 3;
  if (game.mode === "waves") {
    // Quân Tro hunt the player: head for roughly where the noise of the fight is.
    const p = game.player.pos;
    bot.objective = [p[0] + rng.range(-6, 6), 0, p[2] + rng.range(-6, 6)];
    return;
  }
  const wanted = game.points.filter((pt) => pt.owner !== bot.team);
  const pool = wanted.length ? wanted : game.points;
  let pick = pool[0], bd = Infinity;
  for (const pt of pool) {
    const d = dist2d(bot.pos, pt.pos) + rng.next() * 12;
    if (d < bd) { bd = d; pick = pt; }
  }
  bot.objective = [pick.pos[0] + rng.range(-2, 2), 0, pick.pos[2] + rng.range(-2, 2)];
}

/** Returns a unit [x, z] direction toward the next waypoint, or null when the goal is reached. */
function followPath(game, bot, goal) {
  const level = game.level;
  const gc = worldToCell(goal);
  const key = gc[1] * level.w + gc[0];
  if (key !== bot.pathKey || game.time - bot.pathAt > 2.5 || !bot.path) {
    const start = nearestWalkable(level, ...worldToCell(bot.pos));
    bot.path = start ? findPath(level, start, gc) : null;
    bot.pathKey = key;
    bot.pathAt = game.time;
    bot.wp = 1;
  }
  if (!bot.path) return null;
  const goalWalkable = level.walkable(gc[0], gc[1]);
  while (bot.wp < bot.path.length) {
    const last = bot.wp === bot.path.length - 1;
    const target = last && goalWalkable ? goal : cellCenter(...bot.path[bot.wp]);
    const dx = target[0] - bot.pos[0], dz = target[2] - bot.pos[2];
    const d = Math.hypot(dx, dz);
    if (d < (last ? 0.6 : 0.45)) { bot.wp += 1; continue; }
    return [dx / d, dz / d];
  }
  const dx = goal[0] - bot.pos[0], dz = goal[2] - bot.pos[2];
  const d = Math.hypot(dx, dz);
  if (goalWalkable && d > 0.6 && bot.path.length <= 1) return [dx / d, dz / d];
  return null;
}

/** A nearby walkable spot where a crouching bot is hidden from `threat`. */
export function findCover(game, bot, threat, radius = 5) {
  const level = game.level;
  const [bx, bz] = worldToCell(bot.pos);
  let best = null, bs = Infinity;
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = bx + dx, z = bz + dz;
      if (!level.walkable(x, z)) continue;
      const c = cellCenter(x, z);
      const eye = [c[0], 1.05, c[2]];
      if (lineOfSight(level, threat, eye)) continue;
      const score = Math.hypot(dx, dz) + game.rng.next() * 0.5;
      if (score < bs) { bs = score; best = c; }
    }
  }
  return best;
}

function botShoot(game, bot, target, type) {
  const gun = bot.gun;
  if (game.time < gun.nextShot) return;
  const diff = game.difficulty;
  gun.burstLeft -= 1;
  gun.nextShot = game.time + type.interval * diff.fireMul;
  if (gun.burstLeft <= 0) {
    gun.burstLeft = type.burst;
    gun.nextShot += type.burstGap * diff.fireMul;
  }
  const eye = eyeOf(bot);
  const aimAt = chestOf(target);
  const base = normalize([aimAt[0] - eye[0], aimAt[1] - eye[1], aimAt[2] - eye[2]]);
  const moving = Math.hypot(target.vel[0], target.vel[2]) > 3;
  const err = diff.aimError * (moving ? 1.4 : 1) * (target.crouched ? 1.15 : 1) * (bot.brain.state === "cover" ? 1.3 : 1);
  const d = jitter(base, err * (1 + Math.abs(game.rng.gauss()) * 0.6), game.rng);
  const hit = traceShot(game, bot, eye, d, type.range * 1.6);
  bot.firedAt = game.time;
  emit(game, "shot", { by: bot.id, team: bot.team, weapon: type.id, from: eye, tracers: [hit.point], player: false });
  makeNoise(game, eye, 26, bot.team);
  if (hit.actor) {
    const dmg = type.damage * diff.damageMul * bot.damageScale * (hit.head ? 1.5 : 1);
    applyDamage(game, hit.actor, dmg, bot, { weapon: type.id, head: hit.head, point: hit.point });
  } else if (hit.world) {
    emit(game, "impact", { point: hit.point });
  }
}

// ---- grenades --------------------------------------------------------------------------

function stepGrenades(game, dt) {
  const def = WEAPONS.grenade;
  for (const g of game.grenades) {
    const wasGround = g.onGround;
    moveBody(game.level, g, dt, { step: 0, bounce: 0.42 });
    if (g.hitWall.some(Boolean) && !wasGround) emit(game, "bounce", { pos: [...g.pos] });
    if (g.onGround) { g.vel[0] *= 1 - Math.min(1, 4 * dt); g.vel[2] *= 1 - Math.min(1, 4 * dt); }
    if (game.time >= g.explodeAt) {
      g.done = true;
      explode(game, g, def);
    }
  }
  game.grenades = game.grenades.filter((g) => !g.done);
}

function explode(game, g, def) {
  const at = [g.pos[0], g.pos[1] + 0.3, g.pos[2]];
  const owner = actors(game).find((a) => a.id === g.owner) ?? null;
  emit(game, "explosion", { pos: at });
  makeNoise(game, at, 40, g.team);
  for (const a of actors(game)) {
    if (!a.alive) continue;
    if (a.team === g.team && a !== owner) continue;
    const c = chestOf(a);
    const d = dist(at, c);
    if (d > def.radius) continue;
    if (!lineOfSight(game.level, at, c) && !lineOfSight(game.level, at, [a.pos[0], a.pos[1] + 0.2, a.pos[2]])) continue;
    const dmg = def.damage * (1 - d / def.radius) * (a === owner ? 0.5 : 1);
    applyDamage(game, a, dmg, owner, { weapon: "grenade", point: c });
  }
}

// ---- pickups ---------------------------------------------------------------------------

function stepPickups(game) {
  const p = game.player;
  if (!p.alive) return;
  for (const k of game.pickups) {
    if (game.time < k.readyAt || dist2d(p.pos, k.pos) > PICKUP_RADIUS || p.pos[1] > 1.5) continue;
    if (k.kind === "health") {
      if (p.hp >= p.maxHp && p.armor >= PLAYER.maxArmor) continue;
      p.hp = Math.min(p.maxHp, p.hp + 40);
      p.armor = Math.min(PLAYER.maxArmor, p.armor + 15);
      p.burn.until = 0;
    } else {
      const added = restock(p.arsenal);
      if (!Object.values(added).some((n) => n > 0)) continue;
    }
    k.readyAt = game.time + PICKUP_RESPAWN[k.kind];
    emit(game, "pickup", { kind: k.kind });
  }
}

// ---- modes -----------------------------------------------------------------------------

function stepWaves(game) {
  const w = game.wave;
  const aliveB = game.bots.filter((b) => b.alive && b.team === "B").length;
  // Clear away fallen bots after their collapse animation.
  game.bots = game.bots.filter((b) => b.alive || game.time - b.diedAt < 3);

  if (w.breakUntil) {
    if (game.time >= w.breakUntil) {
      w.n += 1;
      const spec = waveSpec(w.n, game.difficulty.id);
      w.hpScale = spec.hpScale;
      w.damageScale = spec.damageScale;
      const queue = [];
      for (const t of ["grunt", "scout", "brute"]) for (let i = 0; i < spec[t]; i++) queue.push(t);
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(game.rng.next() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      w.queue = queue;
      w.total = queue.length;
      w.breakUntil = 0;
      w.nextSpawnAt = game.time;
      emit(game, "waveStart", { n: w.n, total: w.total });
    }
    return;
  }
  if (w.queue.length && aliveB < MAX_ALIVE && game.time >= w.nextSpawnAt) {
    const type = w.queue.shift();
    const at = waveSpawnPoint(game);
    addBot(game, "B", type, `${BOT_TYPES[type].name}`, at);
    w.nextSpawnAt = game.time + 0.7;
  }
  const stillAlive = game.bots.some((b) => b.alive && b.team === "B");
  if (!w.queue.length && !stillAlive && w.n > 0) {
    const bonus = waveBonus(w.n);
    game.stats.score += bonus;
    w.cleared = w.n;
    w.breakUntil = game.time + WAVE_BREAK;
    const p = game.player;
    p.armor = Math.min(PLAYER.maxArmor, p.armor + 30);
    p.arsenal.grenade.mag = Math.min(WEAPONS.grenade.maxCarry, p.arsenal.grenade.mag + 1);
    emit(game, "waveClear", { n: w.n, bonus });
  }
}

function waveSpawnPoint(game) {
  const level = game.level;
  const p = game.player;
  const eye = eyeOf(p);
  const all = [...level.spawns.B, ...level.spawns.A];
  const options = all
    .map((s) => ({ s, d: dist2d(s, p.pos), seen: lineOfSight(level, eye, [s[0], 1.4, s[2]]) }))
    .filter((o) => o.d > 14);
  const hidden = options.filter((o) => !o.seen);
  const pool = hidden.length ? hidden : options.length ? options : all.map((s) => ({ s }));
  return [...game.rng.pick(pool).s];
}

function endWaves(game) {
  game.over = true;
  game.result = {
    mode: "waves", arena: game.arena.id, difficulty: game.difficulty.id,
    wave: game.wave.n, cleared: game.wave.cleared, score: Math.round(game.stats.score), kills: game.stats.kills,
    deaths: game.stats.deaths, accuracy: accuracy(game.stats), headshots: game.stats.headshots, time: game.time,
  };
  emit(game, "over", { result: game.result });
}

function stepSkirmish(game, dt) {
  const all = actors(game);
  for (const pt of game.points) {
    let a = 0, b = 0;
    for (const x of all) {
      if (!x.alive || dist2d(x.pos, pt.pos) > CAPTURE.radius) continue;
      if (x.team === "A") a++; else b++;
    }
    pt.countA = a; pt.countB = b;
    const took = updatePoint(pt, a, b, dt);
    if (took) {
      const playerIn = game.player.alive && dist2d(game.player.pos, pt.pos) <= CAPTURE.radius;
      if (took === "A" && playerIn) {
        game.stats.score += SCORE.capture;
        game.stats.captures += 1;
      }
      emit(game, "capture", { point: pt.id, team: took, player: playerIn });
    }
  }
  game.ticketTimer += dt;
  while (game.ticketTimer >= CAPTURE.ticketEvery) {
    game.ticketTimer -= CAPTURE.ticketEvery;
    const t = ticketsFor(game.points);
    game.tickets.A = Math.min(CAPTURE.win, game.tickets.A + t.A);
    game.tickets.B = Math.min(CAPTURE.win, game.tickets.B + t.B);
  }
  const winner = skirmishWinner(game.tickets, game.time);
  if (winner) {
    game.over = true;
    if (winner === "A") game.stats.score += 1000;
    game.result = {
      mode: "skirmish", arena: game.arena.id, difficulty: game.difficulty.id, winner,
      tickets: { ...game.tickets }, score: Math.round(game.stats.score), kills: game.stats.kills,
      deaths: game.stats.deaths, accuracy: accuracy(game.stats), headshots: game.stats.headshots,
      captures: game.stats.captures, time: game.time,
    };
    emit(game, "over", { result: game.result });
  }
}

export const accuracy = (s) => (s.shots > 0 ? Math.min(1, s.hits / s.shots) : 0);

/** Scoreboard rows: everyone in the match by team, best first. */
export function scoreboard(game) {
  return actors(game)
    .filter((a) => a.kind === "player" || game.mode === "skirmish" || a.alive)
    .map((a) => ({ name: a.name, team: a.team, kills: a.kills, deaths: a.deaths, score: a.kind === "player" ? Math.round(game.stats.score) : a.kills * 100, player: a.kind === "player", alive: a.alive }))
    .sort((x, y) => (x.team === y.team ? y.score - x.score : x.team < y.team ? -1 : 1));
}
