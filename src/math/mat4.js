/**
 * mat4 — 4×4 matrices for Parts A and C.
 *
 * CONVENTIONS (the tests check exactly these):
 *   • A matrix is a Float32Array(16) in COLUMN-MAJOR order — the layout WebGPU
 *     expects for a mat4x4f in a uniform buffer. Element (row r, column c)
 *     lives at index  c * 4 + r.  The translation of an affine matrix is
 *     therefore at indices 12, 13, 14.
 *   • Column vectors: a point p is transformed as  M · p.
 *     multiply(A, B) returns A·B, so B is applied FIRST.
 *   • Right-handed world space. Angles in RADIANS. A positive angle rotates
 *     counter-clockwise when you look down the axis towards the origin
 *     (rotateZ(π/2) takes +x to +y).
 *   • View space: the camera sits at the origin and looks down −z, +y is up.
 *   • Clip space is WebGPU's: after the divide by w, x and y are in [−1, 1]
 *     and z is in [0, 1] (near → 0, far → 1). NOT OpenGL's [−1, 1].
 *
 * No maths libraries (no gl-matrix, no Three.js). Tests: tests/mat4.test.js
 */

import { todo } from './todo.js';
import * as vec3 from './vec3.js';

/* ------------------------------------------------------------- Part A ---- */

/** The 4×4 identity. */
export function identity() { 
  return new Float32Array([
    1, 0, 0, 0,   // column 0  (x̂ stays x̂)
    0, 1, 0, 0,   // column 1  (ŷ stays ŷ)
    0, 0, 1, 0,   // column 2  (ẑ stays ẑ)
    0, 0, 0, 1,   // column 3  (no translation)
  ]);
 }


/** A · B (apply B first, then A). Must not modify a or b. */
export function multiply(a, b) {
  const out = new Float32Array(16);          // 16 zeros: the result
  for (let c = 0; c < 4; c++) {              // each column of the result
    for (let r = 0; r < 4; r++) {            // each row of the result
      let sum = 0;
      for (let k = 0; k < 4; k++) {          // dot product: 4 pairs
        sum += a[k * 4 + r] * b[c * 4 + k];  // (row r of A) · (column c of B)
      }
      out[c * 4 + r] = sum;                  // store at (row r, column c)
    }
  }
  return out;
}

/** Translation by (tx, ty, tz). */ //remember, each line is one column
export function translate(tx, ty, tz) { 
  return new Float32Array([
    1, 0, 0, 0,   // column 0  (x̂ stays x̂)
    0, 1, 0, 0,   // column 1  (ŷ stays ŷ)
    0, 0, 1, 0,   // column 2  (ẑ stays ẑ)
    tx, ty, tz, 1,   // column 3  (no translation)
  ]);  
}

/** Rotation by `rad` about the x axis. */
export function rotateX(rad) { 
  const c = Math.cos(rad), s = Math.sin(rad);
  return new Float32Array([
    1, 0, 0, 0,
    0, c, s, 0,
    0, -s, c, 0,
    0, 0, 0, 1,
    ])}

/** Rotation by `rad` about the y axis. */
export function rotateY(rad) { 
  const c = Math.cos(rad), s = Math.sin(rad);
  return new Float32Array([
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1,
    ])}
 

/** Rotation by `rad` about the z axis. */
export function rotateZ(rad) { 
  const c = Math.cos(rad), s = Math.sin(rad);
  return new Float32Array([
    c, s, 0, 0,
    -s, c, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
    ])}


/** Non-uniform scale by (sx, sy, sz). */
export function scale(sx, sy, sz) { 
  return new Float32Array([
    sx, 0, 0, 0,
    0, sy, 0, 0,
    0, 0, sz, 0,
    0, 0, 0, 1,
    ])
 }


/** Mᵀ */
export function transpose(m) {
  const out = new Float32Array(16);
  for (let c=0; c<4; c++) {
    for (let r = 0; r < 4; r++) {
      out [c*4 + r] = m[r*4 + c];
    }
  }
  return out;
}

/**
 * Inverse of a RIGID transform M = T·R (rotation + translation only, no scale).
 * [R | t]⁻¹ = [Rᵀ | −Rᵀ t]
 */
export function invertRigid(m) {
  const out = new Float32Array(16);

  // 1) rotation part: transpose of the 3×3 block
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      out[c * 4 + r] = m[r * 4 + c];
    }
  }

  // 2) translation part: −Rᵀ t   (entry r = −(column r of R) · t)
  const tx = m[12], ty = m[13], tz = m[14];
  for (let r = 0; r < 3; r++) {
    out[12 + r] = -(m[r * 4 + 0] * tx + m[r * 4 + 1] * ty + m[r * 4 + 2] * tz);
  }

  out[15] = 1;   // bottom-right corner; indices 3, 7, 11 stay 0
  return out;
}

// Each output number is (row r of M) · v
/** M · v for a 4-component v = [x, y, z, w]; returns [x', y', z', w']. */
export function transformVec4(m, v) {
  const out = [0, 0, 0, 0];
  for (let r = 0; r < 4; r++) {          // each output number
    for (let c = 0; c < 4; c++) {        // dot product of row r with v
      out[r] += m[c * 4 + r] * v[c];
    }
  }
  return out;
}

/* ------------------------------------------------------------- Part C ---- */

/**
 * View matrix for a camera at `eye` looking at `target`, with `up` as the
 * approximate up direction. Build the camera basis with two cross products.
 * Must stay finite when `up` is parallel to the view direction — handle it.
 * eye, target, up: [x, y, z]
 */


/**
 * Perspective projection for WebGPU (depth z ∈ [0, 1]).
 * fovY: vertical field of view in radians; aspect = width / height;
 * near, far: positive distances along −z.
 */

export function lookAt(eye, target, up) {
  // camera axes
  const w = vec3.normalize(vec3.sub(eye, target));      // backward
  let u = vec3.cross(up, w);                             // right (not yet normalised)

  // degenerate case: up parallel to the view direction → cross product is ~0
  if (vec3.length(u) < 1e-6) {
    const helper = Math.abs(w[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    u = vec3.cross(helper, w);
  }
  u = vec3.normalize(u);
  const v = vec3.cross(w, u);                            // true up

  // V = [Rᵀ | −Rᵀ·eye]: rows are u, v, w (written column by column below)
  return new Float32Array([
    u[0], v[0], w[0], 0,   // column 0
    u[1], v[1], w[1], 0,   // column 1
    u[2], v[2], w[2], 0,   // column 2
    -vec3.dot(u, eye), -vec3.dot(v, eye), -vec3.dot(w, eye), 1,   // column 3
  ]);
}


export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const A = far / (near - far);
  const B = (near * far) / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,    // column 0
    0, f, 0, 0,             // column 1
    0, 0, A, -1,            // column 2
    0, 0, B, 0,             // column 3
  ]);
}

/**
 * Orthographic projection for WebGPU (depth z ∈ [0, 1]) of the box
 * x ∈ [left, right], y ∈ [bottom, top], z ∈ [−near, −far] in view space.
 */

export function orthographic(left, right, bottom, top, near, far) {
  return new Float32Array([
    2 / (right - left), 0, 0, 0,                      // column 0
    0, 2 / (top - bottom), 0, 0,                      // column 1
    0, 0, 1 / (near - far), 0,                        // column 2
    -(right + left) / (right - left),                 // column 3: shifts
    -(top + bottom) / (top - bottom),
    near / (near - far),
    1,
  ]);
}

/* ------------------------------------------------- provided (not graded) - */

/**
 * Pretty-print a column-major matrix as four rows, for showing matrices on
 * screen (Part A asks you to display T·R·S and S·R·T).
 */
export function format(m, digits = 2) {
  if (!m) return '(none)';
  const w = digits + 4;
  let s = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) s += (+m[c * 4 + r]).toFixed(digits).padStart(w);
    if (r < 3) s += '\n';
  }
  return s;
}
