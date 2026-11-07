# CS405 Project 1 — Transformations, Projection & Curves from Paintings

**Student:** Zeynep Menekşe · Sabancı University · CS405 Fall 2026
**Painting:** Şeker Ahmed Paşa — *Kavunlu Natürmort* (Still Life with Melons)

One WebGPU application (no Three.js / gl-matrix; all matrix, camera and curve
maths is in `src/math/`) that contains Parts A–E of the project.

## How to run

Requirements: Node.js 20.19 or newer and a browser with WebGPU (current Chrome or Edge).

```bash
npm install
npm run dev        # then open http://localhost:5173
npm test           # unit tests for the maths (vec3, mat4, scene graph, curves)
```

The page opens with the melon painting. You can also open
`http://localhost:5173/?painting=kavunlu` directly.

## Controls

### Mouse (on the canvas)
| Action | Effect |
|---|---|
| Drag a square on the painting | moves that curve control point (Part D) |
| Drag anywhere else | orbits the camera around the painting (Part C) |
| Mouse wheel | zooms in / out (changes the orbit radius) |

Control points can only be dragged while looking through the **main camera**.

### Panel (right side, top to bottom)
| Folder | Control | What it does |
|---|---|---|
| (top) | frame / cpu / draws / vertices | frame time, CPU time per frame, draw calls and vertices submitted per frame |
| **Painting** | painting | chooses the painting |
| **Part C · camera** | projection | perspective ↔ orthographic |
| | fovY, near, far | vertical field of view (radians) and the near / far clip planes |
| | readout | eye, target, fov, near, far, azimuth, elevation, radius |
| **Part A · transformations** | translate x / y / z, angle, scale | move, rotate (about y) and scale the orange cube |
| | order | draw the cube with M = T·R·S or M = S·R·T |
| | matrices | both T·R·S and S·R·T, printed live |
| **Part B · scene graph** | animate, speed | start / stop and speed of the hanging mobile |
| | tree | the hierarchy (name and level of every node) |
| | world matrix of | prints the world and local matrix of the chosen node |
| **Part D · curves** | curve | Bézier (3 segments, C¹, top of the melon) or Catmull–Rom (closed, around the slice) |
| | de Casteljau u | parameter of the de Casteljau construction drawn on the curve |
| | show de Casteljau construction / control polygon | toggles those drawings |
| | animate object along curve, speed | the red box that travels along the curve, turned by the tangent |
| | export JSON | downloads the active curve in normalised painting coordinates |
| **Show / hide** | debug axes | draws every scene-graph node's local x (red), y (green), z (blue) axes |
| | show Part A / B / D | hides or shows each part |
| **Part C · views + reset** | look through | main camera, or the fixed inspection camera |
| | show main camera frustum | draws the main camera's frustum (visible from the inspection camera) |
| | reset | restores the camera, all sliders, the curves and the animation |

## Deliverables in this repository

| Path | What it is |
|---|---|
| `report.pdf` | the project report (3–5 pages) |
| `curves/curve-bezier-c1.json`, `curves/curve-catmull-rom.json` | the exported curves (normalised painting coordinates, origin top-left) |
| `screenshots/` | the screenshots used in the report |

The graded version is the tag `project1-final`.

## Code structure

| Folder / file | Contents |
|---|---|
| `src/math/vec3.js`, `mat4.js` | vectors; 4×4 column-major matrices, `lookAt`, `perspective` and `orthographic` (WebGPU depth 0…1), rigid inverse |
| `src/math/curves.js` | Bernstein basis, cubic Bézier and its tangent, de Casteljau, C¹ joints, piecewise evaluation, Catmull–Rom |
| `src/scene/node.js` | scene-graph node: `world = parent.world · local` by recursive traversal |
| `src/scene/scene.js` | Part A objects and the panel switch T·R·S / S·R·T; puts Parts A, B and D together |
| `src/scene/mobile.js` | Part B: the fruit mobile (9 nodes, 5 levels, 3 animated nodes) |
| `src/scene/camera.js` | Part C: orbit camera, inspection camera, mouse picking on the painting, frustum lines |
| `src/scene/curveEditor.js` | Part D: curve editing, C¹ enforcement while dragging, de Casteljau drawing, animation |
| `src/scene/curveExport.js` | Part D: JSON export |
| `src/render/` | WebGPU drawing: `mesh.js` (lit solid meshes), `axesObject.js`, `colourObject.js` (lines / thick curves), shaders |
| `src/ui/` | panel, frame-time counter, pointer events (provided) |
| `curves/` | exported curve JSON files |
| `screenshots/` | screenshots used in the report |

Conventions: right-handed world, angles in radians, matrices column-major
(`m[c*4 + r]`), vectors multiplied on the right (`M · p`), so `T·R·S` scales first.
The painting is the quad x ∈ [−a, a], y ∈ [−1, 1] at z = 0; "in front" is z > 0.
