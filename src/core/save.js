// Settings and records. Pure functions over plain objects; src/ui/storage.js does the
// localStorage part. Everything read back is cleaned, so a hand-edited save cannot break the game.

import { cleanName } from "./text.js";
import { ARENAS } from "./levels.js";
import { DIFFICULTY } from "./ai.js";
import { starsFor } from "./modes.js";

export const SETTINGS_DEFAULT = Object.freeze({
  name: "Chiến Binh", sensitivity: 1, fov: 90, volume: 0.7, invertY: false, quality: "high",
});

const num = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : fallback);

export function cleanSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    name: cleanName(s.name, SETTINGS_DEFAULT.name),
    sensitivity: num(s.sensitivity, 0.1, 4, SETTINGS_DEFAULT.sensitivity),
    fov: Math.round(num(s.fov, 60, 110, SETTINGS_DEFAULT.fov)),
    volume: num(s.volume, 0, 1, SETTINGS_DEFAULT.volume),
    invertY: s.invertY === true,
    quality: s.quality === "low" ? "low" : "high",
  };
}

export function emptyRecords() {
  return { version: 1, waves: {}, skirmish: {}, totals: { matches: 0, kills: 0, wins: 0 } };
}

const key = (arena, difficulty) => `${arena}:${difficulty}`;
const validKey = (k) => {
  const [a, d] = String(k).split(":");
  return ARENAS.some((x) => x.id === a) && Object.hasOwn(DIFFICULTY, d);
};

export function cleanRecords(raw) {
  const out = emptyRecords();
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw.waves ?? {})) {
    if (!validKey(k) || !v || typeof v !== "object") continue;
    out.waves[k] = { score: Math.round(num(v.score, 0, 1e9, 0)), wave: Math.round(num(v.wave, 0, 999, 0)), stars: Math.round(num(v.stars, 0, 3, 0)) };
  }
  for (const [k, v] of Object.entries(raw.skirmish ?? {})) {
    if (!validKey(k) || !v || typeof v !== "object") continue;
    out.skirmish[k] = { wins: Math.round(num(v.wins, 0, 1e6, 0)), played: Math.round(num(v.played, 0, 1e6, 0)), score: Math.round(num(v.score, 0, 1e9, 0)), stars: Math.round(num(v.stars, 0, 3, 0)) };
    out.skirmish[k].played = Math.max(out.skirmish[k].played, out.skirmish[k].wins);
  }
  const t = raw.totals ?? {};
  out.totals = { matches: Math.round(num(t.matches, 0, 1e6, 0)), kills: Math.round(num(t.kills, 0, 1e9, 0)), wins: Math.round(num(t.wins, 0, 1e6, 0)) };
  return out;
}

/** Fold a finished match into the records. Returns { records, best } (best = new record). */
export function recordResult(records, result) {
  const next = cleanRecords(records);
  const k = key(result.arena, result.difficulty);
  const stars = starsFor(result);
  let best = false;
  next.totals.matches += 1;
  next.totals.kills += result.kills ?? 0;
  if (result.mode === "waves") {
    const old = next.waves[k] ?? { score: 0, wave: 0, stars: 0 };
    best = result.score > old.score;
    next.waves[k] = { score: Math.max(old.score, result.score), wave: Math.max(old.wave, result.wave), stars: Math.max(old.stars, stars) };
  } else {
    const old = next.skirmish[k] ?? { wins: 0, played: 0, score: 0, stars: 0 };
    const won = result.winner === "A";
    if (won) next.totals.wins += 1;
    best = result.score > old.score;
    next.skirmish[k] = { wins: old.wins + (won ? 1 : 0), played: old.played + 1, score: Math.max(old.score, result.score), stars: Math.max(old.stars, stars) };
  }
  return { records: next, best, stars };
}

/** Best waves score on an arena across difficulties. */
export function bestOn(records, arena) {
  let score = 0, wave = 0, stars = 0;
  for (const [k, v] of Object.entries(records.waves)) {
    if (!k.startsWith(`${arena}:`)) continue;
    score = Math.max(score, v.score); wave = Math.max(wave, v.wave); stars = Math.max(stars, v.stars);
  }
  for (const [k, v] of Object.entries(records.skirmish)) if (k.startsWith(`${arena}:`)) stars = Math.max(stars, v.stars);
  return { score, wave, stars };
}

/** Rank titles from total kills. */
export const RANKS = [
  [0, "Tân Binh"], [25, "Hạ Sĩ"], [75, "Trung Sĩ"], [150, "Thiếu Úy"], [300, "Đại Úy"], [600, "Ngọn Lửa Huyền Thoại"],
];
export function rankFor(kills) {
  let title = RANKS[0][1];
  for (const [n, t] of RANKS) if (kills >= n) title = t;
  return title;
}
