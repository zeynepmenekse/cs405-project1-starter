/**
 * curves — Part D.
 *
 * Points are plain arrays of any dimension: [x, y] in the plane of the
 * painting, or [x, y, z] in world space. Every function must work for both
 * (the tests use 2D and 3D). Return new arrays; never modify the inputs.
 *
 * A piecewise cubic Bézier curve is an array of segments, each segment being
 * four control points [P0, P1, P2, P3]. Consecutive segments share a joint:
 * segments[i][3] equals segments[i + 1][0].
 *
 * Tests: tests/curves.test.js
 */
import { todo } from './todo.js';

/* small helpers: they work for any number of coordinates ------------------ */

/** Weighted sum  w[0]·pts[0] + w[1]·pts[1] + …  (a new array). */
function combine(pts, w) {
  return pts[0].map((_, i) => pts.reduce((s, p, k) => s + w[k] * p[i], 0));
}

/** Linear interpolation  a + (b − a)·t :  t = 0 gives a, t = 1 gives b. */
function lerp(a, b, t) {
  return a.map((x, i) => x + (b[i] - x) * t);
}

/* ---------------------------------------------------------- Bézier ------ */

/**
 * The four cubic Bernstein basis values [B0(t), B1(t), B2(t), B3(t)]:
 *   B0 = (1−t)³   B1 = 3t(1−t)²   B2 = 3t²(1−t)   B3 = t³
 * They come from expanding ((1−t) + t)³ = 1, so they always add up to 1.
 */
export function bernstein3(t) {
  const s = 1 - t;
  return [s * s * s, 3 * t * s * s, 3 * t * t * s, t * t * t];
}

/** Point on the cubic Bézier curve:  B(t) = Σ Bi(t) · Pi. */
export function cubicBezier(p0, p1, p2, p3, t) {
  return combine([p0, p1, p2, p3], bernstein3(t));
}

/**
 * First derivative dB/dt:
 *   B'(t) = 3(1−t)²(P1−P0) + 6(1−t)t(P2−P1) + 3t²(P3−P2)
 * At t = 0 it is 3(P1 − P0), at t = 1 it is 3(P3 − P2).
 */
export function cubicBezierTangent(p0, p1, p2, p3, t) {
  const s = 1 - t;
  return p0.map((_, i) =>
    3 * s * s * (p1[i] - p0[i]) + 6 * s * t * (p2[i] - p1[i]) + 3 * t * t * (p3[i] - p2[i]));
}

/**
 * de Casteljau's construction for any number of control points.
 * Each level interpolates neighbouring points of the level above at t,
 * so every level has one point fewer; the last level is the curve point.
 */
export function deCasteljau(points, t) {
  const levels = [points.map((p) => [...p])];
  while (levels[levels.length - 1].length > 1) {
    const prev = levels[levels.length - 1];
    const next = [];
    for (let i = 0; i < prev.length - 1; i++) next.push(lerp(prev[i], prev[i + 1], t));
    levels.push(next);
  }
  return levels;
}

/* ----------------------------------------------- piecewise, C¹ joints --- */

/**
 * C¹ at the joint P3 means: tangent at the end of segment i = tangent at the
 * start of segment i+1, i.e. 3(P3 − P2) = 3(Q1 − Q0) with Q0 = P3.
 * So Q1 = P3 + (P3 − P2) = 2·P3 − P2: P2 mirrored through the joint.
 */
export function c1NextControl(p2, p3) {
  return p3.map((x, i) => 2 * x - p2[i]);
}

/** Which segment a global u ∈ [0, 1] falls in, and the local t in it. */
export function piecewiseIndex(n, u) {
  const x = Math.min(Math.max(u, 0), 1) * n;
  const i = Math.min(Math.floor(x), n - 1); // u = 1 belongs to the LAST segment
  return { i, t: x - i };
}

/** Evaluate a piecewise cubic Bézier at a global u ∈ [0, 1]. */
export function evalPiecewise(segments, u) {
  const { i, t } = piecewiseIndex(segments.length, u);
  return cubicBezier(...segments[i], t);
}

/** Tangent direction of the piecewise curve at u (for orienting objects). */
export function tangentPiecewise(segments, u) {
  const { i, t } = piecewiseIndex(segments.length, u);
  return cubicBezierTangent(...segments[i], t);
}

/* ---------------------------- second curve family: implement ONE -------- */
/* The tests skip whichever of the two you leave as a TODO, and fail only   */
/* if you implement neither.                                                */

/**
 * Uniform Catmull–Rom: the segment between p1 and p2 (passes through both),
 * t ∈ [0, 1], with tangents (p2 − p0)/2 at p1 and (p3 − p1)/2 at p2.
 *
 *   C(t) = ½ [ 2p1 + (−p0 + p2)t + (2p0 − 5p1 + 4p2 − p3)t² + (−p0 + 3p1 − 3p2 + p3)t³ ]
 */
export function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return combine([p0, p1, p2, p3], [
    0.5 * (-t + 2 * t2 - t3),
    0.5 * (2 - 5 * t2 + 3 * t3),
    0.5 * (t + 4 * t2 - 3 * t3),
    0.5 * (-t2 + t3),
  ]);
}

/** dC/dt of the Catmull–Rom segment (the derivative of the weights above). */
export function catmullRomTangent(p0, p1, p2, p3, t) {
  const t2 = t * t;
  return combine([p0, p1, p2, p3], [
    0.5 * (-1 + 4 * t - 3 * t2),
    0.5 * (-10 * t + 9 * t2),
    0.5 * (1 + 8 * t - 9 * t2),
    0.5 * (-2 * t + 3 * t2),
  ]);
}

/** Uniform cubic B-spline basis values [N0(t), N1(t), N2(t), N3(t)]. */
export function bsplineBasis(t) { return todo('curves.bsplineBasis'); }

/** Point on the uniform cubic B-spline segment controlled by p0..p3. */
export function bspline(p0, p1, p2, p3, t) { return todo('curves.bspline'); }
