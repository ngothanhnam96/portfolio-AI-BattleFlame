// The first-person weapon in camera space (x right, y up, looking down -z), built from boxes.
// anim = { bob: [x, y], sway: [x, y], kick (0..1), reload (0..1 dip), raise (0..1), pump (0..1), now }

import { multiply, rotationX, rotationY, scaling, translation } from "../core/math.js";

const DARK = [0.26, 0.27, 0.29, 1];
const STEEL = [0.5, 0.51, 0.54, 1];
const SLEEVE = [0.12, 0.32, 0.34, 1];
const GLOVE = [0.14, 0.12, 0.1, 1];
const EMBER = [1, 0.45, 0.1];

const box = (base, [x, y, z], [sx, sy, sz], tint, extra = {}) => ({
  model: multiply(base, multiply(translation(x, y, z), scaling(sx, sy, sz))), tint, ...extra,
});

const SHAPES = {
  rifle: (b, a) => [
    box(b, [0, 0, 0], [0.07, 0.09, 0.42], DARK, { tex: "metal" }),
    box(b, [0, 0.015, -0.33], [0.032, 0.032, 0.3], STEEL),
    box(b, [0, -0.1, -0.06], [0.05, 0.14, 0.075], DARK),
    box(b, [0, -0.025, 0.27], [0.06, 0.1, 0.16], DARK, { tex: "metal" }),
    box(b, [0, 0.07, -0.03], [0.03, 0.04, 0.11], STEEL),
    box(b, [0, 0.075, -0.085], [0.012, 0.012, 0.004], [1, 0.2, 0.1, 1], { emissive: [1, 0.15, 0.05] }),
    box(b, [0.037, 0.005, -0.06], [0.006, 0.018, 0.26], [...EMBER, 1], { emissive: EMBER.map((v) => v * 0.5) }),
  ],
  shotgun: (b, a) => [
    box(b, [0, 0, -0.02], [0.09, 0.1, 0.32], DARK, { tex: "metal" }),
    box(b, [-0.02, 0.02, -0.38], [0.036, 0.036, 0.44], STEEL),
    box(b, [0.02, 0.02, -0.38], [0.036, 0.036, 0.44], STEEL),
    box(b, [0, -0.04, -0.3 + a.pump * 0.08], [0.075, 0.06, 0.15], [0.35, 0.22, 0.12, 1], { tex: "crate" }),
    box(b, [0, -0.04, 0.24], [0.07, 0.11, 0.18], [0.35, 0.22, 0.12, 1], { tex: "crate" }),
    box(b, [0.047, 0.01, -0.05], [0.006, 0.02, 0.2], [...EMBER, 1], { emissive: EMBER.map((v) => v * 0.5) }),
  ],
  flamer: (b, a) => {
    const pilot = 0.6 + 0.4 * Math.sin(a.now * 25);
    return [
      box(b, [0, 0, -0.05], [0.08, 0.09, 0.36], DARK, { tex: "metal" }),
      box(b, [0, -0.12, 0.02], [0.13, 0.13, 0.24], [0.62, 0.18, 0.08, 1], { tex: "metal" }),
      box(b, [0, 0.01, -0.38], [0.05, 0.05, 0.36], STEEL),
      box(b, [0, 0.01, -0.57], [0.07, 0.07, 0.04], DARK),
      box(b, [0, -0.025, -0.56], [0.02, 0.02, 0.02], [0.4, 0.7, 1, 1], { emissive: [0.3 * pilot, 0.55 * pilot, 1 * pilot] }),
      box(b, [0.07, -0.08, 0.02], [0.005, 0.05, 0.1], [0.1, 0.1, 0.1, 1], { emissive: [0.1, 0.5 * a.fuel, 0.1] }),
    ];
  },
  grenade: (b, a) => [
    box(b, [0, -0.02, -0.08], [0.085, 0.1, 0.085], [0.26, 0.32, 0.2, 1]),
    box(b, [0, -0.02, -0.08], [0.09, 0.02, 0.09], [...EMBER, 1], { emissive: EMBER.map((v) => v * 0.6) }),
    box(b, [0, 0.045, -0.08], [0.03, 0.03, 0.03], STEEL),
    box(b, [0, -0.06, -0.02], [0.1, 0.07, 0.11], GLOVE),
  ],
};

export function viewmodelParts(weapon, anim) {
  const kick = anim.kick ?? 0;
  const reload = anim.reload ?? 0;
  const raise = anim.raise ?? 0;
  const [bx, by] = anim.bob ?? [0, 0];
  const [sx, sy] = anim.sway ?? [0, 0];
  const x = 0.17 + bx + sx;
  const y = -0.17 + by + sy - reload * 0.12 - raise * 0.3;
  const z = -0.46 + kick * 0.07;
  let base = multiply(translation(x, y, z), scaling(0.85, 0.85, 0.85));
  base = multiply(base, rotationY(-0.04 + sx * 0.5));
  base = multiply(base, rotationX(kick * 0.12 - reload * 0.7 - raise * 0.6));
  const parts = (SHAPES[weapon] ?? SHAPES.rifle)(base, { pump: anim.pump ?? 0, now: anim.now ?? 0, fuel: anim.fuel ?? 1 });
  // The sleeve and glove holding it.
  parts.push(box(base, [0.03, -0.09, 0.2], [0.09, 0.09, 0.34], SLEEVE));
  parts.push(box(base, [0.0, -0.07, 0.04], [0.08, 0.07, 0.09], GLOVE));
  return parts;
}
