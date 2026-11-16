import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ARENAS, parseArena } from "../src/core/levels.js";
import { buildLevelGeometry, MeshBuilder } from "../src/ui/gl.js";
import { viewmodelParts } from "../src/ui/viewmodel.js";
import { createFx } from "../src/ui/fx.js";
import { WEAPON_ORDER } from "../src/core/weapons.js";
import { checkSvg } from "./support/svg.js";

const root = new URL("../", import.meta.url);

test("level meshes are valid triangle lists with finite vertices", () => {
  for (const def of ARENAS) {
    const groups = buildLevelGeometry(parseArena(def));
    for (const [name, b] of Object.entries(groups)) {
      assert.equal(b.v.length % 11, 0, `${def.id}/${name}: 11 floats per vertex`);
      assert.equal(b.i.length % 3, 0, `${def.id}/${name}: whole triangles`);
      assert.ok(b.v.every(Number.isFinite), `${def.id}/${name}: finite`);
      assert.ok(b.i.every((k) => k >= 0 && k < b.count), `${def.id}/${name}: indices in range`);
      if (name === "floor" || name === "concrete") assert.ok(b.i.length > 0, `${def.id}/${name}: not empty`);
    }
  }
});

test("faces hidden between neighbouring walls are not drawn", () => {
  const L = parseArena(ARENAS[0]);
  const walls = L.solids.filter((s) => s.kind === "#").length;
  const groups = buildLevelGeometry(L);
  // A naive box per wall would be 5 visible quads (no bottom) each = 20 vertices.
  const naive = walls * 20;
  const scenery = 6 * 8 * 8; // upper bound of the decorative chimneys' vertices
  assert.ok(groups.concrete.count < naive * 0.6 + scenery, `${groups.concrete.count} vs naive ${naive}`);
});

test("box faces wind counter-clockwise when seen from outside (front faces survive culling)", () => {
  const b = new MeshBuilder();
  b.box([0, 0, 0], [1, 1, 1], [1, 1, 1]);
  for (let t = 0; t < b.i.length; t += 3) {
    const p = [0, 1, 2].map((k) => b.v.slice(b.i[t + k] * 11, b.i[t + k] * 11 + 3));
    const n = b.v.slice(b.i[t] * 11 + 3, b.i[t] * 11 + 6);
    const e1 = p[1].map((v, k) => v - p[0][k]), e2 = p[2].map((v, k) => v - p[0][k]);
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    assert.ok(c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0, `triangle ${t / 3} faces its normal`);
  }
});

test("every weapon has a first-person model with finite matrices", () => {
  for (const id of WEAPON_ORDER) {
    const parts = viewmodelParts(id, { bob: [0.01, 0.01], kick: 1, reload: 0.5, raise: 0.2, pump: 0.5, now: 3 });
    assert.ok(parts.length >= 4, id);
    for (const p of parts) {
      assert.equal(p.model.length, 16);
      assert.ok([...p.model].every(Number.isFinite), id);
      assert.equal(p.tint.length, 4);
    }
  }
});

test("particles, tracers and the flash light expire", () => {
  const fx = createFx({ max: 50 });
  fx.explosion([0, 1, 0]);
  fx.tracer([0, 1, 0], [5, 1, 0]);
  fx.flame([0, 1.5, 0], [0, 0, -1]);
  assert.ok(fx.particles.length > 0 && fx.particles.length <= 50, "capped");
  assert.ok(fx.frame().light);
  for (let i = 0; i < 300; i++) fx.update(1 / 60);
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.tracers.length, 0);
  assert.equal(fx.frame().light, null);
});

test("the favicon is well-formed SVG", () => {
  const svg = readFileSync(new URL("favicon.svg", root), "utf8");
  checkSvg(svg, "bf-");
});

test("every element main.js looks up exists in index.html", () => {
  const html = readFileSync(new URL("index.html", root), "utf8");
  const main = readFileSync(new URL("src/main.js", root), "utf8");
  const ids = [...main.matchAll(/\$\("([\w-]+)"\)/g)].map((m) => m[1]);
  assert.ok(ids.length > 20);
  for (const id of new Set(ids)) assert.ok(html.includes(`id="${id}"`), `#${id} missing from index.html`);
  for (const cls of ["hp-fill", "ar-fill", "ammo-mag", "ammo-res", "weapon-name", "slots", "crosshair", "hitmarker", "damage", "vignette", "feed", "banner", "top", "score", "scoreboard", "minimap", "hint", "reload-bar", "burn", "compass-strip"]) {
    assert.ok(html.includes(`class="${cls}"`) || new RegExp(`class="[^"]*\\b${cls}\\b`).test(html), `.${cls} missing from the HUD`);
  }
});

test("no image, model or font files: the game is drawn and voiced in code", () => {
  const html = readFileSync(new URL("index.html", root), "utf8");
  assert.ok(!/\.(png|jpe?g|gif|webp|glb|gltf|obj|mp3|ogg|wav|woff2?)\b/i.test(html));
  for (const f of ["src/ui/gl.js", "src/ui/textures.js", "src/ui/audio.js", "src/main.js"]) {
    const src = readFileSync(new URL(f, root), "utf8");
    assert.ok(!/\.(png|jpe?g|gif|webp|glb|gltf|mp3|ogg|wav)["'`]/i.test(src), f);
  }
});

test("the FOV setting is horizontal on landscape screens and capped on portrait ones", async () => {
  const { verticalFov } = await import("../src/ui/gl.js");
  const deg = (r) => (r * 180) / Math.PI;
  // 90° across a 16:9 screen is about 58.7° tall.
  assert.ok(Math.abs(deg(verticalFov(90, 16 / 9)) - 58.72) < 0.05);
  assert.ok(Math.abs(deg(verticalFov(90, 1)) - 90) < 1e-9);
  assert.ok(Math.abs(deg(verticalFov(90, 0.5)) - 90) < 1e-9);
  assert.ok(deg(verticalFov(110, 0.46)) <= 100);
});
