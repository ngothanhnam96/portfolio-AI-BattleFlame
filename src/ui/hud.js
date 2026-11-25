// The heads-up display: health and armour, ammo, crosshair, hit markers, damage direction,
// kill feed, capture bars, wave banner, minimap and the Tab scoreboard. Plain DOM + one canvas.

import { WEAPONS, WEAPON_ORDER, isReloading } from "../core/weapons.js";
import { CAPTURE } from "../core/modes.js";
import { CELL } from "../core/levels.js";
import { esc, clock } from "../core/text.js";
import { scoreboard } from "../core/game.js";
import { icon } from "./icons.js";

const $ = (root, sel) => root.querySelector(sel);
const WEAPON_ICON = { rifle: "▬", shotgun: "▰", flamer: icon("flame", 14), grenade: "●", grunt: "▬", scout: "▬", brute: "▰" };

export function createHud(root) {
  const el = {
    hp: $(root, ".hp-fill"), hpNum: $(root, ".hp-num"), ar: $(root, ".ar-fill"), arNum: $(root, ".ar-num"),
    ammo: $(root, ".ammo-mag"), reserve: $(root, ".ammo-res"), wname: $(root, ".weapon-name"), slots: $(root, ".slots"),
    cross: $(root, ".crosshair"), hit: $(root, ".hitmarker"), dmg: $(root, ".damage"), vignette: $(root, ".vignette"),
    feed: $(root, ".feed"), banner: $(root, ".banner"), top: $(root, ".top"), score: $(root, ".score"),
    board: $(root, ".scoreboard"), map: $(root, ".minimap"), hint: $(root, ".hint"), reload: $(root, ".reload-bar"),
    burn: $(root, ".burn"), compass: $(root, ".compass-strip"),
  };
  const mapCtx = el.map.getContext("2d");
  let hitUntil = 0, hitHead = false, hitKill = false;
  let bannerUntil = 0;
  let hintUntil = 0;
  let lastFeedKey = "";
  let lastSlots = "";
  let lastTop = "";
  const damage = [];

  // Compass labels, laid out once along a strip that is scrolled by yaw.
  const DIRS = [["B", 0], ["ĐB", 45], ["Đ", 90], ["ĐN", 135], ["N", 180], ["TN", 225], ["T", 270], ["TB", 315]];
  el.compass.innerHTML = [0, 1, 2].map((k) => DIRS.map(([n, deg]) => `<span style="left:${(deg + k * 360) * 2}px"${n.length === 1 ? ' class="major"' : ""}>${n}</span>`).join("")).join("");

  return {
    hitmarker(head, kill, now) { hitUntil = now + (kill ? 0.35 : 0.15); hitHead = head; hitKill = kill; },
    hurt(angle, amount, now) { damage.push({ angle, until: now + 0.9, amount }); },
    banner(title, sub, now, secs = 2.6) {
      el.banner.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}`;
      bannerUntil = now + secs;
    },
    hint(text, now, secs = 2.2) { el.hint.textContent = text; hintUntil = now + secs; },

    update(game, now, { yaw, scoreboard: showBoard, spread = 0 }) {
      const p = game.player;
      const hp = Math.max(0, Math.round(p.hp)), ar = Math.round(p.armor);
      el.hp.style.width = `${hp}%`;
      el.hpNum.textContent = hp;
      el.ar.style.width = `${ar}%`;
      el.arNum.textContent = ar;
      root.classList.toggle("low", hp > 0 && hp <= 30);
      el.burn.classList.toggle("on", p.burn.until > game.time);

      const w = p.arsenal[p.current];
      const def = WEAPONS[p.current];
      el.wname.textContent = def.name;
      el.ammo.textContent = w.mag;
      el.reserve.textContent = def.kind === "throw" ? "" : `/ ${w.reserve}`;
      el.ammo.classList.toggle("empty", w.mag === 0);
      const reloading = isReloading(w, game.time);
      el.reload.classList.toggle("on", reloading);
      if (reloading) el.reload.firstElementChild.style.width = `${100 * (1 - (w.reloadUntil - game.time) / def.reload)}%`;
      const slots = WEAPON_ORDER.map((id) => `${id}:${id === p.current}:${p.arsenal[id].mag + p.arsenal[id].reserve > 0}`).join("|");
      if (slots !== lastSlots) {
        lastSlots = slots;
        el.slots.innerHTML = WEAPON_ORDER.map((id) => {
          const a = p.arsenal[id];
          const cls = [id === p.current ? "on" : "", a.mag + a.reserve > 0 ? "" : "out"].join(" ");
          return `<li class="${cls}"><kbd>${WEAPONS[id].slot}</kbd>${esc(WEAPONS[id].short)}</li>`;
        }).join("");
      }

      // Crosshair gap grows with spread.
      const gap = 6 + Math.min(40, spread * 600);
      el.cross.style.setProperty("--gap", `${gap}px`);
      el.cross.classList.toggle("flame", def.kind === "flame");
      el.hit.className = `hitmarker${now < hitUntil ? " on" : ""}${hitHead ? " head" : ""}${hitKill ? " kill" : ""}`;

      // Damage direction arcs.
      for (let i = damage.length - 1; i >= 0; i--) if (damage[i].until < now) damage.splice(i, 1);
      el.dmg.innerHTML = damage.map((d) => `<i style="transform:rotate(${d.angle}rad);opacity:${Math.min(1, (d.until - now) * 1.6)}"></i>`).join("");
      el.vignette.style.opacity = String(Math.max(0, Math.min(0.75, (1 - hp / 100) * 0.7 + (damage.length ? 0.15 : 0))));

      // Kill feed.
      const key = game.feed.map((f) => f.time).join(",");
      if (key !== lastFeedKey) {
        lastFeedKey = key;
        el.feed.innerHTML = game.feed.slice(-5).map((f) => {
          const k = f.killer ? `<b class="t${f.killerTeam}">${esc(f.killer)}</b>` : "";
          return `<li class="${f.player ? "me" : ""}">${k}<em>${WEAPON_ICON[f.weapon] ?? "✕"}${f.head ? " ◎" : ""}</em><b class="t${f.victimTeam}">${esc(f.victim)}</b></li>`;
        }).join("");
      }

      // Top bar: wave or capture points.
      let top;
      if (game.mode === "waves") {
        const w2 = game.wave;
        const alive = game.bots.filter((b) => b.alive).length + w2.queue.length;
        top = w2.breakUntil
          ? `<div class="wave">Đợt ${w2.n + 1} sau <b>${Math.ceil(w2.breakUntil - game.time)}</b> giây</div>`
          : `<div class="wave">Đợt <b>${w2.n}</b> · Còn <b>${alive}</b> Quân Tro</div>`;
      } else {
        const pts = game.points.map((pt) => {
          const pct = Math.round(Math.abs(pt.progress) * 100);
          const side = pt.progress > 0 ? "A" : pt.progress < 0 ? "B" : "N";
          const fight = pt.countA > 0 && pt.countB > 0 ? " fight" : "";
          return `<span class="pt o${pt.owner ?? "N"}${fight}"><i style="height:${pct}%" class="f${side}"></i><b>${"ABC"[pt.id - 1]}</b></span>`;
        }).join("");
        const left = Math.max(0, CAPTURE.timeLimit - game.time);
        top = `<div class="tickets"><span class="tA">${game.tickets.A}</span>${pts}<span class="tB">${game.tickets.B}</span></div><div class="time">${clock(left)} · tới ${CAPTURE.win}</div>`;
      }
      if (top !== lastTop) { lastTop = top; el.top.innerHTML = top; }
      el.score.textContent = Math.round(game.stats.score).toLocaleString("vi-VN");
      el.banner.classList.toggle("on", now < bannerUntil);
      el.hint.classList.toggle("on", now < hintUntil);

      // Compass: 2 px per degree; yaw 0 faces north (−z).
      const deg = ((((-yaw * 180) / Math.PI) % 360) + 360) % 360;
      el.compass.style.transform = `translateX(${-(deg + 360) * 2}px)`;

      drawMap(mapCtx, game, yaw);

      el.board.classList.toggle("on", Boolean(showBoard));
      if (showBoard) {
        const rows = scoreboard(game);
        el.board.innerHTML = `<h3>${game.mode === "waves" ? "Sinh Tồn" : "Giành Cứ Điểm"}</h3><table><tr><th>Tên</th><th>Hạ</th><th>Ngã</th><th>Điểm</th></tr>${rows.map((r) => `<tr class="t${r.team}${r.player ? " me" : ""}${r.alive ? "" : " dead"}"><td>${esc(r.name)}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.score}</td></tr>`).join("")}</table>`;
      }
    },
  };
}

/** Rotating minimap centred on the player: walls, points, friends, and enemies that fired lately. */
function drawMap(ctx, game, yaw) {
  const S = ctx.canvas.width;
  const scale = S / 44; // px per metre
  const p = game.player.pos;
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "rgba(10,12,14,0.6)";
  ctx.fillRect(0, 0, S, S);
  ctx.translate(S / 2, S / 2);
  ctx.rotate(yaw);
  ctx.scale(scale, scale);
  ctx.translate(-p[0], -p[2]);
  const L = game.level;
  for (const s of L.solids) {
    ctx.fillStyle = s.kind === "#" ? "rgba(220,210,190,0.55)" : s.kind === "C" ? "rgba(160,150,140,0.5)" : "rgba(140,110,70,0.5)";
    ctx.fillRect(s.min[0], s.min[2], CELL, CELL);
  }
  for (const pt of game.points) {
    ctx.strokeStyle = pt.owner === "A" ? "#3fd7ef" : pt.owner === "B" ? "#ff7a2a" : "#ddd";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(pt.pos[0], pt.pos[2], CAPTURE.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const b of game.bots) {
    if (!b.alive) continue;
    const seen = b.team === "A" || game.time - b.firedAt < 1.5;
    if (!seen) continue;
    ctx.fillStyle = b.team === "A" ? "#3fd7ef" : "#ff5a1f";
    ctx.beginPath();
    ctx.arc(b.pos[0], b.pos[2], 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // The player arrow, always pointing up.
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(S / 2, S / 2 - 6);
  ctx.lineTo(S / 2 + 4.5, S / 2 + 5);
  ctx.lineTo(S / 2, S / 2 + 2.5);
  ctx.lineTo(S / 2 - 4.5, S / 2 + 5);
  ctx.closePath();
  ctx.fill();
}
