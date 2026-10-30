/**
 * YOUR SCENE — Parts A, B and D live here (and in files you add next to it).
 *
 * main.js calls, every frame:
 *     scene.update(dt, time)          dt and time in seconds
 *     scene.draw(pass, viewProj)      inside the frame's render pass
 * and scene.reset() from the panel's "reset" button.
 *
 * Coordinates: the painting is the quad x ∈ [−a, a], y ∈ [−1, 1] at z = 0.
 * "In front of the painting" means z > 0.
 */
import * as mat4 from '../math/mat4.js';
import { cube } from './geometry.js';
import { MeshObject } from '../render/mesh.js';
import { createMobile } from './mobile.js';
import { createCurveEditor } from './curveEditor.js';

// Starting values of the UI-controlled object (Part A). reset() goes back to these.
const DEFAULTS = { tx: 0.0, ty: -0.45, tz: 0.6, angle: 0.5, scale: 0.35, order: 'T·R·S' };

export function createScene({ gpu, renderer, painting, panel, paintingId }) {
  const state = {
    debugAxes: false,
    showA: true,
    showB: true,
    showD: true,
    ...DEFAULTS,
  };

  /* ------------------------------------------------ Part A · objects -- */
  const cubeData = cube();

  // 1) The object you control from the panel.
  const controlled = new MeshObject(gpu, cubeData, [0.85, 0.35, 0.10]);

  // 2) and 3) Two objects placed with fixed matrices (M = T · R · S).
  const fixed = [
    {
      mesh: new MeshObject(gpu, cubeData, [0.15, 0.45, 0.80]),
      model: mat4.multiply(mat4.translate(-0.95, -0.65, 0.45),
        mat4.multiply(mat4.rotateY(0.6), mat4.scale(0.3, 0.3, 0.3))),
    },
    {
      mesh: new MeshObject(gpu, cubeData, [0.30, 0.70, 0.25]),
      model: mat4.multiply(mat4.translate(0.95, -0.55, 0.40),
        mat4.multiply(mat4.rotateX(0.4), mat4.scale(0.2, 0.6, 0.2))),
    },
  ];

  // The two composition orders, recomputed in update().
  let TRS = mat4.identity();
  let SRT = mat4.identity();

  /* ------------------------------------------------------------- UI -- */
  const f = panel.folder('Part A · transformations');
  const sliders = [
    f.slider('translate x', state, 'tx', -2, 2, 0.01),
    f.slider('translate y', state, 'ty', -1, 1, 0.01),
    f.slider('translate z', state, 'tz', 0, 2, 0.01),
    f.slider('angle (rad)', state, 'angle', -Math.PI, Math.PI, 0.01),
    f.slider('scale', state, 'scale', 0.1, 1.5, 0.01),
  ];
  const orderSelect = f.select('order', ['T·R·S', 'S·R·T'], state.order, (v) => (state.order = v));
  f.note('M = T·R·S');
  const trsText = f.text();
  f.note('M = S·R·T');
  const srtText = f.text();
  const activeText = f.text();

  /* ------------------------------------------------ Part B · mobile -- */
  const mobile = createMobile({ gpu, renderer, panel });

  /* ------------------------------------------------ Part D · curves -- */
  const curves = createCurveEditor({ gpu, renderer, painting, panel, paintingId });

  const g = panel.folder('Show / hide');
  const axesToggle = g.toggle('debug axes', state, 'debugAxes');
  const showAToggle = g.toggle('show Part A objects', state, 'showA');
  const showBToggle = g.toggle('show Part B mobile', state, 'showB');
  const showDToggle = g.toggle('show Part D curves', state, 'showD');

  return {
    state,

    update(dt, time) {
      // Build the three basic matrices from the sliders…
      const T = mat4.translate(state.tx, state.ty, state.tz);
      const R = mat4.rotateY(state.angle);
      const S = mat4.scale(state.scale, state.scale, state.scale);
      // …and combine them in both orders. Read right to left: the rightmost acts first.
      TRS = mat4.multiply(T, mat4.multiply(R, S)); // scale, then rotate, then translate
      SRT = mat4.multiply(S, mat4.multiply(R, T)); // translate, then rotate, then scale

      trsText.set(mat4.format(TRS));
      srtText.set(mat4.format(SRT));
      activeText.set(`drawing with: M = ${state.order}`);

      mobile.update(dt);
      curves.update(dt);
    },

    /* Mouse on the painting plane (main.js does the picking). */
    pointerDown(xy) { return state.showD && curves.pointerDown(xy); },
    pointerDrag(xy) { curves.pointerDrag(xy); },
    pointerUp() { curves.pointerUp(); },

    /** @param {GPURenderPassEncoder} pass  @param {Float32Array} viewProj  P · V */
    draw(pass, viewProj) {
      if (state.showA) {
        const M = state.order === 'T·R·S' ? TRS : SRT;
        controlled.draw(pass, viewProj, M, renderer);
        for (const o of fixed) o.mesh.draw(pass, viewProj, o.model, renderer);
      }
      if (state.showB) mobile.draw(pass, viewProj, state.debugAxes);
      if (state.showD) curves.draw(pass, viewProj);
    },

    reset() {
      Object.assign(state, DEFAULTS);
      for (const s of sliders) s.update();
      orderSelect.set(state.order);
      axesToggle.update();
      showAToggle.update();
      showBToggle.update();
      showDToggle.update();
      mobile.reset();
      curves.reset();
    },
  };
}
