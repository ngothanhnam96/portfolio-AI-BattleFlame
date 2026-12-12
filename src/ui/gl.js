// Hand-written WebGL renderer: one lit shader (hemisphere + sun + one dynamic point light, fog),
// one particle shader for fire, sparks and tracers. Textures are painted on a canvas at start.

import {
  fpsView, identity, invert, multiply, perspective, rotationX, rotationY, scaling, translation,
} from "../core/math.js";
import { CELL } from "../core/levels.js";
import { createRng } from "../core/rng.js";
import { makeTextures } from "./textures.js";

const LIT_VS = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUv; attribute vec3 aColor;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;
varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vC; varying float vDepth;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz;
  vN = (uModel * vec4(aNormal, 0.0)).xyz;
  vUv = aUv; vC = aColor;
  vec4 v = uView * w;
  vDepth = -v.z;
  gl_Position = uProj * v;
}`;

const LIT_FS = `
precision mediump float;
uniform sampler2D uTex; uniform float uUseTex; uniform vec4 uTint; uniform vec3 uEmissive;
uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uSun; uniform vec3 uSunColor;
uniform vec3 uSky; uniform vec3 uGround; uniform float uAO;
uniform vec3 uPointPos; uniform vec3 uPointColor; uniform float uPointRadius;
uniform vec3 uEye;
varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vC; varying float vDepth;
void main() {
  vec3 n = normalize(vN);
  vec3 base = vC * uTint.rgb;
  if (uUseTex > 0.5) base *= texture2D(uTex, vUv).rgb;
  float sun = max(dot(n, uSun), 0.0);
  vec3 light = mix(uGround, uSky, n.y * 0.5 + 0.5) + uSunColor * sun;
  vec3 d = uPointPos - vW;
  float dl = max(length(d), 0.001);
  light += uPointColor * (max(dot(n, d / dl), 0.0) * 0.7 + 0.3) * pow(clamp(1.0 - dl / uPointRadius, 0.0, 1.0), 2.0);
  float ao = mix(1.0, mix(0.55, 1.0, clamp(vW.y / 1.4, 0.0, 1.0)), uAO);
  vec3 col = base * light * ao + uEmissive;
  // a broad sheen along the sun, so metal and pipes are not flat matte
  vec3 v = normalize(uEye - vW);
  float spec = pow(max(dot(normalize(uSun + v), n), 0.0), 26.0);
  col += uSunColor * spec * 0.3 * sun;
  float f = clamp((vDepth - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
  f = pow(f, 1.4);
  // the haze lies on the ground: what stands above it keeps more of its colour
  f *= mix(1.0, 0.34, clamp((vW.y - 2.0) / 12.0, 0.0, 1.0));
  gl_FragColor = vec4(mix(col, uFog, f * f * (3.0 - 2.0 * f)), uTint.a);
}`;

// The sky: one triangle over the whole screen, shaded by the direction each
// pixel looks in. No geometry, no texture — a gradient from haze at the horizon
// to open sky overhead, with the sun burning through where you look at it.
const SKY_VS = `
attribute vec2 aPos;
varying vec2 vP;
void main() { vP = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }`;

const SKY_FS = `
precision mediump float;
uniform vec3 uFwd; uniform vec3 uRight; uniform vec3 uUp;
uniform vec2 uTan;
uniform vec3 uSky; uniform vec3 uFog; uniform vec3 uSunColor; uniform vec3 uSun;
varying vec2 vP;
void main() {
  vec3 dir = normalize(uFwd + uRight * (vP.x * uTan.x) + uUp * (vP.y * uTan.y));
  float up = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uFog, uSky, pow(up, 0.55));
  float s = max(dot(dir, uSun), 0.0);
  col += uSunColor * (pow(s, 220.0) * 0.9 + pow(s, 8.0) * 0.16);
  gl_FragColor = vec4(col, 1.0);
}`;

const FX_VS = `
attribute vec3 aPos; attribute vec4 aColor; attribute vec2 aUv;
uniform mat4 uProj; uniform mat4 uView;
varying vec4 vC; varying vec2 vUv;
void main() { vC = aColor; vUv = aUv; gl_Position = uProj * uView * vec4(aPos, 1.0); }`;

const FX_FS = `
precision mediump float;
uniform float uSoft;
varying vec4 vC; varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float a = mix(1.0, smoothstep(1.0, 0.0, length(p)), uSoft);
  gl_FragColor = vec4(vC.rgb, vC.a * a);
}`;

function compile(gl, vs, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const loc = { prog };
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(prog, i); loc[u.name] = gl.getUniformLocation(prog, u.name); }
  const m = gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < m; i++) { const a = gl.getActiveAttrib(prog, i); loc[a.name] = gl.getAttribLocation(prog, a.name); }
  return loc;
}

// ---- mesh building ---------------------------------------------------------------------

/** Collects interleaved vertices: pos3 normal3 uv2 color3. */
export class MeshBuilder {
  constructor() { this.v = []; this.i = []; }
  get count() { return this.v.length / 11; }
  /** A quad from four corners (counter-clockwise seen from the front). */
  quad(a, b, c, d, n, uvs, color) {
    const base = this.count;
    for (let k = 0; k < 4; k++) {
      const p = [a, b, c, d][k];
      this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uvs[k][0], uvs[k][1], color[0], color[1], color[2]);
    }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** Axis-aligned box. uvScale maps world units to texture repeats. skip: {px,nx,pz,nz,py,ny}. */
  box(min, max, color, { uvScale = 0.5, skip = {} } = {}) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const s = uvScale;
    if (!skip.py) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s], [x0 * s, z0 * s]], color);
    if (!skip.ny) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], color);
    if (!skip.pz) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[x0 * s, y0 * s], [x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s]], color);
    if (!skip.nz) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[x1 * s, y0 * s], [x0 * s, y0 * s], [x0 * s, y1 * s], [x1 * s, y1 * s]], color);
    if (!skip.px) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[z1 * s, y0 * s], [z0 * s, y0 * s], [z0 * s, y1 * s], [z1 * s, y1 * s]], color);
    if (!skip.nx) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[z0 * s, y0 * s], [z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s]], color);
  }
  /** Vertical n-sided prism (tanks, poles), centred on (cx, cz). */
  prism(cx, cz, r, y0, y1, sides, color, uvScale = 0.25) {
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
      const am = (a0 + a1) / 2;
      const n = [Math.cos(am), 0, Math.sin(am)];
      const u0 = (k / sides) * r * 6 * uvScale, u1 = ((k + 1) / sides) * r * 6 * uvScale;
      this.quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], n, [[u1, y0 * uvScale], [u0, y0 * uvScale], [u0, y1 * uvScale], [u1, y1 * uvScale]], color);
      this.quad([cx, y1, cz], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], [cx, y1, cz], [0, 1, 0], [[0.5, 0.5], [1, 0], [0, 0], [0.5, 0.5]], color);
    }
  }
  /** Flat ring on the ground. */
  ring(cx, cz, r0, r1, y, segs, color) {
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad([cx + c0 * r1, y, cz + s0 * r1], [cx + c0 * r0, y, cz + s0 * r0], [cx + c1 * r0, y, cz + s1 * r0], [cx + c1 * r1, y, cz + s1 * r1], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]], color);
    }
  }
}

function upload(gl, builder) {
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.v), gl.STATIC_DRAW);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  const big = builder.count > 65535;
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(builder.i) : new Uint16Array(builder.i), gl.STATIC_DRAW);
  return { vbo, ibo, n: builder.i.length, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

/** Build the static meshes of an arena, grouped by texture. Exported for tests. */
export function buildLevelGeometry(level) {
  const pal = level.def.palette;
  const groups = { concrete: new MeshBuilder(), metal: new MeshBuilder(), crate: new MeshBuilder(), floor: new MeshBuilder() };
  const rng = createRng(level.w * 131 + level.h);
  const W = level.w * CELL, H = level.h * CELL;
  // Floor, slightly larger than the arena.
  groups.floor.quad([0, 0, H], [W, 0, H], [W, 0, 0], [0, 0, 0], [0, 1, 0], [[0, H / 4], [W / 4, H / 4], [W / 4, 0], [0, 0]], pal.floor);
  const CONTAINER = [[0.72, 0.26, 0.18], [0.16, 0.38, 0.52], [0.62, 0.52, 0.18], [0.26, 0.46, 0.30], [0.55, 0.55, 0.55]];
  for (const s of level.solids) {
    const { cx, cz } = s;
    const top = s.max[1];
    const nb = (dx, dz) => level.heightAt(cx + dx, cz + dz);
    const skip = { ny: true, px: nb(1, 0) >= top, nx: nb(-1, 0) >= top, pz: nb(0, 1) >= top, nz: nb(0, -1) >= top };
    const shade = 0.9 + rng.next() * 0.2;
    if (s.kind === "#") {
      const c = pal.wall.map((v) => v * shade);
      groups.concrete.box(s.min, s.max, c, { uvScale: 0.25, skip });
    } else if (s.kind === "C") {
      const c = CONTAINER[(cx * 7 + cz * 3) % CONTAINER.length].map((v) => v * shade);
      groups.metal.box(s.min, s.max, c, { uvScale: 0.5, skip });
    } else {
      const inset = 0.08;
      groups.crate.box([s.min[0] + inset, 0, s.min[2] + inset], [s.max[0] - inset, top, s.max[2] - inset], [0.95 * shade, 0.85 * shade, 0.7 * shade], { uvScale: 0.5 });
    }
  }
  decorate(level, groups, rng);
  return groups;
}

/** Distant scenery outside the walls, by arena. */
function decorate(level, groups, rng) {
  const W = level.w * CELL, H = level.h * CELL;
  const around = (n, margin, cb) => {
    for (let k = 0; k < n; k++) {
      const side = k % 4;
      const t = rng.next();
      const off = margin + rng.next() * 18;
      const x = side === 0 ? t * W : side === 1 ? W + off : side === 2 ? t * W : -off;
      const z = side === 0 ? -off : side === 1 ? t * H : side === 2 ? H + off : t * H;
      cb(x, z);
    }
  };
  const id = level.id;
  if (id === "refinery") {
    around(14, 8, (x, z) => groups.metal.prism(x, z, 3 + rng.next() * 3, 0, 6 + rng.next() * 8, 12, [0.7, 0.68, 0.64]));
    around(6, 14, (x, z) => groups.concrete.prism(x, z, 1, 0, 22 + rng.next() * 10, 8, [0.5, 0.45, 0.42]));
  } else if (id === "harbour") {
    around(18, 6, (x, z) => groups.metal.box([x - 3, 0, z - 1.2], [x + 3, 2.4 * (1 + Math.floor(rng.next() * 3)), z + 1.2], [0.4 + rng.next() * 0.4, 0.3, 0.25]));
    around(4, 20, (x, z) => {
      groups.metal.box([x - 0.6, 0, z - 0.6], [x + 0.6, 24, z + 0.6], [0.75, 0.55, 0.2]);
      groups.metal.box([x - 12, 22, z - 0.7], [x + 6, 23.4, z + 0.7], [0.75, 0.55, 0.2]);
    });
  } else {
    around(16, 10, (x, z) => groups.concrete.box([x - 6, 0, z - 6], [x + 6, 3 + rng.next() * 7, z + 6], [0.55, 0.5, 0.38]));
  }
}

/**
 * The FOV setting is horizontal (as most shooters use). Landscape screens get the vertical angle
 * that gives it; portrait phones keep it as the vertical angle so the view does not get too tall.
 */
export function verticalFov(horizontalDeg, aspect) {
  const h = (horizontalDeg * Math.PI) / 180;
  if (aspect < 1) return Math.min(h, (100 * Math.PI) / 180);
  return 2 * Math.atan(Math.tan(h / 2) / aspect);
}

// ---- renderer --------------------------------------------------------------------------

export function createRenderer(canvas, { quality = "high" } = {}) {
  const gl = canvas.getContext("webgl", { antialias: quality === "high", alpha: false, powerPreference: "high-performance" })
    || canvas.getContext("experimental-webgl");
  if (!gl) return null;
  gl.getExtension("OES_element_index_uint");
  const lit = compile(gl, LIT_VS, LIT_FS);
  const fx = compile(gl, FX_VS, FX_FS);
  const sky = compile(gl, SKY_VS, SKY_FS);
  const skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const tex = makeTextures(gl);

  const cube = new MeshBuilder();
  cube.box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], [1, 1, 1], { uvScale: 1 });
  const cubeMesh = upload(gl, cube);
  const ringB = new MeshBuilder();
  ringB.ring(0, 0, 0.88, 1, 0.03, 48, [1, 1, 1]);
  const ringMesh = upload(gl, ringB);
  const disc = new MeshBuilder();
  disc.prism(0, 0, 1, 0, 1, 24, [1, 1, 1], 1);
  const discMesh = upload(gl, disc);
  const fxBuf = gl.createBuffer();

  let levelMeshes = null;
  let palette = null;
  let fogRange = [20, 80];
  const state = { scale: quality === "low" ? 0.6 : 1 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, quality === "low" ? 1 : 1.5) * state.scale;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
  }

  function setLevel(level) {
    const groups = buildLevelGeometry(level);
    levelMeshes = Object.entries(groups).map(([name, b]) => ({ name, mesh: upload(gl, b) }));
    palette = level.def.palette;
    fogRange = level.def.fog;
  }

  // Each program enables exactly the attribute slots it reads; a slot left enabled from the
  // other program would point at a too-short buffer and make the draw call fail.
  const maxAttribs = gl.getParameter(gl.MAX_VERTEX_ATTRIBS);
  function onlyAttribs(locs) {
    for (let i = 0; i < Math.min(maxAttribs, 8); i++) {
      if (locs.includes(i)) gl.enableVertexAttribArray(i); else gl.disableVertexAttribArray(i);
    }
  }

  function bindLit(mesh) {
    onlyAttribs([lit.aPos, lit.aNormal, lit.aUv, lit.aColor]);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    const stride = 44;
    const attr = (loc, size, off) => { if (loc < 0 || loc === undefined) return; gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); };
    attr(lit.aPos, 3, 0); attr(lit.aNormal, 3, 12); attr(lit.aUv, 2, 24); attr(lit.aColor, 3, 32);
  }

  function draw(mesh, model, { tint = [1, 1, 1, 1], emissive = [0, 0, 0], texture = null, ao = 0 } = {}) {
    gl.uniformMatrix4fv(lit.uModel, false, model);
    gl.uniform4fv(lit.uTint, tint);
    gl.uniform3fv(lit.uEmissive, emissive);
    gl.uniform1f(lit.uAO, ao);
    if (texture) { gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1f(lit.uUseTex, 1); } else gl.uniform1f(lit.uUseTex, 0);
    bindLit(mesh);
    gl.drawElements(gl.TRIANGLES, mesh.n, mesh.type, 0);
  }

  const boxModel = (base, x, y, z, sx, sy, sz) => multiply(base, multiply(translation(x, y, z), scaling(sx, sy, sz)));

  /** Draw one robot. a = actor, look = { hurtAt, team colours }. */
  function drawRobot(a, now, hurtAt) {
    const sc = a.standHeight / 1.8;
    const w = a.radius / 0.4;
    let base = multiply(translation(a.pos[0], a.pos[1], a.pos[2]), rotationY(a.yaw));
    if (!a.alive) {
      const k = Math.min(1, (now - a.diedAt) * 2.2);
      base = multiply(base, multiply(translation(0, -0.15 * k, 0), rotationX(-k * 1.45)));
    }
    const crouch = a.crouched ? 0.65 : 1;
    base = multiply(base, scaling(w, sc * crouch, w));
    const enemy = a.team === "B";
    const bodyCol = a.type === "brute" ? [0.32, 0.30, 0.30] : a.type === "scout" ? [0.52, 0.50, 0.46] : [0.42, 0.40, 0.38];
    const teamCol = enemy ? [1.0, 0.42, 0.12] : [0.2, 0.85, 0.9];
    const flash = now - hurtAt < 0.08 ? [0.9, 0.9, 0.9] : [0, 0, 0];
    const burning = a.burn && a.burn.until > now ? [0.6 + 0.3 * Math.sin(now * 40), 0.25, 0.05] : [0, 0, 0];
    const em = [flash[0] + burning[0], flash[1] + burning[1], flash[2] + burning[2]];
    const swing = a.alive ? Math.sin(a.walkPhase) * Math.min(1, Math.hypot(a.vel[0], a.vel[2]) / 2) * 0.6 : 0;
    const metal = tex.metal;
    for (const side of [-1, 1]) {
      const leg = multiply(base, multiply(translation(side * 0.14, 0.8, 0), rotationX(swing * side)));
      draw(cubeMesh, boxModel(leg, 0, -0.4, 0, 0.17, 0.8, 0.2), { tint: [...bodyCol, 1], emissive: em, texture: metal });
    }
    draw(cubeMesh, boxModel(base, 0, 1.18, 0, 0.62, 0.72, 0.38), { tint: [...bodyCol, 1], emissive: em, texture: metal });
    draw(cubeMesh, boxModel(base, 0, 1.2, -0.2, 0.3, 0.3, 0.04), { tint: [...teamCol, 1], emissive: teamCol.map((v) => v * 0.6) });
    draw(cubeMesh, boxModel(base, 0, 1.72, 0, 0.36, 0.32, 0.34), { tint: [...bodyCol, 1], emissive: em, texture: metal });
    draw(cubeMesh, boxModel(base, 0, 1.74, -0.17, 0.28, 0.08, 0.03), { tint: [...teamCol, 1], emissive: a.alive ? teamCol : [0, 0, 0] });
    // Arm and gun, pitched toward the aim.
    const arm = multiply(base, multiply(translation(0.3, 1.38, -0.05), rotationX(a.pitch ?? 0)));
    draw(cubeMesh, boxModel(arm, 0, -0.05, -0.28, 0.14, 0.14, 0.62), { tint: [0.16, 0.16, 0.17, 1], emissive: em });
    if (a.type === "brute") draw(cubeMesh, boxModel(arm, 0, 0.02, -0.5, 0.24, 0.24, 0.5), { tint: [0.2, 0.18, 0.17, 1], emissive: em });
    draw(cubeMesh, boxModel(multiply(base, translation(-0.3, 1.32, 0)), 0, -0.1, 0, 0.13, 0.5, 0.15), { tint: [...bodyCol, 1], emissive: em, texture: metal });
  }

  const fxData = [];
  /** Queue a camera-facing soft sprite. */
  function sprite(p, size, color, right, up) {
    const r = [right[0] * size, right[1] * size, right[2] * size];
    const u = [up[0] * size, up[1] * size, up[2] * size];
    const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, -1, 0, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    for (const [a, b, uu, vv] of corners) {
      fxData.push(p[0] + r[0] * a + u[0] * b, p[1] + r[1] * a + u[1] * b, p[2] + r[2] * a + u[2] * b, color[0], color[1], color[2], color[3], uu, vv);
    }
  }
  /** Queue a thin line (tracer) facing the camera. */
  function beam(a, b, width, color, eye) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const m = [(a[0] + b[0]) / 2 - eye[0], (a[1] + b[1]) / 2 - eye[1], (a[2] + b[2]) / 2 - eye[2]];
    let s = [d[1] * m[2] - d[2] * m[1], d[2] * m[0] - d[0] * m[2], d[0] * m[1] - d[1] * m[0]];
    const l = Math.hypot(...s) || 1;
    s = s.map((v) => (v / l) * width);
    const q = [[a, -1, 0], [b, -1, 1], [b, 1, 1], [a, -1, 0], [b, 1, 1], [a, 1, 0]];
    for (const [p, k, v] of q) fxData.push(p[0] + s[0] * k, p[1] + s[1] * k, p[2] + s[2] * k, color[0], color[1], color[2], color[3], 0.5, 0.5);
  }

  function flushFx(view, proj, additive, soft) {
    if (!fxData.length) return;
    gl.useProgram(fx.prog);
    gl.uniformMatrix4fv(fx.uProj, false, proj);
    gl.uniformMatrix4fv(fx.uView, false, view);
    gl.uniform1f(fx.uSoft, soft ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fxData), gl.DYNAMIC_DRAW);
    const stride = 36;
    onlyAttribs([fx.aPos, fx.aColor, fx.aUv]);
    gl.vertexAttribPointer(fx.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(fx.aColor, 4, gl.FLOAT, false, stride, 12);
    gl.vertexAttribPointer(fx.aUv, 2, gl.FLOAT, false, stride, 28);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, fxData.length / 9);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    fxData.length = 0;
  }

  /** The sky, behind everything: one triangle, no depth write. */
  function drawSky(fwd, right, up, tan, sun) {
    gl.useProgram(sky.prog);
    gl.uniform3fv(sky.uFwd, fwd);
    gl.uniform3fv(sky.uRight, right);
    gl.uniform3fv(sky.uUp, up);
    gl.uniform2fv(sky.uTan, tan);
    gl.uniform3fv(sky.uSky, palette.sky);
    gl.uniform3fv(sky.uFog, palette.fog);
    gl.uniform3fv(sky.uSunColor, palette.sun);
    gl.uniform3fv(sky.uSun, sun);
    onlyAttribs([sky.aPos]);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.vertexAttribPointer(sky.aPos, 2, gl.FLOAT, false, 8, 0);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  function setLitFrame(view, proj, light, sun, eye = [0, 0, 0]) {
    gl.useProgram(lit.prog);
    gl.uniformMatrix4fv(lit.uProj, false, proj);
    gl.uniformMatrix4fv(lit.uView, false, view);
    gl.uniform3fv(lit.uFog, palette.fog);
    gl.uniform2fv(lit.uFogRange, fogRange);
    gl.uniform3fv(lit.uSun, sun);
    gl.uniform3fv(lit.uSunColor, palette.sun.map((v) => v * 0.75));
    gl.uniform3fv(lit.uSky, palette.sky.map((v) => v * 0.75));
    gl.uniform3fv(lit.uGround, palette.floor.map((v) => v * 0.35));
    gl.uniform3fv(lit.uPointPos, light.pos);
    gl.uniform3fv(lit.uPointColor, light.color);
    gl.uniform1f(lit.uPointRadius, light.radius);
    gl.uniform3fv(lit.uEye, eye);
    gl.uniform1i(lit.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Draw a frame.
   * frame = { game, eye, yaw, pitch, fov, now, particles, tracers, light, viewmodel, hurt (Map id→time) }
   */
  function render(frame) {
    resize();
    const { game, eye, yaw, pitch, fov, now } = frame;
    const aspect = canvas.width / canvas.height;
    const proj = perspective(verticalFov(fov, aspect), aspect, 0.05, 260);
    const view = fpsView(eye, yaw, pitch);
    const inv = invert(view);
    const right = [inv[0], inv[1], inv[2]];
    const up = [inv[4], inv[5], inv[6]];

    gl.clearColor(palette.fog[0], palette.fog[1], palette.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    const sun = [0.45, 0.8, 0.35].map((v, _, a) => v / Math.hypot(...a));
    const light = frame.light ?? { pos: [0, -100, 0], color: [0, 0, 0], radius: 1 };
    const fwd = [-inv[8], -inv[9], -inv[10]];
    const tanY = Math.tan(verticalFov(fov, aspect) / 2);
    drawSky(fwd, right, up, [tanY * aspect, tanY], sun);
    setLitFrame(view, proj, light, sun, eye);
    const I = identity();
    for (const { name, mesh } of levelMeshes) draw(mesh, I, { texture: tex[name], ao: name === "floor" ? 0 : 1 });

    // Capture points: ring and flag pole coloured by owner.
    for (const pt of game.points) {
      const col = pt.owner === "A" ? [0.2, 0.85, 0.95] : pt.owner === "B" ? [1, 0.45, 0.12] : [0.9, 0.9, 0.85];
      draw(ringMesh, multiply(translation(pt.pos[0], 0, pt.pos[2]), scaling(3.6, 1, 3.6)), { tint: [...col, 1], emissive: col.map((v) => v * 0.6) });
      draw(cubeMesh, boxModel(I, pt.pos[0], 2, pt.pos[2], 0.12, 4, 0.12), { tint: [0.3, 0.3, 0.32, 1] });
      const wave = Math.sin(now * 3 + pt.id) * 0.05;
      const flagH = 2.6 + Math.abs(pt.progress) * 1.2;
      draw(cubeMesh, boxModel(multiply(translation(pt.pos[0], flagH, pt.pos[2]), rotationY(wave)), 0.55, 0, 0, 1.0, 0.6, 0.04), { tint: [...col, 1], emissive: col.map((v) => v * 0.35) });
    }
    // Pickups.
    for (const k of game.pickups) {
      if (now < k.readyAt) continue;
      const m = multiply(translation(k.pos[0], 0.55 + Math.sin(now * 2.5) * 0.1, k.pos[2]), rotationY(now * 1.5));
      if (k.kind === "health") {
        draw(cubeMesh, boxModel(m, 0, 0, 0, 0.55, 0.4, 0.55), { tint: [0.95, 0.95, 0.92, 1], emissive: [0.15, 0.15, 0.15] });
        draw(cubeMesh, boxModel(m, 0, 0, 0, 0.56, 0.12, 0.38), { tint: [0.85, 0.1, 0.1, 1], emissive: [0.3, 0, 0] });
        draw(cubeMesh, boxModel(m, 0, 0, 0, 0.38, 0.12, 0.56), { tint: [0.85, 0.1, 0.1, 1], emissive: [0.3, 0, 0] });
      } else {
        draw(cubeMesh, boxModel(m, 0, 0, 0, 0.7, 0.4, 0.45), { tint: [0.35, 0.42, 0.22, 1], texture: tex.crate });
        draw(cubeMesh, boxModel(m, 0, 0.21, 0, 0.5, 0.03, 0.2), { tint: [1, 0.8, 0.2, 1], emissive: [0.6, 0.45, 0.1] });
      }
    }
    // Bots.
    for (const b of game.bots) drawRobot(b, now, frame.hurt?.get(b.id) ?? -1);
    // Grenades.
    for (const g of game.grenades) {
      const blink = Math.sin(now * 30) > 0 ? [0.9, 0.2, 0.05] : [0, 0, 0];
      draw(cubeMesh, boxModel(I, g.pos[0], g.pos[1] + 0.12, g.pos[2], 0.2, 0.24, 0.2), { tint: [0.25, 0.28, 0.2, 1], emissive: blink });
    }
    // Translucent capture beams.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    for (const pt of game.points) {
      const col = pt.owner === "A" ? [0.2, 0.8, 1] : pt.owner === "B" ? [1, 0.4, 0.1] : [0.9, 0.9, 0.8];
      const contested = pt.countA > 0 && pt.countB > 0;
      const a = contested ? 0.12 + 0.08 * Math.sin(now * 10) : 0.07;
      draw(discMesh, multiply(translation(pt.pos[0], 0, pt.pos[2]), scaling(3.6, 7, 3.6)), { tint: [...col, a], emissive: col.map((v) => v * 0.5) });
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    // Particles: smoke (alpha), then fire/sparks/tracers (additive).
    for (const p of frame.particles) if (!p.additive) sprite(p.pos, p.size, p.color, right, up);
    flushFx(view, proj, false, true);
    for (const p of frame.particles) if (p.additive) sprite(p.pos, p.size, p.color, right, up);
    flushFx(view, proj, true, true);
    for (const t of frame.tracers) beam(t.from, t.to, t.width, t.color, eye);
    flushFx(view, proj, true, false);

    // First-person weapon, drawn last on a cleared depth buffer.
    if (frame.viewmodel) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // The weapon keeps a fixed horizontal angle so it stays in the corner on any screen shape.
      const vproj = perspective(2 * Math.atan(Math.tan((31 * Math.PI) / 180) / Math.min(aspect, 16 / 9)), aspect, 0.01, 10);
      const camSun = [
        view[0] * sun[0] + view[4] * sun[1] + view[8] * sun[2],
        view[1] * sun[0] + view[5] * sun[1] + view[9] * sun[2],
        view[2] * sun[0] + view[6] * sun[1] + view[10] * sun[2],
      ];
      setLitFrame(identity(), vproj, { pos: [0.2, -0.1, -1.0], color: frame.viewmodel.flash ? [1.6, 1.0, 0.4] : [0, 0, 0], radius: 2 }, camSun, [0, 0, 0]);
      gl.uniform2fv(lit.uFogRange, [100, 200]);
      for (const part of frame.viewmodel.parts) draw(cubeMesh, part.model, { tint: part.tint, emissive: part.emissive ?? [0, 0, 0], texture: part.tex ? tex[part.tex] : null });
    }
  }

  return { gl, render, setLevel, resize, state, canvas };
}
