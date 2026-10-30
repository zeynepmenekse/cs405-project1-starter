/**
 * Camera — Part C.
 *
 * The camera is plain data. viewProjection() turns it into P · V using YOUR
 * mat4.lookAt / mat4.perspective / mat4.orthographic / mat4.multiply.
 *
 * Orbit: the eye sits on a sphere around the target, described by
 *   radius     distance from the target
 *   azimuth    angle around the y axis (0 = straight in front, on +z)
 *   elevation  angle above (+) or below (−) the horizontal
 * updateEye() turns these three numbers into the eye position.
 *
 * Until mat4 works it falls back to a fixed "fit the painting to the window"
 * matrix, so the starter shows your painting from the first `npm run dev`.
 */
import * as mat4 from '../math/mat4.js';
import { NotImplemented } from '../math/todo.js';

export function createCamera() {
  const cam = {
    eye: [0, 0, 2.8],
    target: [0, 0, 0],
    up: [0, 1, 0],
    radius: 2.8,
    azimuth: 0,
    elevation: 0,
    fovY: Math.PI / 4, // radians
    near: 0.1,
    far: 10,
    projection: 'perspective', // or 'orthographic'
    orthoHeight: 2.2, // world units visible vertically in orthographic mode
  };
  updateEye(cam);
  return cam;
}

/** The fixed second camera used to look at the first one from outside. */
export function createInspectionCamera() {
  return {
    eye: [6.5, 4.0, 8.5],
    target: [0, 0, 2.5],
    up: [0, 1, 0],
    fovY: Math.PI / 4,
    near: 0.1,
    far: 60,
    projection: 'perspective',
    orthoHeight: 8,
  };
}

/**
 * Spherical → Cartesian:  eye = target + r · (cos(el)·sin(az), sin(el), cos(el)·cos(az))
 * With az = el = 0 the eye is at target + (0, 0, r): straight in front of the painting.
 */
export function updateEye(cam) {
  const { radius: r, azimuth: az, elevation: el, target: t } = cam;
  cam.eye = [
    t[0] + r * Math.cos(el) * Math.sin(az),
    t[1] + r * Math.sin(el),
    t[2] + r * Math.cos(el) * Math.cos(az),
  ];
  // Orthographic has no "zoom by distance", so we show the same height that the
  // perspective camera sees at the target: h = 2 · r · tan(fov / 2).
  cam.orthoHeight = 2 * r * Math.tan(cam.fovY / 2);
}

/**
 * @param {object} cam     from createCamera()
 * @param {number} aspect  canvas width / height
 * @param {number} paintingAspect  image width / height (only used by the fallback)
 * @returns {{ matrix: Float32Array, view?: Float32Array, proj?: Float32Array, fallback: boolean, missing?: string }}
 */
export function viewProjection(cam, aspect, paintingAspect = 1) {
  try {
    const view = mat4.lookAt(cam.eye, cam.target, cam.up);
    let proj;
    if (cam.projection === 'orthographic') {
      const h = cam.orthoHeight / 2, w = h * aspect;
      proj = mat4.orthographic(-w, w, -h, h, cam.near, cam.far);
    } else {
      proj = mat4.perspective(cam.fovY, aspect, cam.near, cam.far);
    }
    return { matrix: mat4.multiply(proj, view), view, proj, fallback: false };
  } catch (e) {
    if (!(e instanceof NotImplemented)) throw e;
    return { matrix: fitMatrix(aspect, paintingAspect), fallback: true, missing: e.message };
  }
}

/**
 * Where does the mouse point on the painting?
 * Build the ray through the pixel, then intersect it with the plane z = 0.
 *
 * The camera's own axes u (right), v (up), w (backwards) and its position are
 * the columns of V⁻¹ — which we get from YOUR invertRigid(), because a view
 * matrix is a rotation + translation only.
 *
 * @param {number[]} ndc  mouse in [−1, 1]², +y up
 * @returns {number[] | null}  [x, y] on the painting plane, or null if the ray misses it
 */
export function pickPainting(cam, ndc, aspect) {
  const Vinv = mat4.invertRigid(mat4.lookAt(cam.eye, cam.target, cam.up));
  const u = [Vinv[0], Vinv[1], Vinv[2]];
  const v = [Vinv[4], Vinv[5], Vinv[6]];
  const w = [Vinv[8], Vinv[9], Vinv[10]];
  const eye = [Vinv[12], Vinv[13], Vinv[14]];

  let origin, dir;
  if (cam.projection === 'orthographic') {
    // parallel rays: start on the image rectangle, all go along −w
    const h = cam.orthoHeight / 2, wd = h * aspect;
    origin = eye.map((e, i) => e + ndc[0] * wd * u[i] + ndc[1] * h * v[i]);
    dir = w.map((x) => -x);
  } else {
    // rays start at the eye and fan out through the image plane at distance 1
    const ty = Math.tan(cam.fovY / 2), tx = ty * aspect;
    origin = eye;
    dir = w.map((x, i) => -x + ndc[0] * tx * u[i] + ndc[1] * ty * v[i]);
  }
  if (Math.abs(dir[2]) < 1e-9) return null;   // ray parallel to the painting
  const t = -origin[2] / dir[2];               // origin.z + t·dir.z = 0
  if (t < 0) return null;                      // painting is behind the camera
  return [origin[0] + t * dir[0], origin[1] + t * dir[1]];
}

/**
 * The camera's viewing volume as lines, in VIEW space (the camera looks down −z).
 * Draw it with model matrix V⁻¹ = invertRigid(V) to place it in the world.
 * Near rectangle red-ish, far rectangle yellow, side edges white.
 */
export function frustumLines(cam, aspect) {
  const rect = (d) => {
    const h = cam.projection === 'orthographic' ? cam.orthoHeight / 2 : d * Math.tan(cam.fovY / 2);
    const w = h * aspect;
    return [[-w, -h, -d], [w, -h, -d], [w, h, -d], [-w, h, -d]];
  };
  const N = rect(cam.near), F = rect(cam.far);
  const out = [];
  const seg = (a, b, c) => out.push(...a, ...c, ...b, ...c);
  for (let i = 0; i < 4; i++) {
    seg(N[i], N[(i + 1) % 4], [1, 0.3, 0.3]);
    seg(F[i], F[(i + 1) % 4], [1, 0.9, 0.2]);
    seg(N[i], F[i], [0.9, 0.9, 0.9]);
    if (cam.projection !== 'orthographic') seg([0, 0, 0], N[i], [0.6, 0.6, 0.6]); // to the eye
  }
  return new Float32Array(out);
}

/**
 * Placeholder used until Part C works: scales the painting quad (height 2,
 * width 2·paintingAspect, centred at the origin in the z = 0 plane) to fit
 * the canvas, and maps world z to depth so that +z is in front.
 * There is no camera here — do not build on this.
 */
function fitMatrix(aspect, paintingAspect) {
  const s = 0.92 * Math.min(1, aspect / paintingAspect);
  return new Float32Array([
    s / aspect, 0, 0, 0,
    0, s, 0, 0,
    0, 0, -0.05, 0,
    0, 0, 0.5, 1,
  ]);
}
