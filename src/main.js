// BattleFlame: menus, the frame loop, and the glue between the simulation (src/core) and the
// renderer, sound, HUD and input (src/ui).

import { createGame, drainEvents, eyeOf, step, PLAYER } from "./core/game.js";
import { ARENAS, arenaById } from "./core/levels.js";
import { DIFFICULTY } from "./core/ai.js";
import { MODES, CAPTURE } from "./core/modes.js";
import { WEAPONS, WEAPON_ORDER, effectiveSpread, isReloading } from "./core/weapons.js";
import { angleDiff, clamp, cross, dirFromAngles, dist, lerp, yawTo } from "./core/math.js";
import { bestOn, rankFor, recordResult } from "./core/save.js";
import { cleanName, clock, esc } from "./core/text.js";
import { createRenderer } from "./ui/gl.js";
import { createFx } from "./ui/fx.js";
import { mountIcons } from "./ui/icons.js";
import { createHud } from "./ui/hud.js";
import { BINDINGS, createInput } from "./ui/input.js";
import { sfx, setVolume, unlock } from "./ui/audio.js";
import { loadRecords, loadSettings, saveRecords, saveSettings } from "./ui/storage.js";
import { viewmodelParts } from "./ui/viewmodel.js";

mountIcons();

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has("debug");
const STEP = 1 / 60;

let settings = loadSettings();
let records = loadRecords();
const choice = { mode: "waves", arena: "refinery", difficulty: "normal" };

const canvas = $("view");
const renderer = createRenderer(canvas, { quality: settings.quality });
const fx = createFx({ max: settings.quality === "low" ? 320 : 900 });
const hud = createHud($("hud"));
const input = createInput(canvas, $("touch"), () => settings);
setVolume(settings.volume);
if (input.isTouch) { document.body.classList.add("touch"); $("device-note").hidden = false; }

let game = null;
let state = "menu"; // menu | playing | paused | over
let acc = 0;
let last = performance.now();
let overAt = 0;
let showBoard = false;
let flameUntil = 0;
const cam = { eyeY: PLAYER.eye, bob: 0, shake: 0, fov: settings.fov, kick: 0, pump: 0, raise: 0, sway: [0, 0], lastLook: [0, 0], deathTilt: 0 };
const hurtTimes = new Map();
let forced = {}; // ?debug: input held down by __bf.hold()

// ---- menu -------------------------------------------------------------------------------

function renderMenu() {
  $("name").value = settings.name;
  document.querySelector(".modes").innerHTML = Object.values(MODES).map((m) => `
    <button type="button" class="card" role="radio" aria-checked="${m.id === choice.mode}" data-mode="${m.id}">
      <small>${esc(m.nameEn)}</small><b>${esc(m.name)}</b><p>${esc(m.blurb)}</p>
    </button>`).join("");
  document.querySelector(".arenas").innerHTML = ARENAS.map((a) => {
    const best = bestOn(records, a.id);
    const [r, g, b] = a.palette.sky.map((v) => Math.round(v * 255));
    const [r2, g2, b2] = a.palette.wall.map((v) => Math.round(v * 200));
    const stars = "★".repeat(best.stars) + "☆".repeat(3 - best.stars);
    return `
    <button type="button" class="card" role="radio" aria-checked="${a.id === choice.arena}" data-arena="${a.id}">
      <span class="swatch" style="background:linear-gradient(180deg,rgb(${r},${g},${b}),rgb(${r2},${g2},${b2}))"></span>
      <small>${esc(a.nameEn)}</small><b>${esc(a.name)}</b><p>${esc(a.blurb)}</p>
      <div class="rec">${stars}${best.score ? ` · Kỷ lục ${best.score.toLocaleString("vi-VN")} điểm, đợt ${best.wave}` : ""}</div>
    </button>`;
  }).join("");
  document.querySelector(".difficulty").innerHTML = Object.values(DIFFICULTY).map((d) => `
    <button type="button" role="radio" aria-checked="${d.id === choice.difficulty}" data-diff="${d.id}">${esc(d.name)}</button>`).join("");
  const t = records.totals;
  $("records").textContent = t.matches
    ? `Cấp bậc: ${rankFor(t.kills)} · ${t.matches} trận · ${t.kills} Quân Tro đã hạ · ${t.wins} trận thắng cứ điểm`
    : "Chưa có trận nào. Ngọn lửa đang chờ bạn.";
}

document.querySelector(".modes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (b) { choice.mode = b.dataset.mode; sfx.ui(); renderMenu(); }
});
document.querySelector(".arenas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-arena]");
  if (b) { choice.arena = b.dataset.arena; sfx.ui(); renderMenu(); }
});
document.querySelector(".difficulty").addEventListener("click", (e) => {
  const b = e.target.closest("[data-diff]");
  if (b) { choice.difficulty = b.dataset.diff; sfx.ui(); renderMenu(); }
});
$("name").addEventListener("change", () => { settings.name = cleanName($("name").value); saveSettings(settings); $("name").value = settings.name; });
$("start").addEventListener("click", () => { unlock(); startMatch(); });
$("open-settings").addEventListener("click", () => openSettings());
$("open-help").addEventListener("click", () => { $("help").hidden = false; $("close-help").focus(); });
$("close-help").addEventListener("click", () => { $("help").hidden = true; });

$("keys").innerHTML = BINDINGS.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
$("weapon-list").innerHTML = WEAPON_ORDER.map((id) => {
  const w = WEAPONS[id];
  const what = {
    rifle: "Bắn tự động, chính xác khi bắn từng loạt ngắn. Ngồi để giảm giật.",
    shotgun: "9 viên mỗi phát, cực mạnh ở tầm gần.",
    flamer: "Phun lửa tầm 9 m, làm mục tiêu bốc cháy và mất máu dần.",
    grenade: "Ném theo đường cong, nảy tường, nổ sau 2,2 giây.",
  }[id];
  return `<li><b>${w.slot}. ${esc(w.name)}</b> · ${esc(what)}</li>`;
}).join("");

// ---- settings ---------------------------------------------------------------------------

let settingsReturn = null;
function openSettings(from = null) {
  settingsReturn = from;
  $("s-sens").value = settings.sensitivity;
  $("s-fov").value = settings.fov;
  $("s-vol").value = settings.volume;
  $("s-invert").checked = settings.invertY;
  $("s-low").checked = settings.quality === "low";
  syncOutputs();
  $("settings").hidden = false;
  $("close-settings").focus();
}
function syncOutputs() {
  $("o-sens").textContent = Number($("s-sens").value).toFixed(2);
  $("o-fov").textContent = `${$("s-fov").value}°`;
  $("o-vol").textContent = `${Math.round($("s-vol").value * 100)}%`;
}
for (const id of ["s-sens", "s-fov", "s-vol", "s-invert", "s-low"]) {
  $(id).addEventListener("input", () => {
    syncOutputs();
    settings.sensitivity = Number($("s-sens").value);
    settings.fov = Number($("s-fov").value);
    settings.volume = Number($("s-vol").value);
    settings.invertY = $("s-invert").checked;
    settings.quality = $("s-low").checked ? "low" : "high";
    if (renderer) renderer.state.scale = settings.quality === "low" ? 0.6 : 1;
    setVolume(settings.volume);
    saveSettings(settings);
  });
}
$("close-settings").addEventListener("click", () => {
  $("settings").hidden = true;
  if (settingsReturn === "pause") $("resume").focus();
});

// ---- match ------------------------------------------------------------------------------

function startMatch() {
  if (!renderer) { $("nogl").hidden = false; return; }
  settings.name = cleanName($("name").value || settings.name);
  saveSettings(settings);
  const seed = params.has("seed") ? Number(params.get("seed")) || 1 : (Date.now() % 1e9) | 0;
  game = createGame({ ...choice, seed, name: settings.name });
  renderer.setLevel(game.level);
  fx.clear();
  hurtTimes.clear();
  Object.assign(cam, { eyeY: PLAYER.eye, bob: 0, shake: 0, fov: settings.fov, kick: 0, pump: 0, raise: 1, deathTilt: 0 });
  for (const id of ["menu", "pause", "result", "settings", "help"]) $(id).hidden = true;
  $("hud").hidden = false;
  $("touch").hidden = !input.isTouch;
  input.enable(true);
  input.lock();
  state = "playing";
  acc = 0;
  last = performance.now();
  const arena = arenaById(choice.arena);
  hud.banner(arena.name, `${MODES[choice.mode].name} · ${DIFFICULTY[choice.difficulty].name}`, 0, 3);
  if (!input.isTouch && !input.locked) hud.hint("Bấm vào màn hình để điều khiển bằng chuột", 0, 4);
  if (DEBUG) window.__bf = debugApi();
}

function pause() {
  if (state !== "playing") return;
  state = "paused";
  input.enable(false);
  sfx.flame(false);
  $("pause-info").textContent = game.mode === "waves"
    ? `Đợt ${game.wave.n} · ${game.stats.kills} hạ · ${Math.round(game.stats.score)} điểm`
    : `Hộ Lửa ${game.tickets.A} – ${game.tickets.B} Quân Tro · còn ${clock(CAPTURE.timeLimit - game.time)}`;
  $("pause").hidden = false;
  $("resume").focus();
}
function resume() {
  if (state !== "paused") return;
  $("pause").hidden = true;
  $("settings").hidden = true;
  state = "playing";
  input.enable(true);
  input.lock();
  last = performance.now();
}
$("resume").addEventListener("click", resume);
$("pause-settings").addEventListener("click", () => openSettings("pause"));
$("quit").addEventListener("click", toMenu);
$("again").addEventListener("click", () => { unlock(); startMatch(); });
$("to-menu").addEventListener("click", toMenu);

function toMenu() {
  state = "menu";
  game = null;
  attract = null;
  input.enable(false);
  sfx.flame(false);
  for (const id of ["pause", "result", "settings", "hud", "touch"]) $(id).hidden = true;
  $("menu").hidden = false;
  renderMenu();
  $("start").focus();
}

document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement && state === "playing" && !input.isTouch) pause();
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
window.addEventListener("keydown", (e) => {
  if (e.code === "Escape" && state === "paused" && $("settings").hidden) { e.preventDefault(); resume(); }
});

function showResult() {
  state = "over";
  input.enable(false);
  sfx.flame(false);
  const r = game.result;
  const { records: next, best, stars } = recordResult(records, r);
  records = next;
  saveRecords(records);
  const title = $("result-title");
  if (r.mode === "waves") {
    title.textContent = `Gục ngã ở đợt ${r.wave}`;
    title.className = r.wave >= 5 ? "win" : "lose";
  } else {
    title.textContent = r.winner === "A" ? "Hộ Lửa chiến thắng" : r.winner === "draw" ? "Hòa" : "Quân Tro đã thắng";
    title.className = r.winner === "A" ? "win" : "lose";
  }
  $("result-stars").innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? "lit" : "off"}" style="--i:${i}">★</span>`).join("");
  // [label, text, number to roll to, format]
  const cells = [
    ["Điểm", r.score.toLocaleString("vi-VN"), r.score, "num"],
    r.mode === "waves" ? ["Đợt đã qua", r.cleared, r.cleared] : ["Tỉ số", `${r.tickets.A} – ${r.tickets.B}`],
    ["Hạ gục", r.kills, r.kills], ["Bị hạ", r.deaths, r.deaths],
    ["Chính xác", `${Math.round(r.accuracy * 100)}%`, Math.round(r.accuracy * 100), "pct"],
    ["Headshot", r.headshots, r.headshots],
  ];
  if (r.mode === "skirmish") cells.push(["Cứ điểm chiếm", r.captures, r.captures]);
  cells.push(["Thời gian", clock(r.time), r.time, "clock"]);
  $("result-stats").innerHTML = cells.map(([k, v, n, fmt], i) => {
    const roll = typeof n === "number" && n > 0 ? ` data-count="${n}"${fmt ? ` data-fmt="${fmt}"` : ""}` : "";
    return `<div class="tile" style="--i:${i}"><small>${esc(k)}</small><b${roll}>${esc(v)}</b></div>`;
  }).join("");
  $("result-badge").hidden = !best;
  $("result-badge").classList.remove("stamp");
  if (best) { void $("result-badge").offsetWidth; $("result-badge").classList.add("stamp"); }
  $("hud").hidden = true;
  $("touch").hidden = true;
  $("result").hidden = false;
  settleResult($("result"), stars);
  $("again").focus();
}

// The card arrives rather than appearing: stars chime in one by one and every number
// rolls up from zero, so the run is read back to the player instead of printed at them.
function settleResult(root, stars) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (let i = 0; i < stars; i++) setTimeout(() => sfx.star(i), 220 + i * 260);
  const fmt = (v, f) => (f === "clock" ? clock(v) : f === "pct" ? `${Math.round(v)}%` : f === "num" ? Math.round(v).toLocaleString("vi-VN") : String(Math.round(v)));
  for (const b of root.querySelectorAll("b[data-count]")) {
    const to = Number(b.dataset.count);
    const f = b.dataset.fmt || "";
    if (reduced || !Number.isFinite(to)) continue;
    const delay = 320 + Number(b.closest(".tile")?.style.getPropertyValue("--i") || 0) * 70;
    b.textContent = fmt(0, f);
    const t0 = performance.now() + delay;
    const tick = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 780));
      b.textContent = fmt(to * (1 - (1 - k) ** 3), f);
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

// ---- events -> sound, fx, HUD -------------------------------------------------------------

function camBasis(yaw, pitch) {
  const fwd = dirFromAngles(yaw, pitch);
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = cross(right, fwd);
  return { fwd, right, up };
}
function muzzleOf(eye, yaw, pitch) {
  const { fwd, right, up } = camBasis(yaw, pitch);
  return [eye[0] + fwd[0] * 0.9 + right[0] * 0.17 - up[0] * 0.13, eye[1] + fwd[1] * 0.9 - up[1] * 0.13, eye[2] + fwd[2] * 0.9 + right[2] * 0.17 - up[2] * 0.13];
}

function handleEvents(now) {
  const p = game.player;
  const eye = eyeOf(p);
  for (const e of drainEvents(game)) {
    switch (e.type) {
      case "shot": {
        if (e.player) {
          const m = muzzleOf(eye, p.yaw, p.pitch);
          fx.muzzle(m);
          e.tracers.forEach((t, i) => { if (e.weapon === "rifle" ? p.arsenal.rifle.shots % 2 === 0 : i % 3 === 0) fx.tracer(m, t, [1, 0.8, 0.45, 0.5], 0.01); });
          sfx.shot(e.weapon, { player: true });
          cam.kick = 1;
          if (e.weapon === "shotgun") cam.pump = 1;
        } else {
          const bot = game.bots.find((b) => b.id === e.by);
          const from = bot ? gunOf(bot) : e.from;
          fx.muzzle(from);
          fx.tracer(from, e.tracers[0], e.team === "A" ? [0.5, 0.9, 1, 0.7] : [1, 0.55, 0.25, 0.75], 0.018);
          const d = dist(from, eye);
          const pan = clamp(angleDiff(p.yaw, yawTo(eye, from)) / -1.6, -1, 1);
          sfx.shot(e.weapon, { distance: d, pan });
        }
        break;
      }
      case "flame":
        fx.flame(muzzleOf(eye, p.yaw, p.pitch), e.dir, WEAPONS.flamer.range);
        if (flameUntil < now) sfx.flame(true);
        flameUntil = now + 0.15;
        cam.kick = Math.max(cam.kick, 0.25);
        break;
      case "impact": fx.sparks(e.point, 5); break;
      case "botHurt":
        hurtTimes.set(e.id, now);
        if (e.point && !e.quiet) fx.oil(e.point);
        break;
      case "hitmarker":
        hud.hitmarker(e.head, e.kill, now);
        if (e.kill) sfx.kill(); else sfx.hit(e.head);
        break;
      case "hurt": {
        const ang = e.from ? -angleDiff(p.yaw, yawTo(p.pos, e.from)) : 0;
        if (e.from) hud.hurt(ang, e.amount, now);
        cam.shake = Math.min(1, cam.shake + e.amount / (e.burn ? 400 : 60));
        if (!e.burn) sfx.hurt();
        break;
      }
      case "kill":
        if (e.bot) {
          fx.sparks([e.pos[0], e.pos[1] + 1.2, e.pos[2]], 14, [1, 0.6, 0.2, 1]);
          fx.wreck(e.pos, e.victimTeam === "A" ? [0.3, 0.8, 1] : [1, 0.55, 0.18]);
          // a kill you are standing next to is felt, one across the yard is not
          const far = dist(e.pos, eye);
          cam.shake = Math.min(1, cam.shake + Math.max(0, 0.34 - far / 60));
        }
        if (e.victim === p.name && e.victimTeam === "A" && game.mode === "skirmish") hud.banner("Bạn đã gục ngã", `Hồi sinh sau ${CAPTURE.respawn} giây`, now, CAPTURE.respawn);
        break;
      case "explosion": {
        fx.explosion(e.pos);
        const d = dist(e.pos, eye);
        sfx.explosion(d);
        cam.shake = Math.min(1, cam.shake + Math.max(0, 1 - d / 16));
        break;
      }
      case "bounce": sfx.bounce(); break;
      case "reload": sfx.reload(); break;
      case "dry": sfx.dry(); hud.hint("Hết đạn: nhặt hộp đạn hoặc đổi vũ khí", now); break;
      case "switch": cam.raise = 1; break;
      case "pickup":
        sfx.pickup();
        hud.hint(e.kind === "health" ? "+40 máu, +15 giáp" : "Đã tiếp đạn", now, 1.6);
        break;
      case "waveStart":
        hud.banner(`Đợt ${e.n}`, `${e.total} Quân Tro đang tới`, now);
        sfx.horn();
        break;
      case "waveClear":
        hud.banner(`Đã quét sạch đợt ${e.n}`, `+${e.bonus} điểm · +30 giáp · +1 lựu đạn`, now);
        sfx.capture(true);
        break;
      case "capture": {
        const name = "ABC"[e.point - 1];
        hud.hint(e.team === "A" ? `Cứ điểm ${name} đã về tay Hộ Lửa${e.player ? " · +200" : ""}` : `Quân Tro đã chiếm cứ điểm ${name}`, now, 2.4);
        sfx.capture(e.team === "A");
        break;
      }
      case "respawn": hud.hint("Đã hồi sinh", now, 1.4); break;
      case "over": overAt = now + 1.6; break;
      default: break;
    }
  }
}

/** World position of a bot's gun muzzle. */
function gunOf(bot) {
  const s = bot.standHeight / 1.8;
  const y = bot.pos[1] + 1.36 * s * (bot.crouched ? 0.65 : 1);
  const fwd = [-Math.sin(bot.yaw), -Math.cos(bot.yaw)];
  const right = [Math.cos(bot.yaw), -Math.sin(bot.yaw)];
  return [bot.pos[0] + fwd[0] * 0.65 + right[0] * 0.3, y, bot.pos[2] + fwd[1] * 0.65 + right[1] * 0.3];
}

// ---- frame ------------------------------------------------------------------------------

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  let dt = Math.min(0.1, (nowMs - last) / 1000);
  last = nowMs;
  if (!renderer) return;

  if (state === "playing") {
    const inp = { ...input.poll(), ...forced };
    if (inp.pause) { pause(); }
    else {
      showBoard = inp.scoreboard;
      if (inp.switchTo === "__last") inp.switchTo = game.player.lastWeapon;
      cam.lastLook = inp.look;
      acc += dt;
      let first = true;
      while (acc >= STEP) {
        step(game, first ? inp : { ...inp, look: [0, 0], firePressed: false, reload: false, switchTo: null, cycle: 0, quickThrow: false }, STEP);
        first = false;
        acc -= STEP;
      }
      if (first) {
        // No sim step this frame: keep the look responsive anyway.
        game.player.yaw += inp.look[0];
        game.player.pitch = clamp(game.player.pitch + inp.look[1], -1.45, 1.45);
      }
      handleEvents(now);
      if (game.over && overAt && now >= overAt) { overAt = 0; showResult(); }
    }
  } else {
    dt = state === "menu" ? dt : 0;
  }

  if (state === "menu" && !game) { drawAttract(now); return; }
  if (!game) return;
  if (flameUntil && now > flameUntil) { sfx.flame(false); flameUntil = 0; }
  for (const b of game.bots) if (b.alive && b.burn.until > game.time && Math.random() < 0.5) fx.burn(b.pos);
  if (state === "playing" || state === "over") fx.update(dt);
  drawWorld(now, dt);
}

function drawWorld(now, dt) {
  const p = game.player;
  const speed = Math.hypot(p.vel[0], p.vel[2]);
  const targetEye = p.alive ? (p.crouched ? PLAYER.crouchEye : PLAYER.eye) : 0.35;
  cam.eyeY = lerp(cam.eyeY, targetEye, Math.min(1, dt * 12));
  cam.deathTilt = lerp(cam.deathTilt, p.alive ? 0 : 0.5, Math.min(1, dt * 3));
  if (p.onGround && speed > 0.5) cam.bob += dt * speed * 1.6;
  const bobAmt = p.onGround ? Math.min(1, speed / PLAYER.walk) : 0;
  cam.shake = Math.max(0, cam.shake - dt * 2.2);
  cam.kick = Math.max(0, cam.kick - dt * 9);
  cam.pump = Math.max(0, cam.pump - dt * 2.2);
  cam.raise = Math.max(0, cam.raise - dt * 3.5);
  cam.sway = [lerp(cam.sway[0], clamp(cam.lastLook[0] * 0.6, -0.04, 0.04), Math.min(1, dt * 8)), lerp(cam.sway[1], clamp(-cam.lastLook[1] * 0.6, -0.04, 0.04), Math.min(1, dt * 8))];
  const wantFov = settings.fov + (p.sprinting ? 6 : 0);
  cam.fov = lerp(cam.fov, wantFov, Math.min(1, dt * 8));

  const sh = cam.shake * cam.shake * 0.03;
  const eye = [p.pos[0], p.pos[1] + cam.eyeY + Math.sin(cam.bob * 2) * 0.035 * bobAmt, p.pos[2]];
  const yaw = p.yaw + (Math.random() - 0.5) * sh;
  const pitch = p.pitch + (Math.random() - 0.5) * sh + cam.deathTilt * 0.6;

  const w = p.arsenal[p.current];
  const def = WEAPONS[p.current];
  const reloadT = isReloading(w, game.time) ? Math.sin(Math.PI * clamp(1 - (w.reloadUntil - game.time) / def.reload, 0, 1)) : 0;
  const pump = cam.pump > 0.5 ? (1 - cam.pump) * 2 : cam.pump * 2;
  const vm = p.alive && state !== "over" ? {
    parts: viewmodelParts(p.current, {
      bob: [Math.cos(cam.bob) * 0.012 * bobAmt, Math.abs(Math.sin(cam.bob)) * 0.012 * bobAmt],
      sway: cam.sway, kick: cam.kick, reload: reloadT, raise: cam.raise, pump, now,
      fuel: p.current === "flamer" ? w.mag / def.mag : 1,
    }),
    flash: cam.kick > 0.7 && def.kind !== "throw",
  } : null;

  const f = fx.frame();
  renderer.render({
    game, eye, yaw, pitch, fov: cam.fov, now: game.time,
    particles: f.particles, tracers: f.tracers, light: f.light, viewmodel: vm, hurt: remapHurt(now),
  });

  const moving = speed > 1;
  const spread = def.kind === "hitscan" ? effectiveSpread(w, { moving, crouched: p.crouched, airborne: !p.onGround }) : 0;
  hud.update(game, now, { yaw: p.yaw, scoreboard: showBoard || (!p.alive && game.mode === "skirmish"), spread });
}

/** The renderer compares hurt times with match time; translate from wall time. */
function remapHurt(now) {
  const out = new Map();
  for (const [id, t] of hurtTimes) {
    if (now - t > 0.2) { hurtTimes.delete(id); continue; }
    out.set(id, game.time - (now - t));
  }
  return out;
}

// A slow fly-over of the chosen arena behind the menu.
let attract = null;
function drawAttract(now) {
  if (!attract || attract.arena !== choice.arena) {
    attract = { arena: choice.arena, game: createGame({ arena: choice.arena, mode: "skirmish", seed: 3 }) };
    renderer.setLevel(attract.game.level);
  }
  const g = attract.game;
  step(g, undefined, 1 / 60);
  drainEvents(g);
  const L = g.level;
  const cx = (L.w * 2) / 2, cz = (L.h * 2) / 2;
  const a = now * 0.06;
  const eye = [cx + Math.cos(a) * L.w * 0.55, 9, cz + Math.sin(a) * L.h * 0.55];
  const yaw = yawTo(eye, [cx, 0, cz]);
  const f = fx.frame();
  renderer.render({ game: g, eye, yaw, pitch: -0.32, fov: 95, now: g.time, particles: f.particles, tracers: f.tracers, light: null, viewmodel: null, hurt: new Map() });
}

function debugApi() {
  return {
    get game() { return game; },
    god() { game.player.maxHp = 1e6; game.player.hp = 1e6; },
    skip(n = 1) { for (const b of game.bots) if (b.team === "B") b.hp = 0.01; for (let i = 0; i < n; i++) step(game, undefined, STEP); },
    killAll() {
      for (const b of game.bots) if (b.team === "B" && b.alive) { b.hp = 1; b.burn = { until: game.time + 1, dps: 100, by: game.player.id }; }
      if (game.wave) game.wave.queue = [];
    },
    tickets(a, b) { game.tickets.A = a; game.tickets.B = b; },
    die() { game.player.hp = 1; game.player.armor = 0; game.player.burn = { until: game.time + 1, dps: 500, by: null }; },
    state: () => state,
    hold(obj = {}) { forced = obj; },
    glError: () => renderer?.gl.getError() ?? -1,
    face(id) { const b = game.bots.find((x) => x.id === id) ?? game.bots.find((x) => x.alive && x.team === "B"); if (b) { const e = eyeOf(game.player); game.player.yaw = yawTo(e, b.pos); game.player.pitch = Math.atan2(b.pos[1] + 1.2 - e[1], Math.hypot(b.pos[0] - e[0], b.pos[2] - e[2])); } return b?.id; },
    teleport(x, z) { game.player.pos = [x, 0, z]; },
  };
}

// ---- boot -------------------------------------------------------------------------------

if (!renderer) {
  $("menu").hidden = true;
  $("nogl").hidden = false;
} else {
  renderMenu();
  if (params.get("play")) {
    const [arena, mode, diff] = params.get("play").split(",");
    if (ARENAS.some((a) => a.id === arena)) choice.arena = arena;
    if (MODES[mode]) choice.mode = mode;
    if (DIFFICULTY[diff]) choice.difficulty = diff;
    startMatch();
  }
  requestAnimationFrame(frame);
}
if (DEBUG) window.__bf = debugApi();
