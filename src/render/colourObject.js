/**
 * ColourObject — vertices with a colour each ([x, y, z, r, g, b]), whose data
 * can CHANGE every frame (curves you drag, the camera frustum, …).
 *
 * topology 'line-list'     every 2 vertices = one line (1 pixel wide)
 * topology 'triangle-list' every 3 vertices = one triangle (used for thick
 *                          curves: each line becomes a thin rectangle)
 *
 * Reuses the shader of the debug axes (axes.wgsl): position · mvp, colour.
 */
import axesWGSL from './shaders/axes.wgsl?raw';
import { createShader, fragmentConstants } from './shader.js';
import { DEPTH_FORMAT } from './renderer.js';
import * as mat4 from '../math/mat4.js';

const pipelines = new WeakMap(); // device → Map(topology → pipeline)

function getPipeline(gpu, topology) {
  const { device } = gpu;
  if (!pipelines.has(device)) pipelines.set(device, new Map());
  const cache = pipelines.get(device);
  if (cache.has(topology)) return cache.get(topology);

  const module = createShader(device, axesWGSL, 'colour');
  const pipeline = device.createRenderPipeline({
    label: `colour ${topology}`,
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs',
      buffers: [{
        arrayStride: 6 * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },     // position
          { shaderLocation: 1, offset: 3 * 4, format: 'float32x3' }, // colour
        ],
      }],
    },
    fragment: {
      module, entryPoint: 'fs',
      targets: [{ format: gpu.viewFormat }],
      constants: fragmentConstants(gpu),
    },
    primitive: { topology, cullMode: 'none' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
  });
  cache.set(topology, pipeline);
  return pipeline;
}

export class ColourObject {
  constructor(gpu, topology = 'line-list', capacity = 4096) {
    this.gpu = gpu;
    this.topology = topology;
    this.vertexCount = 0;
    this.#allocate(capacity);

    this.uniforms = gpu.device.createBuffer({
      label: 'colour uniforms',
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.pipeline = getPipeline(gpu, topology);
    this.bindGroup = gpu.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniforms } }],
    });
  }

  #allocate(vertices) {
    this.vertices?.destroy();
    this.capacity = vertices;
    this.vertices = this.gpu.device.createBuffer({
      label: 'colour vertices',
      size: vertices * 6 * 4,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
  }

  /** Replace the vertex data: a Float32Array of [x, y, z, r, g, b] per vertex. */
  setData(data) {
    this.vertexCount = data.length / 6;
    if (this.vertexCount > this.capacity) this.#allocate(Math.ceil(this.vertexCount * 1.5));
    if (this.vertexCount) this.gpu.device.queue.writeBuffer(this.vertices, 0, data);
  }

  draw(pass, viewProj, model, renderer) {
    if (!this.vertexCount) return;
    this.gpu.device.queue.writeBuffer(this.uniforms, 0, mat4.multiply(viewProj, model));
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.setVertexBuffer(0, this.vertices);
    pass.draw(this.vertexCount);
    renderer.countDraw(this.vertexCount);
  }
}
