/**
 * Entry point: wires GPU, painting, camera, scene and UI together and runs
 * the render loop. You will edit this file a little (camera controls, views);
 * most of your work goes into src/math/ and src/scene/.
 *
 *   p_clip = P · V · M · p_object
 */
import './ui/style.css';
import { initWebGPU, showFatal } from './render/gpu.js';
import { Renderer } from './render/renderer.js';
import { Painting } from './render/painting.js';
import {
  createCamera, createInspectionCamera, updateEye, viewProjection, pickPainting, frustumLines,
} from './scene/camera.js';
import { ColourObject } from './render/colourObject.js';
import { createScene } from './scene/scene.js';
import { createPanel } from './ui/panel.js';
import { Stats } from './ui/stats.js';
import { attachPointer } from './ui/input.js';
import { PAINTINGS, DEFAULT_PAINTING, paintingURL } from './config.js';
import * as mat4 from './math/mat4.js';

async function main() {
  const canvas = document.getElementById('gfx');
  const gpu = await initWebGPU(canvas);
  const renderer = new Renderer(gpu);
  const painting = new Painting(gpu);

  const params = new URLSearchParams(location.search);
  let current = PAINTINGS.find((p) => p.id === params.get('painting'))
    ?? PAINTINGS.find((p) => p.id === DEFAULT_PAINTING);
  await painting.load(paintingURL(current));

  /* ---------------- UI ---------------- */
  const panelRoot = document.getElementById('panel');
  const panel = createPanel(panelRoot);
  const title = document.createElement('h1');
  title.textContent = 'CS405 · Project 1';
  panelRoot.appendChild(title);
  const stats = new Stats(panelRoot);

  const pf = panel.folder('Painting');
  pf.select('painting', PAINTINGS.map((p) => ({ value: p.id, label: `${p.artist} — ${p.title}` })), current.id,
    async (id) => {
      current = PAINTINGS.find((p) => p.id === id);
      await painting.load(paintingURL(current));
      history.replaceState(null, '', `?painting=${id}`);
    });

  /* -------------- cameras (Part C) --------------- */
  const camera = createCamera();               // the one you orbit
  const inspection = createInspectionCamera(); // fixed, looks at the first one from outside
  const view = { which: 'main camera', frustum: true };

  const cf = panel.folder('Part C · camera');
  const camStatus = cf.text('');
  const projSelect = cf.select('projection', ['perspective', 'orthographic'], camera.projection, (v) => (camera.projection = v));
  const camSliders = [
    cf.slider('fovY (rad)', camera, 'fovY', 0.2, 2.0, 0.01),
    cf.slider('near', camera, 'near', 0.01, 2, 0.01),
    cf.slider('far', camera, 'far', 2, 100, 0.5),
  ];
  cf.note('Drag on the canvas to orbit, wheel to zoom.');
  const camReadout = cf.text('');

  const scene = createScene({ gpu, renderer, painting, panel, paintingId: current.id });

  const vf = panel.folder('Part C · views + reset');
  const viewSelect = vf.select('look through', ['main camera', 'inspection camera'], view.which, (v) => (view.which = v));
  const frustumToggle = vf.toggle('show main camera frustum', view, 'frustum');
  vf.button('reset', () => {
    Object.assign(camera, createCamera());
    Object.assign(view, { which: 'main camera', frustum: true });
    projSelect.set(camera.projection);
    viewSelect.set(view.which);
    frustumToggle.update();
    for (const sl of camSliders) sl.update();
    scene.reset();
  });
  vf.note(gpu.encodeSRGB ? 'sRGB: encoded in shader (fallback)' : 'sRGB: canvas -srgb view');

  const frustum = new ColourObject(gpu, 'line-list', 64);

  /* -------------- input --------------- */
  // A drag either moves a control point (Part D) or orbits the camera (Part C).
  let mode = 'none';
  const aspectNow = () => canvas.width / canvas.height;
  const hit = (e) => pickPainting(camera, e.ndc, aspectNow());

  attachPointer(canvas, {
    down(e) {
      mode = 'orbit';
      if (view.which !== 'main camera') return; // points can only be picked in the main view
      try {
        const xy = hit(e);
        if (xy && scene.pointerDown(xy)) mode = 'point';
      } catch { /* camera maths not ready yet */ }
    },
    drag(e) {
      if (mode === 'point') {
        const xy = hit(e);
        if (xy) scene.pointerDrag(xy);
      } else if (mode === 'orbit' && view.which === 'main camera') {
        camera.azimuth -= e.dx * 0.01;
        // keep just short of straight up/down (lookAt also handles exactly ±90°)
        camera.elevation = Math.max(-1.55, Math.min(1.55, camera.elevation + e.dy * 0.01));
      }
    },
    up() {
      if (mode === 'point') scene.pointerUp();
      mode = 'none';
    },
    wheel(e) {
      if (view.which !== 'main camera') return;
      camera.radius = Math.max(0.8, Math.min(8, camera.radius * Math.exp(e.delta * 0.001)));
    },
  });

  /* ------------ render loop ----------- */
  let last = performance.now();
  function frame(now) {
    stats.begin(now);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    scene.update(dt, now / 1000);

    const aspect = canvas.width / canvas.height;
    updateEye(camera);
    const vpMain = viewProjection(camera, aspect, painting.aspect);
    const vp = view.which === 'main camera' || vpMain.fallback
      ? vpMain
      : viewProjection(inspection, aspect, painting.aspect);

    camStatus.set(vpMain.fallback
      ? `PLACEHOLDER view (no camera yet)\n${vpMain.missing}`
      : `camera: P · V (${camera.projection}) · looking through ${view.which}`);
    camStatus.el.classList.toggle('warn', vpMain.fallback);
    camReadout.set(
      `eye    ${camera.eye.map((x) => x.toFixed(2)).join(', ')}\n` +
      `target ${camera.target.map((x) => x.toFixed(2)).join(', ')}\n` +
      `fovY ${(camera.fovY * 180 / Math.PI).toFixed(1)}°  near ${camera.near.toFixed(2)}  far ${camera.far.toFixed(1)}\n` +
      `azimuth ${camera.azimuth.toFixed(2)}  elevation ${camera.elevation.toFixed(2)}  r ${camera.radius.toFixed(2)}`
    );

    // The main camera's frustum, built in its view space and placed in the world with V⁻¹.
    const showFrustum = !vpMain.fallback && view.which !== 'main camera' && view.frustum;
    if (showFrustum) frustum.setData(frustumLines(camera, aspect));

    const paintingMVP = vp.fallback ? vp.matrix : mat4.multiply(vp.matrix, painting.model);
    renderer.render((pass) => {
      painting.draw(pass, paintingMVP, renderer);
      scene.draw(pass, vp.matrix);
      if (showFrustum) frustum.draw(pass, vp.matrix, mat4.invertRigid(vpMain.view), renderer);
    });

    stats.end(renderer.stats);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

main().catch((e) => {
  console.error(e);
  showFatal(e.message ?? String(e));
});
