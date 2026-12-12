// Particles, tracers and the one dynamic light. Purely visual; nothing here affects the match.

export function createFx({ max = 900 } = {}) {
  const particles = [];
  const tracers = [];
  let light = null;
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spread = (s) => (rnd() - 0.5) * 2 * s;

  function add(p) {
    if (particles.length >= max) particles.shift();
    particles.push({ age: 0, drag: 0, gravity: 0, grow: 0, additive: true, ...p });
  }

  function flashLight(pos, color, radius, life) {
    if (light && light.life - light.age > life && light.radius > radius) return;
    light = { pos, color, radius, life, age: 0 };
  }

  const api = {
    particles, tracers,
    muzzle(pos) {
      add({ pos: [...pos], vel: [0, 0, 0], life: 0.05, size: 0.22, color: [1, 0.8, 0.4, 0.9] });
      flashLight(pos, [2.2, 1.5, 0.7], 7, 0.06);
    },
    tracer(from, to, color = [1, 0.85, 0.5, 0.8], width = 0.012) {
      tracers.push({ from: [...from], to: [...to], color, width, life: 0.06, age: 0 });
    },
    sparks(pos, n = 6, color = [1, 0.75, 0.35, 1]) {
      for (let i = 0; i < n; i++) {
        add({ pos: [...pos], vel: [spread(4), rnd() * 4, spread(4)], life: 0.25 + rnd() * 0.2, size: 0.04, color, gravity: 9 });
      }
      add({ pos: [...pos], vel: [0, 0.4, 0], life: 0.5, size: 0.18, grow: 0.6, color: [0.35, 0.33, 0.3, 0.45], additive: false });
    },
    oil(pos) {
      for (let i = 0; i < 5; i++) add({ pos: [...pos], vel: [spread(2.5), rnd() * 2.5, spread(2.5)], life: 0.35, size: 0.06, color: [1, 0.5, 0.1, 1], gravity: 8 });
    },
    flame(from, dir, range = 9) {
      for (let i = 0; i < 3; i++) {
        const speed = 13 + rnd() * 4;
        const d = [dir[0] + spread(0.12), dir[1] + spread(0.12), dir[2] + spread(0.12)];
        add({
          pos: [from[0] + d[0] * 0.6, from[1] + d[1] * 0.6 - 0.1, from[2] + d[2] * 0.6],
          vel: [d[0] * speed, d[1] * speed + 0.6, d[2] * speed], life: range / speed * (0.75 + rnd() * 0.35),
          size: 0.12, grow: 2.4, drag: 1.6, color: [1, 0.55 + rnd() * 0.2, 0.15, 0.55], fade: [0.6, 0.15, 0.05],
        });
      }
      flashLight([from[0] + dir[0] * 3, from[1], from[2] + dir[2] * 3], [2.0, 1.0, 0.35], 9, 0.1);
    },
    burn(pos) {
      add({ pos: [pos[0] + spread(0.3), pos[1] + rnd() * 1.4, pos[2] + spread(0.3)], vel: [0, 1.6, 0], life: 0.4, size: 0.18, grow: 0.5, color: [1, 0.5, 0.12, 0.6] });
    },
    /**
     * A robot coming apart. Not an explosion — a machine losing its argument with
     * gravity: a flash of its own visor light, hot bits off the frame, heavy dark
     * chunks that bounce, a ring of dust pushed out along the floor, and smoke
     * that stands up for a second afterwards.
     */
    wreck(pos, color = [1, 0.6, 0.2]) {
      const base = [pos[0], pos[1] + 1.1, pos[2]];
      flashLight(base, color.map((v) => v * 2.2), 8, 0.22);
      for (let i = 0; i < 16; i++) {
        add({ pos: [...base], vel: [spread(5), rnd() * 5, spread(5)], life: 0.3 + rnd() * 0.25, size: 0.05, color: [color[0], color[1], color[2], 1], gravity: 10 });
      }
      for (let i = 0; i < 9; i++) {
        add({ pos: [base[0] + spread(0.3), base[1] + spread(0.6), base[2] + spread(0.3)], vel: [spread(3.4), 1.5 + rnd() * 3.5, spread(3.4)], life: 1.1 + rnd() * 0.5, size: 0.1 + rnd() * 0.08, color: [0.22, 0.21, 0.2, 1], gravity: 11, drag: 0.4, additive: false });
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        add({ pos: [pos[0], 0.08, pos[2]], vel: [Math.cos(a) * (2.6 + rnd()), 0.5 + rnd() * 0.5, Math.sin(a) * (2.6 + rnd())], life: 0.6 + rnd() * 0.3, size: 0.16, grow: 0.9, drag: 2.2, color: [0.42, 0.39, 0.35, 0.4], additive: false });
      }
      for (let i = 0; i < 6; i++) {
        add({ pos: [base[0] + spread(0.25), base[1] + rnd() * 0.6, base[2] + spread(0.25)], vel: [spread(0.4), 1.1 + rnd(), spread(0.4)], life: 1.3 + rnd() * 0.6, size: 0.34, grow: 0.9, drag: 0.9, color: [0.2, 0.19, 0.18, 0.5], additive: false });
      }
    },
    explosion(pos) {
      for (let i = 0; i < 26; i++) {
        add({ pos: [...pos], vel: [spread(7), rnd() * 6, spread(7)], life: 0.5 + rnd() * 0.3, size: 0.4, grow: 2, drag: 3, color: [1, 0.55 + rnd() * 0.3, 0.15, 0.7] });
      }
      for (let i = 0; i < 14; i++) {
        add({ pos: [pos[0] + spread(1), pos[1] + rnd(), pos[2] + spread(1)], vel: [spread(1.5), 1 + rnd() * 1.5, spread(1.5)], life: 1.6 + rnd(), size: 0.7, grow: 1.4, drag: 0.8, color: [0.22, 0.2, 0.19, 0.55], additive: false });
      }
      for (let i = 0; i < 18; i++) add({ pos: [...pos], vel: [spread(12), rnd() * 9, spread(12)], life: 0.6, size: 0.05, color: [1, 0.85, 0.5, 1], gravity: 12 });
      flashLight(pos, [4, 2.2, 0.8], 14, 0.4);
    },
    update(dt) {
      for (const p of particles) {
        p.age += dt;
        const k = Math.max(0, 1 - p.drag * dt);
        p.vel[0] *= k; p.vel[1] = p.vel[1] * k - p.gravity * dt; p.vel[2] *= k;
        p.pos[0] += p.vel[0] * dt; p.pos[1] += p.vel[1] * dt; p.pos[2] += p.vel[2] * dt;
        if (p.pos[1] < 0.02) { p.pos[1] = 0.02; p.vel[1] *= -0.3; }
        p.size += p.grow * dt;
      }
      for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1);
      for (const t of tracers) t.age += dt;
      for (let i = tracers.length - 1; i >= 0; i--) if (tracers[i].age >= tracers[i].life) tracers.splice(i, 1);
      if (light) { light.age += dt; if (light.age >= light.life) light = null; }
    },
    /** Snapshot for the renderer, with colours faded by age. */
    frame() {
      const ps = particles.map((p) => {
        const t = p.age / p.life;
        const c = p.fade ? [p.color[0] + (p.fade[0] - p.color[0]) * t, p.color[1] + (p.fade[1] - p.color[1]) * t, p.color[2] + (p.fade[2] - p.color[2]) * t] : p.color;
        return { pos: p.pos, size: p.size, additive: p.additive, color: [c[0], c[1], c[2], p.color[3] * (1 - t)] };
      });
      const ts = tracers.map((t) => ({ from: t.from, to: t.to, width: t.width, color: [t.color[0], t.color[1], t.color[2], t.color[3] * (1 - t.age / t.life)] }));
      const l = light ? { pos: light.pos, radius: light.radius, color: light.color.map((v) => v * (1 - light.age / light.life)) } : null;
      return { particles: ps, tracers: ts, light: l };
    },
    clear() { particles.length = 0; tracers.length = 0; light = null; },
  };
  return api;
}
