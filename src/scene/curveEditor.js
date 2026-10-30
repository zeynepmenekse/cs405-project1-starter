/**
 * Part D — curves drawn over the painting.
 *
 *  - a piecewise cubic Bézier of 3 segments (10 control points), C¹ at the
 *    joints: the outline of the melon's top and right side
 *  - a closed Catmull–Rom spline through 8 points: the outline of the slice
 *  - de Casteljau's construction for an adjustable u
 *  - control points dragged with the mouse (main.js finds where the mouse
 *    ray hits the painting plane z = 0 and calls pointerDown/Drag/Up)
 *  - a small boat-like box animated along the active curve, turned to follow
 *    the tangent
 *  - export as JSON (normalised painting coordinates)
 *
 * All curve points are [x, y] in the painting plane (world units, z = 0).
 */
import * as mat4 from '../math/mat4.js';
import * as C from '../math/curves.js';
import { cube } from './geometry.js';
import { MeshObject } from '../render/mesh.js';
import { ColourObject } from '../render/colourObject.js';
import { Overlay2D } from './overlay.js';
import { curveToJSON, downloadJSON } from './curveExport.js';

// Starting control points in PIXELS of kavunlu.jpg (1280 × 893), measured on
// the image. They are converted to world coordinates with the painting size.
const BEZIER_PX = [
  [385, 215], [420, 140], [540, 110], [660, 100],    // segment 0  (joint at 660,100)
  [780, 90], [930, 110], [1020, 165],                // segment 1  (joint at 1020,165)
  [1110, 220], [1140, 330], [1125, 430],             // segment 2
];
const CATMULL_PX = [
  [238, 565], [330, 492], [600, 470], [960, 470],
  [1050, 600], [930, 668], [640, 728], [330, 655],
];
const IMAGE_PX = [1280, 893];

const DEFAULTS = {
  kind: 'bezier-c1', u: 0.35, construction: true, polygon: true,
  animate: true, speed: 0.08,
};

// Colours (linear RGB) chosen to stand out against yellow-green paint.
const COL = {
  curve: [0.0, 0.75, 1.0], handle: [1.0, 0.1, 0.8], joint: [1, 1, 1],
  poly: [0.35, 0.35, 0.35], lvl1: [0.1, 0.9, 0.2], lvl2: [1.0, 0.5, 0.0], onCurve: [1, 0, 0],
  selected: [1, 1, 0],
};

export function createCurveEditor({ gpu, renderer, painting, panel, paintingId }) {
  const state = { ...DEFAULTS };
  let a = painting.aspect; // painting width / height; updated if another painting is loaded

  // pixel → world:  x = (2·px/W − 1)·a,   y = 1 − 2·py/H
  const toWorld = ([px, py]) => [(2 * px / IMAGE_PX[0] - 1) * a, 1 - 2 * py / IMAGE_PX[1]];

  let bez, cr;            // control points (world)
  let s = 0;              // animation parameter along the curve, in [0, 1)
  let dragIndex = -1;     // which control point is being dragged (−1: none)

  function resetPoints() {
    bez = BEZIER_PX.map(toWorld);
    // Make the starting curve exactly C¹: each handle after a joint mirrors the one before it.
    for (let j = 3; j < bez.length - 1; j += 3) bez[j + 1] = C.c1NextControl(bez[j - 1], bez[j]);
    cr = CATMULL_PX.map(toWorld);
  }
  resetPoints();

  /** The Bézier control points grouped as segments [P0, P1, P2, P3]. */
  const segments = () => {
    const out = [];
    for (let i = 0; i + 3 < bez.length; i += 3) out.push([bez[i], bez[i + 1], bez[i + 2], bez[i + 3]]);
    return out;
  };

  /** Catmull–Rom, closed loop: segment i goes from cr[i] to cr[i+1]. */
  const crPoints = (i) => {
    const n = cr.length, at = (k) => cr[((k % n) + n) % n];
    return [at(i - 1), at(i), at(i + 1), at(i + 2)];
  };

  /** Position and tangent of the active curve at a global u ∈ [0, 1]. */
  function sample(u) {
    if (state.kind === 'bezier-c1') {
      const S = segments();
      return { p: C.evalPiecewise(S, u), d: C.tangentPiecewise(S, u) };
    }
    const { i, t } = C.piecewiseIndex(cr.length, u);
    return { p: C.catmullRom(...crPoints(i), t), d: C.catmullRomTangent(...crPoints(i), t) };
  }

  /* --------------------------------------------------- GPU objects --- */
  const overlay = new Overlay2D();
  const lines = new ColourObject(gpu, 'triangle-list', 8192);
  const traveller = new MeshObject(gpu, cube(), [0.9, 0.05, 0.05]);
  let travellerM = mat4.identity();

  /* ------------------------------------------------------------ UI --- */
  const f = panel.folder('Part D · curves');
  const kindSel = f.select('curve', [
    { value: 'bezier-c1', label: 'Bézier, 3 segments, C¹ (melon top)' },
    { value: 'catmull-rom', label: 'Catmull–Rom, closed (slice)' },
  ], state.kind, (v) => { state.kind = v; });
  const uSlider = f.slider('de Casteljau u', state, 'u', 0, 1, 0.005);
  const consToggle = f.toggle('show de Casteljau construction', state, 'construction');
  const polyToggle = f.toggle('show control polygon', state, 'polygon');
  const animToggle = f.toggle('animate object along curve', state, 'animate');
  const speedSlider = f.slider('speed', state, 'speed', 0, 0.4, 0.01);
  f.note('Drag the squares on the painting. Drag elsewhere to orbit.');
  const info = f.text();
  f.button('export JSON', () => {
    const json = curveToJSON(state.kind === 'bezier-c1'
      ? { painting: paintingId, aspect: a, kind: 'bezier-c1', segments: segments() }
      : { painting: paintingId, aspect: a, kind: 'catmull-rom', points: cr });
    downloadJSON(json, `curve-${state.kind}.json`);
  });

  /* ---------------------------------------------- C¹ while dragging --- */
  function moveBezierPoint(k, p) {
    const last = bez.length - 1;
    if (k % 3 === 0) {
      // A joint (or an end point): its two handles move WITH it.
      const dx = p[0] - bez[k][0], dy = p[1] - bez[k][1];
      for (const h of [k - 1, k + 1]) if (h >= 0 && h <= last) bez[h] = [bez[h][0] + dx, bez[h][1] + dy];
      bez[k] = p;
    } else if (k % 3 === 1) {
      // Handle just AFTER joint k−1: mirror it into the handle before the joint.
      bez[k] = p;
      if (k - 2 >= 0) bez[k - 2] = C.c1NextControl(bez[k], bez[k - 1]);
    } else {
      // Handle just BEFORE joint k+1: mirror it into the handle after the joint.
      bez[k] = p;
      if (k + 2 <= last) bez[k + 2] = C.c1NextControl(bez[k], bez[k + 1]);
    }
  }

  const active = () => (state.kind === 'bezier-c1' ? bez : cr);

  return {
    /* -------------------------------------------------------- mouse -- */
    /** @param {number[]} xy  where the mouse ray hits the painting plane. @returns true if a point was grabbed */
    pointerDown(xy) {
      const pts = active();
      let best = -1, bestD = 0.06; // grab radius in world units
      pts.forEach((p, i) => {
        const d = Math.hypot(p[0] - xy[0], p[1] - xy[1]);
        if (d < bestD) { bestD = d; best = i; }
      });
      dragIndex = best;
      return best >= 0;
    },
    pointerDrag(xy) {
      if (dragIndex < 0) return;
      if (state.kind === 'bezier-c1') moveBezierPoint(dragIndex, xy);
      else cr[dragIndex] = xy;
    },
    pointerUp() { dragIndex = -1; },

    /* ------------------------------------------------------- update -- */
    update(dt) {
      // Another painting was chosen in the panel: stretch the points sideways
      // so they keep the same place relative to the painting (x is in [−a, a]).
      if (painting.aspect !== a) {
        const k = painting.aspect / a;
        bez = bez.map(([x, y]) => [x * k, y]);
        cr = cr.map(([x, y]) => [x * k, y]);
        a = painting.aspect;
      }
      if (state.animate) s = (s + dt * state.speed) % 1;

      // The traveller: M = T(position) · Rz(angle of the tangent) · S(long thin box)
      const { p, d } = sample(s);
      const angle = Math.atan2(d[1], d[0]);
      travellerM = mat4.multiply(mat4.translate(p[0], p[1], 0.03),
        mat4.multiply(mat4.rotateZ(angle), mat4.scale(0.06, 0.02, 0.02)));

      // Rebuild the overlay (it changes whenever a point is dragged).
      const o = overlay.clear();
      const W = 0.008; // line width in world units (the painting is 2 units tall)

      if (state.kind === 'bezier-c1') {
        const S = segments();
        // the curve, 40 samples per segment
        o.z = 0.004;
        const pts = [];
        for (let k = 0; k <= 40 * S.length; k++) pts.push(C.evalPiecewise(S, k / (40 * S.length)));
        o.polyline(pts, W, COL.curve);
        // handles: joint → handle lines
        o.z = 0.006;
        if (state.polygon) for (const sg of S) { o.line(sg[0], sg[1], W / 2, COL.handle); o.line(sg[2], sg[3], W / 2, COL.handle); }
        // de Casteljau for the segment that contains u
        if (state.construction) {
          const { i, t } = C.piecewiseIndex(S.length, state.u);
          const L = C.deCasteljau(S[i], t);
          o.z = 0.008;
          o.polyline(L[0], W / 2, COL.poly);
          o.polyline(L[1], W / 2, COL.lvl1);
          o.polyline(L[2], W / 2, COL.lvl2);
          for (const q of L[1]) o.dot(q, 0.022, COL.lvl1);
          for (const q of L[2]) o.dot(q, 0.022, COL.lvl2);
          o.z = 0.010;
          o.dot(L[3][0], 0.035, COL.onCurve);
        }
        // control points: joints white, handles pink; the dragged one yellow
        o.z = 0.012;
        bez.forEach((q, k) => {
          const col = k === dragIndex ? COL.selected : (k % 3 === 0 ? COL.joint : COL.handle);
          o.ring(q, 0.04, W / 2, col);
        });
        info.set(`segments: ${S.length}   control points: ${bez.length}\n` +
          `de Casteljau: segment ${C.piecewiseIndex(S.length, state.u).i}, t = ${C.piecewiseIndex(S.length, state.u).t.toFixed(3)}`);
      } else {
        o.z = 0.004;
        const pts = [];
        for (let i = 0; i < cr.length; i++) for (let k = 0; k < 30; k++) pts.push(C.catmullRom(...crPoints(i), k / 30));
        o.polyline(pts, W, COL.curve, true);
        o.z = 0.006;
        if (state.polygon) o.polyline(cr, W / 2, COL.poly, true);
        o.z = 0.012;
        cr.forEach((q, k) => o.ring(q, 0.04, W / 2, k === dragIndex ? COL.selected : COL.joint));
        info.set(`Catmull–Rom: ${cr.length} points, closed loop\n(the curve passes THROUGH every point)`);
      }
      lines.setData(o.data());
    },

    draw(pass, viewProj) {
      lines.draw(pass, viewProj, mat4.identity(), renderer);
      if (state.animate || s > 0) traveller.draw(pass, viewProj, travellerM, renderer);
    },

    reset() {
      Object.assign(state, DEFAULTS);
      resetPoints();
      s = 0;
      kindSel.set(state.kind);
      for (const c of [uSlider, consToggle, polyToggle, animToggle, speedSlider]) c.update();
    },
  };
}
