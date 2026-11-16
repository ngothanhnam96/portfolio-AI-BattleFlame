import test from "node:test";
import assert from "node:assert/strict";
import {
  WEAPONS, WEAPON_ORDER, canFire, cancelReload, createArsenal, createWeapon, damageAt, effectiveSpread,
  isReloading, restock, startReload, tryFire, updateWeapon,
} from "../src/core/weapons.js";

test("four original weapons in slots 1–4, each with sane numbers", () => {
  assert.deepEqual(WEAPON_ORDER.map((id) => WEAPONS[id].slot), [1, 2, 3, 4]);
  for (const id of WEAPON_ORDER) {
    const w = WEAPONS[id];
    assert.ok(w.name && w.short, id);
    assert.ok(w.interval > 0 && w.mag > 0 && w.damage > 0, id);
  }
  assert.equal(new Set(WEAPON_ORDER.map((id) => WEAPONS[id].name)).size, 4);
});

test("fire rate: a weapon cannot fire again before its interval", () => {
  const w = createWeapon("rifle");
  const def = WEAPONS.rifle;
  let t = 0, shots = 0;
  for (let i = 0; i < 600; i++) { t = i / 600; if (tryFire(w, t)) shots++; }
  // One second of holding the trigger: 1 / 0.1 = 10 shots (plus the one at t = 0).
  assert.equal(shots, Math.floor(1 / def.interval));
  assert.equal(w.mag, def.mag - shots);
});

test("an empty magazine starts a reload instead of firing, and reload refills from reserve", () => {
  const w = createWeapon("shotgun");
  const def = WEAPONS.shotgun;
  let t = 0;
  while (w.mag > 0) { assert.ok(tryFire(w, t)); t += def.interval; }
  assert.equal(tryFire(w, t), false);
  assert.ok(isReloading(w, t));
  assert.equal(canFire(w, t + def.reload / 2), false);
  updateWeapon(w, t + def.reload, 0);
  assert.equal(w.mag, def.mag);
  assert.equal(w.reserve, def.reserve - def.mag);
  assert.ok(canFire(w, t + def.reload));
});

test("a reload never takes more than the reserve, and does nothing when full or dry", () => {
  const w = createWeapon("rifle");
  assert.equal(startReload(w, 0), false, "full magazine");
  w.mag = 2; w.reserve = 5;
  assert.ok(startReload(w, 0));
  assert.equal(startReload(w, 0.1), false, "already reloading");
  updateWeapon(w, 10, 0);
  assert.equal(w.mag, 7);
  assert.equal(w.reserve, 0);
  w.mag = 0;
  assert.equal(startReload(w, 11), false, "no reserve");
  assert.equal(tryFire(w, 11), false);
});

test("switching away cancels a reload without giving ammo", () => {
  const w = createWeapon("rifle");
  w.mag = 0;
  startReload(w, 0);
  cancelReload(w);
  updateWeapon(w, 10, 0);
  assert.equal(w.mag, 0);
  assert.equal(w.reserve, WEAPONS.rifle.reserve);
});

test("rifle spread blooms while firing, is capped, and recovers", () => {
  const w = createWeapon("rifle");
  const def = WEAPONS.rifle;
  for (let i = 0; i < 30; i++) tryFire(w, i * def.interval);
  assert.equal(w.spread, def.maxSpread);
  for (let i = 0; i < 120; i++) updateWeapon(w, 10 + i / 60, 1 / 60);
  assert.equal(w.spread, def.spread);
  assert.ok(effectiveSpread(w, { moving: true }) > effectiveSpread(w));
  assert.ok(effectiveSpread(w, { crouched: true }) < effectiveSpread(w));
  assert.ok(effectiveSpread(w, { airborne: true }) > effectiveSpread(w, { moving: true }));
});

test("damage falls off with distance between near and far", () => {
  const def = WEAPONS.shotgun;
  const [nearD, farD, floor] = def.falloff;
  assert.equal(damageAt(def, 1), def.damage);
  assert.equal(damageAt(def, nearD), def.damage);
  assert.equal(damageAt(def, farD + 10), def.damage * floor);
  const mid = damageAt(def, (nearD + farD) / 2);
  assert.ok(mid < def.damage && mid > def.damage * floor);
  assert.equal(damageAt(WEAPONS.flamer, 8), WEAPONS.flamer.damage);
});

test("ammo crates top up reserves and add grenades up to the carry limit", () => {
  const a = createArsenal();
  a.rifle.reserve = 10;
  a.grenade.mag = 4;
  const added = restock(a);
  assert.equal(a.rifle.reserve, WEAPONS.rifle.reserve);
  assert.equal(added.rifle, WEAPONS.rifle.reserve - 10);
  assert.equal(a.grenade.mag, WEAPONS.grenade.maxCarry);
  const again = restock(a);
  assert.ok(Object.values(again).every((n) => n === 0), "nothing to add when full");
});
