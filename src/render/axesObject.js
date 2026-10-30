/**
 * AxesObject — draws three short coloured lines (x red, y green, z blue)
 * showing where a node's local coordinate frame is: its origin and axes.
 *
 * Same recipe as mesh.js, with two differences:
 *   - topology 'line-list': every 2 vertices make one line (not 3 → triangle)
 *   - depthCompare 'always': the axes are drawn ON TOP of everything, so you
 *     can still see them when the origin is inside an object.
 */
import axesWGSL from './shaders/axes.wgsl?raw';
import { createShader, fragmentConstants } from './shader.js';
import { DEPTH_FORMAT } from './renderer.js';
import { axes } from '../scene/geometry.js';
import * as mat4 from '../math/mat4.js';

const pipelines = new WeakMap();

function getPipeline(gpu) {
  const { device } = gpu;
  if (pipelines.has(device)) return pipelines.get(device);

  const module = createShader(device, axesWGSL, 'axes');
  const pipeline = device.createRenderPipeline({
    label: 'axes',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs',
      buffers: [{
        arrayStride: 6 * 4,                                       // x y z r g b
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
    primitive: { topology: 'line-list' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  pipelines.set(device, pipeline);
  return pipeline;
}

export class AxesObject {
  /** @param {object} gpu  @param {number} len  length of each axis line */
  constructor(gpu, len = 0.15) {
    const { device } = gpu;
    this.gpu = gpu;
    const data = axes(len);
    this.vertexCount = data.length / 6; // 6 vertices = 3 lines

    this.vertices = device.createBuffer({
      label: 'axes vertices',
      size: data.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.vertices, 0, data);

    this.uniforms = device.createBuffer({
      label: 'axes uniforms',
      size: 64, // one mat4x4f
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.pipeline = getPipeline(gpu);
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniforms } }],
    });
  }

  draw(pass, viewProj, world, renderer) {
    this.gpu.device.queue.writeBuffer(this.uniforms, 0, mat4.multiply(viewProj, world));
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.setVertexBuffer(0, this.vertices);
    pass.draw(this.vertexCount);
    renderer.countDraw(this.vertexCount);
  }
}
