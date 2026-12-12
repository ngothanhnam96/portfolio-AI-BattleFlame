// Synthesised sound with WebAudio: gunshots from filtered noise and a low thump, a looping
// roar for the flamer, explosions, UI ticks. Nothing is loaded from files.

let ctx = null;
let master = null;
let noise = null;
let volume = 0.7;
let flameNode = null;

function ensure() {
  if (ctx) return ctx.state === "running";
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

export function unlock() {
  ensure();
  if (ctx && ctx.state === "suspended") ctx.resume();
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

const ready = () => ctx && ctx.state === "running";

function burst({ dur = 0.15, gain = 0.5, freq = 1200, q = 0.8, type = "lowpass", at = 0, decay = 0.08, pan = 0 }) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  let node = src.connect(f).connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  node.connect(master);
  src.start(t, Math.random() * 1.2, dur + 0.05);
}

function tone({ f0 = 440, f1 = f0, dur = 0.1, gain = 0.2, type = "sine", at = 0 }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const falloff = (distance) => Math.max(0.05, 1 / (1 + (distance ?? 0) / 12));

export const sfx = {
  shot(weapon, { distance = 0, player = false, pan = 0 } = {}) {
    if (!ready()) return;
    const k = player ? 1 : falloff(distance) * 0.7;
    if (weapon === "shotgun") {
      burst({ dur: 0.35, gain: 0.9 * k, freq: 900, pan });
      tone({ f0: 120, f1: 40, dur: 0.25, gain: 0.6 * k, type: "triangle" });
    } else if (weapon === "brute") {
      burst({ dur: 0.3, gain: 0.7 * k, freq: 600, pan });
      tone({ f0: 90, f1: 35, dur: 0.25, gain: 0.5 * k });
    } else {
      burst({ dur: player ? 0.12 : 0.1, gain: 0.6 * k, freq: player ? 2600 : 1800, pan });
      tone({ f0: 160, f1: 50, dur: 0.09, gain: 0.35 * k, type: "triangle" });
    }
  },
  flame(on) {
    if (!ready()) return;
    if (on && !flameNode) {
      const src = ctx.createBufferSource();
      src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + 0.08);
      src.connect(f).connect(g).connect(master);
      src.start();
      flameNode = { src, g };
    } else if (!on && flameNode) {
      const { src, g } = flameNode;
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      src.stop(ctx.currentTime + 0.25);
      flameNode = null;
    }
  },
  explosion(distance = 0) {
    if (!ready()) return;
    const k = falloff(distance * 0.6);
    burst({ dur: 1.1, gain: 1.0 * k, freq: 500, q: 0.5 });
    tone({ f0: 80, f1: 25, dur: 0.8, gain: 0.8 * k, type: "sine" });
  },
  hit(head) {
    if (!ready()) return;
    tone({ f0: head ? 1800 : 1200, dur: 0.05, gain: 0.18, type: "square" });
  },
  kill() {
    if (!ready()) return;
    tone({ f0: 900, f1: 1400, dur: 0.12, gain: 0.15, type: "triangle" });
    tone({ f0: 1400, f1: 1800, dur: 0.12, gain: 0.12, type: "triangle", at: 0.08 });
  },
  hurt() {
    if (!ready()) return;
    tone({ f0: 180, f1: 90, dur: 0.15, gain: 0.25, type: "sawtooth" });
  },
  reload() {
    if (!ready()) return;
    burst({ dur: 0.05, gain: 0.25, freq: 3000, type: "bandpass", q: 4 });
    burst({ dur: 0.05, gain: 0.3, freq: 2200, type: "bandpass", q: 4, at: 0.35 });
  },
  dry() {
    if (!ready()) return;
    burst({ dur: 0.03, gain: 0.2, freq: 4000, type: "bandpass", q: 6 });
  },
  bounce() {
    if (!ready()) return;
    tone({ f0: 600, f1: 400, dur: 0.05, gain: 0.08, type: "square" });
  },
  pickup() {
    if (!ready()) return;
    tone({ f0: 520, f1: 780, dur: 0.12, gain: 0.15, type: "triangle" });
  },
  capture(good) {
    if (!ready()) return;
    const notes = good ? [523, 659, 784] : [392, 330, 262];
    notes.forEach((f, i) => tone({ f0: f, dur: 0.18, gain: 0.15, type: "triangle", at: i * 0.1 }));
  },
  horn() {
    if (!ready()) return;
    tone({ f0: 110, f1: 112, dur: 0.9, gain: 0.25, type: "sawtooth" });
    tone({ f0: 165, f1: 166, dur: 0.9, gain: 0.15, type: "sawtooth" });
  },
  star(n = 0) {
    if (!ready()) return;
    const f = 659 * 2 ** (Math.min(3, n) * 2 / 12);
    tone({ f0: f, f1: f * 1.5, dur: 0.5, gain: 0.16, type: "triangle" });
    tone({ f0: f * 2, dur: 0.3, gain: 0.07, type: "sine", at: 0.02 });
  },
  tally() {
    if (!ready()) return;
    tone({ f0: 880, dur: 0.03, gain: 0.05, type: "square" });
  },
  ui() {
    if (!ready()) return;
    tone({ f0: 700, dur: 0.04, gain: 0.08, type: "square" });
  },
};
