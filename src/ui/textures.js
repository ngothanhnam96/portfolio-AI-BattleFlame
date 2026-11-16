// Procedural textures, painted on a 2D canvas at start-up and uploaded with mipmaps.
// No image files: concrete panels, ribbed container steel, wooden crates and cracked asphalt.

import { createRng } from "../core/rng.js";

const SIZE = 128;

function canvas2d() {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  return [c, c.getContext("2d")];
}

function speckle(ctx, rng, n, lo, hi, alpha = 0.18) {
  for (let i = 0; i < n; i++) {
    const v = Math.floor(lo + rng.next() * (hi - lo));
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    const s = 1 + rng.next() * 2.5;
    ctx.fillRect(rng.next() * SIZE, rng.next() * SIZE, s, s);
  }
}

function concrete(rng) {
  const [c, ctx] = canvas2d();
  ctx.fillStyle = "#c9c4bd";
  ctx.fillRect(0, 0, SIZE, SIZE);
  speckle(ctx, rng, 2200, 120, 240);
  // Panel seams and a stain running down from each.
  ctx.fillStyle = "rgba(60,55,50,0.45)";
  ctx.fillRect(0, 0, SIZE, 2);
  ctx.fillRect(0, 0, 2, SIZE);
  ctx.fillRect(SIZE / 2, 0, 1, SIZE);
  for (let i = 0; i < 5; i++) {
    const x = rng.next() * SIZE;
    const g = ctx.createLinearGradient(0, 0, 0, SIZE);
    g.addColorStop(0, "rgba(70,60,50,0.0)");
    g.addColorStop(1, "rgba(70,60,50,0.22)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 3 + rng.next() * 8, SIZE);
  }
  // A few bolt holes.
  ctx.fillStyle = "rgba(40,36,32,0.6)";
  for (const [x, y] of [[10, 10], [SIZE - 12, 10], [10, SIZE - 12], [SIZE - 12, SIZE - 12]]) ctx.fillRect(x, y, 3, 3);
  return c;
}

function metal(rng) {
  const [c, ctx] = canvas2d();
  ctx.fillStyle = "#d8d8d8";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let x = 0; x < SIZE; x += 8) {
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(x, 0, 2, SIZE);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(x + 5, 0, 3, SIZE);
  }
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(0, 0, SIZE, 4);
  ctx.fillRect(0, SIZE - 4, SIZE, 4);
  // Rust blooms.
  for (let i = 0; i < 18; i++) {
    const x = rng.next() * SIZE, y = rng.next() * SIZE, r = 2 + rng.next() * 9;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(120,60,25,0.5)");
    g.addColorStop(1, "rgba(120,60,25,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, rng, 600, 90, 200, 0.12);
  return c;
}

function crate(rng) {
  const [c, ctx] = canvas2d();
  ctx.fillStyle = "#b08850";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y += 21) {
    ctx.fillStyle = `rgba(${90 + rng.next() * 40},${60 + rng.next() * 25},30,0.35)`;
    ctx.fillRect(0, y, SIZE, 20);
    ctx.fillStyle = "rgba(40,25,10,0.55)";
    ctx.fillRect(0, y + 20, SIZE, 1);
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = "rgba(70,45,20,0.25)";
      ctx.fillRect(rng.next() * SIZE, y + rng.next() * 18, 10 + rng.next() * 30, 1);
    }
  }
  // Frame and diagonal brace.
  ctx.strokeStyle = "#6e4f28";
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, SIZE - 12, SIZE - 12);
  ctx.beginPath();
  ctx.moveTo(10, SIZE - 10);
  ctx.lineTo(SIZE - 10, 10);
  ctx.stroke();
  ctx.fillStyle = "rgba(20,20,20,0.7)";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("BF-07", 38, 72);
  return c;
}

function floor(rng) {
  const [c, ctx] = canvas2d();
  ctx.fillStyle = "#9a948c";
  ctx.fillRect(0, 0, SIZE, SIZE);
  speckle(ctx, rng, 3000, 70, 200, 0.2);
  ctx.strokeStyle = "rgba(40,36,30,0.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    let x = rng.next() * SIZE, y = rng.next() * SIZE;
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rng.next() - 0.5) * 24; y += (rng.next() - 0.5) * 24;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(50,45,40,0.35)";
  ctx.fillRect(0, 0, SIZE, 1);
  ctx.fillRect(0, 0, 1, SIZE);
  // Faded hazard paint on one tile edge.
  for (let x = 0; x < SIZE; x += 16) {
    ctx.fillStyle = "rgba(220,170,40,0.25)";
    ctx.beginPath();
    ctx.moveTo(x, SIZE - 8); ctx.lineTo(x + 8, SIZE - 8); ctx.lineTo(x + 16, SIZE); ctx.lineTo(x + 8, SIZE);
    ctx.fill();
  }
  return c;
}

export function makeTextures(gl) {
  const rng = createRng(2077);
  const out = {};
  for (const [name, paint] of Object.entries({ concrete, metal, crate, floor })) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint(rng));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    out[name] = t;
  }
  return out;
}
