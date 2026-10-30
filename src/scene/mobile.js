/**
 * Part B — a hanging fruit mobile, built as a scene graph.
 *
 *   mobile (hook)                        level 0  (root)
 *   └── bar            spins about y     level 1  (animated)
 *       ├── leftArm    spins the other way   level 2  (animated)
 *       │   └── melon                    level 3
 *       │       └── stem                 level 4
 *       └── rightArm   swings like a pendulum level 2  (animated)
 *           └── smallBar                 level 3
 *               ├── apple                level 4
 *               └── pear                 level 4
 *
 * Every node has TWO matrices that matter here:
 *   node.local       where the node sits relative to its PARENT (children inherit it)
 *   node.data.shape  only for DRAWING its own mesh: size, and an offset if needed
 *                    (children do NOT inherit it)
 * Drawn with   M = node.world · node.data.shape
 *
 * Why keep size out of local? If the bar's local had S(0.6, 0.015, 0.015),
 * every child would be squashed by it too: the melon would become a thin line.
 */
import * as mat4 from '../math/mat4.js';
import { SceneNode } from './node.js';
import { cube } from './geometry.js';
import { MeshObject } from '../render/mesh.js';
import { AxesObject } from '../render/axesObject.js';

const { multiply: mul, translate: T, rotateY: Ry, rotateZ: Rz, scale: S } = mat4;

const DEFAULTS = { animate: true, speed: 1.0, showNode: 'apple' };

export function createMobile({ gpu, renderer, panel }) {
  const state = { ...DEFAULTS };
  let t = 0; // animation clock (seconds × speed)

  const cubeData = cube();

  /** Make a node with a mesh: shape = its drawing matrix, colour linear RGB. */
  function node(name, local, shape, colour) {
    const n = new SceneNode(name, local);
    n.data.shape = shape;
    n.data.mesh = shape ? new MeshObject(gpu, cubeData, colour) : null;
    n.data.axes = new AxesObject(gpu, 0.12);
    return n;
  }

  /* ---------------------------------------------------- the tree -- */
  // Root: the hook, near the top of the painting and in front of it (z > 0).
  // Its shape is the string down to the bar (from y = 0 to y = −0.15).
  const root = node('mobile', T(0, 0.85, 0.6),
    mul(T(0, -0.075, 0), S(0.005, 0.075, 0.005)), [0.8, 0.8, 0.8]);

  // Bar: its local matrix is rebuilt every frame in update() (it spins).
  const bar = root.addChild(node('bar', mat4.identity(),
    S(0.6, 0.015, 0.015), [0.45, 0.25, 0.10]));

  // Left arm: a string at the bar's left end; spins the opposite way.
  // Shape: a thin box from y = 0 down to y = −0.3 (centre at −0.15).
  const leftArm = bar.addChild(node('leftArm', mat4.identity(),
    mul(T(0, -0.15, 0), S(0.005, 0.15, 0.005)), [0.8, 0.8, 0.8]));

  const melon = leftArm.addChild(node('melon', T(0, -0.4, 0),
    S(0.12, 0.10, 0.12), [0.55, 0.65, 0.12]));

  const stem = melon.addChild(node('stem', mul(T(0, 0.11, 0), Rz(0.4)),
    S(0.015, 0.04, 0.015), [0.15, 0.35, 0.05]));

  // Right arm: a string at the bar's right end; swings left–right.
  const rightArm = bar.addChild(node('rightArm', mat4.identity(),
    mul(T(0, -0.125, 0), S(0.005, 0.125, 0.005)), [0.8, 0.8, 0.8]));

  const smallBar = rightArm.addChild(node('smallBar', T(0, -0.25, 0),
    S(0.2, 0.01, 0.01), [0.45, 0.25, 0.10]));

  smallBar.addChild(node('apple', T(-0.17, -0.09, 0),
    S(0.06, 0.06, 0.06), [0.75, 0.08, 0.05]));

  smallBar.addChild(node('pear', mul(T(0.17, -0.11, 0), Rz(0.2)),
    S(0.05, 0.08, 0.05), [0.80, 0.70, 0.15]));

  const names = [];
  root.traverse((n) => names.push(n.name));

  /* ------------------------------------------------------------ UI -- */
  const f = panel.folder('Part B · scene graph');
  const animToggle = f.toggle('animate', state, 'animate');
  const speedSlider = f.slider('speed', state, 'speed', 0, 3, 0.05);
  f.note('tree (name · level)');
  const treeText = f.text();
  const nodeSelect = f.select('world matrix of', names, state.showNode, (v) => (state.showNode = v));
  const worldText = f.text();
  const localText = f.text();

  // The tree never changes shape, so print it once.
  const lines = [];
  root.traverse((n, d) => lines.push(`${'  '.repeat(d)}${d ? '└ ' : ''}${n.name}  (${d})`));
  treeText.set(lines.join('\n'));

  return {
    root,

    update(dt) {
      if (state.animate) t += dt * state.speed;

      // 1) Only the animated nodes change their LOCAL matrix…
      bar.local = mul(Ry(t), T(0, -0.15, 0));            // hang 0.15 below the hook, spin about y
      leftArm.local = mul(T(-0.55, 0, 0), Ry(-2 * t));   // at the left end, spin the other way
      rightArm.local = mul(T(0.55, 0, 0), Rz(0.35 * Math.sin(2 * t))); // at the right end, swing

      // 2) …and ONE call recomputes every world matrix from the root down.
      root.updateWorld();

      const n = root.find(state.showNode);
      worldText.set(`world (${n.name}):\n${mat4.format(n.world)}`);
      localText.set(`local (${n.name}):\n${mat4.format(n.local)}`);
    },

    draw(pass, viewProj, debugAxes) {
      root.traverse((n) => {
        if (n.data.mesh) n.data.mesh.draw(pass, viewProj, mul(n.world, n.data.shape), renderer);
      });
      // Axes last, so they are drawn over the meshes. They use n.world
      // (the node's own frame), NOT world · shape.
      if (debugAxes) root.traverse((n) => n.data.axes.draw(pass, viewProj, n.world, renderer));
    },

    reset() {
      // Keep 'animate' as it is, so you can pause, press reset and read t = 0 values.
      Object.assign(state, { ...DEFAULTS, animate: state.animate });
      t = 0;
      animToggle.update();
      speedSlider.update();
      nodeSelect.set(state.showNode);
    },
  };
}
