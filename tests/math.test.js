import test from "node:test";
import assert from "node:assert/strict";
import {
  angleDiff, cross, dirFromAngles, dot, fpsView, identity, invert, multiply, normalize, perspective,
  rotationX, rotationY, scaling, transformPoint, translation, yawTo,
} from "../src/core/math.js";

const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const nearVec = (a, b, eps = 1e-5) => a.forEach((v, i) => near(v, b[i], eps));

test("identity is neutral for multiply, and multiply composes transforms in order", () => {
  const t = translation(1, 2, 3);
  assert.deepEqual([...multiply(identity(), t)], [...t]);
  assert.deepEqual([...multiply(t, identity())], [...t]);
  // Scale first, then translate: (1,1,1) → (2,2,2) → (3,4,5).
  nearVec(transformPoint(multiply(t, scaling(2, 2, 2)), [1, 1, 1]), [3, 4, 5]);
});

test("invert undoes a rotation-translation-scale and returns null for a singular matrix", () => {
  const m = multiply(multiply(translation(3, -2, 7), rotationY(0.7)), multiply(rotationX(-0.3), scaling(2, 3, 4)));
  const back = multiply(m, invert(m));
  const I = identity();
  for (let i = 0; i < 16; i++) near(back[i], I[i]);
  assert.equal(invert(scaling(1, 0, 1)), null);
});

test("perspective maps the near plane to -1 and the far plane to +1 in depth", () => {
  const p = perspective(Math.PI / 2, 16 / 9, 0.1, 100);
  near(transformPoint(p, [0, 0, -0.1])[2], -1);
  near(transformPoint(p, [0, 0, -100])[2], 1);
  // At 90° vertical FOV a point at 45° up lands on the top edge.
  near(transformPoint(p, [0, 5, -5])[1], 1);
});

test("the first-person view puts the eye at the origin and looks along dirFromAngles", () => {
  for (const [yaw, pitch] of [[0, 0], [1.2, 0.3], [-2.5, -0.6]]) {
    const eye = [4, 1.6, -3];
    const v = fpsView(eye, yaw, pitch);
    nearVec(transformPoint(v, eye), [0, 0, 0]);
    const d = dirFromAngles(yaw, pitch);
    const ahead = transformPoint(v, [eye[0] + d[0] * 5, eye[1] + d[1] * 5, eye[2] + d[2] * 5]);
    nearVec(ahead, [0, 0, -5], 1e-4);
  }
});

test("yaw 0 looks north (-z); yawTo agrees with dirFromAngles", () => {
  nearVec(dirFromAngles(0, 0), [0, 0, -1]);
  const from = [2, 0, 2];
  for (const to of [[10, 0, 2], [2, 0, -9], [-4, 0, 7]]) {
    const d = dirFromAngles(yawTo(from, to), 0);
    const want = normalize([to[0] - from[0], 0, to[2] - from[2]]);
    nearVec(d, want);
  }
});

test("angleDiff takes the short way round", () => {
  near(angleDiff(0.1, -0.1), -0.2);
  near(angleDiff(3.0, -3.0), 2 * Math.PI - 6);
  near(angleDiff(-3.0, 3.0), 6 - 2 * Math.PI);
  assert.ok(Math.abs(angleDiff(0, 7 * Math.PI)) <= Math.PI + 1e-9);
});

test("cross is perpendicular to both inputs", () => {
  const a = [1, 2, 3], b = [-2, 0.5, 4];
  const c = cross(a, b);
  near(dot(a, c), 0);
  near(dot(b, c), 0);
});
