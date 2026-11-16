// Game modes: wave survival ("Sinh Tồn") and capture-point skirmish ("Giành Cứ Điểm"), and
// the scoring rules both use.

export const MODES = {
  waves: { id: "waves", name: "Sinh Tồn", nameEn: "Wave survival", blurb: "Một mình giữ trận địa trước từng đợt Quân Tro, mỗi đợt đông và lì hơn." },
  skirmish: { id: "skirmish", name: "Giành Cứ Điểm", nameEn: "Capture skirmish", blurb: "Cùng 3 đồng đội giành 3 cứ điểm. Đội nào đạt 100 điểm trước sẽ thắng." },
};

export const SCORE = { headshot: 50, assist: 0, capture: 200, waveBonus: 300, ticket: 0 };
export const WAVE_BREAK = 6;
export const MAX_ALIVE = 10;

/** What wave n (1-based) sends. Grows in size, then mixes in scouts and brutes. */
export function waveSpec(n, difficulty = "normal") {
  const extra = difficulty === "hard" ? 2 : difficulty === "easy" ? -1 : 0;
  const total = Math.max(2, 3 + 2 * n + extra);
  const brutes = n >= 3 ? Math.min(4, Math.floor((n - 1) / 2)) : 0;
  const scouts = n >= 2 ? Math.min(6, Math.floor(n * 0.8)) : 0;
  const grunts = Math.max(1, total - brutes - scouts);
  return {
    n,
    grunt: grunts,
    scout: scouts,
    brute: brutes,
    total: grunts + scouts + brutes,
    hpScale: 1 + 0.08 * (n - 1),
    damageScale: 1 + 0.04 * (n - 1),
  };
}

/** Bonus for clearing wave n. */
export const waveBonus = (n) => SCORE.waveBonus * n;

// ---- capture points --------------------------------------------------------------------

export const CAPTURE = { radius: 3.6, rate: 0.28, ticketEvery: 2.5, win: 100, timeLimit: 480, respawn: 4 };

export function createPoint(p) {
  return { id: p.id, pos: p.pos, owner: null, progress: 0 };
}

/**
 * Advance one capture point. progress runs from -1 (Quân Tro) to +1 (Hộ Lửa); a team owns the
 * point at ±1 and loses it once progress falls back to 0. Equal numbers stall it (contested).
 * Returns the team that just captured it, or null.
 */
export function updatePoint(point, countA, countB, dt) {
  const diff = Math.max(-3, Math.min(3, countA - countB));
  if (diff === 0) return null;
  const before = point.owner;
  point.progress = Math.max(-1, Math.min(1, point.progress + diff * CAPTURE.rate * dt));
  if (point.progress >= 1) point.owner = "A";
  else if (point.progress <= -1) point.owner = "B";
  else if ((point.owner === "A" && point.progress <= 0) || (point.owner === "B" && point.progress >= 0)) point.owner = null;
  return point.owner && point.owner !== before ? point.owner : null;
}

export const contested = (countA, countB) => countA > 0 && countB > 0 && countA === countB;

/** Tickets each team earns per ticket interval from the points it owns. */
export function ticketsFor(points) {
  const out = { A: 0, B: 0 };
  for (const p of points) if (p.owner) out[p.owner] += 1;
  return out;
}

/** Skirmish winner, or null while it is still running. */
export function skirmishWinner(tickets, elapsed) {
  if (tickets.A >= CAPTURE.win || tickets.B >= CAPTURE.win) return tickets.A >= tickets.B ? "A" : "B";
  if (elapsed >= CAPTURE.timeLimit) return tickets.A === tickets.B ? "draw" : tickets.A > tickets.B ? "A" : "B";
  return null;
}

/** Final score of a waves run. */
export function finalScore(stats) {
  return Math.round(stats.score);
}

/** 0–3 stars for a finished match. */
export function starsFor(result) {
  if (result.mode === "waves") {
    if (result.wave >= 8) return 3;
    if (result.wave >= 5) return 2;
    return result.wave >= 3 ? 1 : 0;
  }
  if (result.winner !== "A") return 0;
  const margin = result.tickets.A - result.tickets.B;
  return margin >= 40 ? 3 : margin >= 15 ? 2 : 1;
}
