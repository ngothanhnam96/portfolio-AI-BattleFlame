// Weapons of the Hộ Lửa squad and the rules for firing, spread, recoil and reloading.
// Times are in seconds of simulation time.

export const WEAPONS = {
  rifle: {
    id: "rifle", slot: 1, name: "Tia Chớp R-3", short: "Súng trường",
    kind: "hitscan", auto: true, interval: 0.1, damage: 24, headshot: 1.8, pellets: 1,
    mag: 30, reserve: 150, reload: 1.9,
    spread: 0.004, spreadPerShot: 0.006, maxSpread: 0.055, recover: 0.12, moveSpread: 0.02,
    recoil: 0.014, range: 140, falloff: [40, 110, 0.55],
  },
  shotgun: {
    id: "shotgun", slot: 2, name: "Sóng Dữ S-8", short: "Súng hoa cải",
    kind: "hitscan", auto: false, interval: 0.8, damage: 12, headshot: 1.4, pellets: 9,
    mag: 6, reserve: 30, reload: 2.3,
    spread: 0.065, spreadPerShot: 0, maxSpread: 0.065, recover: 1, moveSpread: 0.01,
    recoil: 0.06, range: 40, falloff: [8, 30, 0.25],
  },
  flamer: {
    id: "flamer", slot: 3, name: "Hỏa Long F-1", short: "Súng phun lửa",
    kind: "flame", auto: true, interval: 0.06, damage: 5, headshot: 1, pellets: 1,
    mag: 100, reserve: 200, reload: 2.6,
    spread: 0, spreadPerShot: 0, maxSpread: 0, recover: 1, moveSpread: 0,
    recoil: 0.002, range: 9, cone: 0.32, burn: { dps: 9, time: 2.5 },
  },
  grenade: {
    id: "grenade", slot: 4, name: "Hạt Lửa G-2", short: "Lựu đạn",
    kind: "throw", auto: false, interval: 0.9, damage: 130, headshot: 1, pellets: 1,
    mag: 3, reserve: 0, reload: 0, maxCarry: 5,
    spread: 0, spreadPerShot: 0, maxSpread: 0, recover: 1, moveSpread: 0,
    recoil: 0.03, range: 0, radius: 5.5, fuse: 2.2, speed: 15,
  },
};

export const WEAPON_ORDER = ["rifle", "shotgun", "flamer", "grenade"];

export function createWeapon(id) {
  const def = WEAPONS[id];
  return { id, mag: def.mag, reserve: def.reserve, nextFire: 0, reloadUntil: 0, spread: def.spread, shots: 0 };
}

export function createArsenal() {
  return Object.fromEntries(WEAPON_ORDER.map((id) => [id, createWeapon(id)]));
}

export const isReloading = (w, now) => w.reloadUntil > now;

/** Can this weapon fire right now? */
export function canFire(w, now) {
  return w.mag > 0 && now >= w.nextFire && !isReloading(w, now);
}

/**
 * Try to fire. Returns true and spends ammo when it fires. An empty magazine starts a reload
 * instead (when there is reserve ammo).
 */
export function tryFire(w, now) {
  const def = WEAPONS[w.id];
  if (isReloading(w, now) || now < w.nextFire) return false;
  if (w.mag <= 0) {
    startReload(w, now);
    return false;
  }
  w.mag -= 1;
  w.nextFire = now + def.interval;
  w.spread = Math.min(def.maxSpread, w.spread + def.spreadPerShot);
  w.shots += 1;
  return true;
}

/** Start reloading if it makes sense. Returns true when a reload started. */
export function startReload(w, now) {
  const def = WEAPONS[w.id];
  if (def.reload <= 0 || isReloading(w, now) || w.mag >= def.mag || w.reserve <= 0) return false;
  w.reloadUntil = now + def.reload;
  return true;
}

/** Cancel a reload in progress (switching weapons). */
export function cancelReload(w) {
  w.reloadUntil = 0;
}

/** Advance timers: finish reloads, let spread recover. */
export function updateWeapon(w, now, dt) {
  const def = WEAPONS[w.id];
  if (w.reloadUntil && now >= w.reloadUntil) {
    const take = Math.min(def.mag - w.mag, w.reserve);
    w.mag += take;
    w.reserve -= take;
    w.reloadUntil = 0;
  }
  w.spread = Math.max(def.spread, w.spread - def.recover * dt);
}

/** Current spread cone half-angle, with movement and crouch modifiers. */
export function effectiveSpread(w, { moving = false, crouched = false, airborne = false } = {}) {
  const def = WEAPONS[w.id];
  let s = w.spread + (moving ? def.moveSpread : 0) + (airborne ? def.moveSpread * 2 : 0);
  if (crouched) s *= 0.6;
  return s;
}

/** Damage after distance falloff: full up to `near`, linearly down to `floor` share at `far`. */
export function damageAt(def, distance) {
  if (!def.falloff) return def.damage;
  const [near, far, floor] = def.falloff;
  if (distance <= near) return def.damage;
  if (distance >= far) return def.damage * floor;
  return def.damage * (1 - (1 - floor) * ((distance - near) / (far - near)));
}

/** Refill reserve ammo from an ammo crate; returns what was added per weapon. */
export function restock(arsenal) {
  const added = {};
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    const w = arsenal[id];
    if (def.kind === "throw") {
      const before = w.mag;
      w.mag = Math.min(def.maxCarry, w.mag + 2);
      added[id] = w.mag - before;
    } else {
      const before = w.reserve;
      w.reserve = Math.max(w.reserve, def.reserve);
      added[id] = w.reserve - before;
    }
  }
  return added;
}
