/**
 * MeshObject — draws one solid-coloured mesh (e.g. a cube from geometry.js).
 *
 * Built exactly like render/painting.js:
 *   vertex buffer → uniform buffer → bind group → pipeline → draw().
 *
 * Every object gets its OWN uniform buffer, because all queue.writeBuffer()
 * calls of a frame run before the draws: a shared buffer would make every
 * object use the last matrix written.
 */
import meshWGSL from './shaders/mesh.wgsl?raw';
import { createShader, fragmentConstants } from './shader.js';
import { DEPTH_FORMAT } from './renderer.js';
import * as mat4 from '../math/mat4.js';

// One pipeline is enough for every mesh object, so create it once per device.
const pipelines = new WeakMap();

function getPipeline(gpu) {
  const { device } = gpu;
  if (pipelines.has(device)) return pipelines.get(device);

  const module = createShader(device, meshWGSL, 'mesh');
  const pipeline = device.createRenderPipeline({
    label: 'mesh',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs',
      buffers: [{
        arrayStride: 6 * 4,                                   // x y z nx ny nz, 4 bytes each
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },     // position
          { shaderLocation: 1, offset: 3 * 4, format: 'float32x3' }, // normal
        ],
      }],
    },
    fragment: {
      module, entryPoint: 'fs',
      targets: [{ format: gpu.viewFormat }],
      constants: fragmentConstants(gpu),
    },
    primitive: { topology: 'triangle-list', cullMode: 'back' },   // skip faces turned away
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
  });
  pipelines.set(device, pipeline);
  return pipeline;
}

export class MeshObject {
  /**
   * @param {object} gpu        from initWebGPU()
   * @param {Float32Array} data interleaved [x, y, z, nx, ny, nz] per vertex
   * @param {number[]} color    linear RGB, e.g. [0.8, 0.3, 0.1]
   */
  constructor(gpu, data, color) {
    const { device } = gpu;
    this.gpu = gpu;
    this.vertexCount = data.length / 6;
    this.color = color;

    this.vertices = device.createBuffer({
      label: 'mesh vertices',
      size: data.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.vertices, 0, data);

    // Uniforms: mvp (16 floats) + model (16 floats) + colour (4 floats) = 36 floats = 144 bytes
    this.uniformData = new Float32Array(36);
    this.uniforms = device.createBuffer({
      label: 'mesh uniforms',
      size: this.uniformData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.pipeline = getPipeline(gpu);
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniforms } }],
    });
  }

  /**
   * @param {GPURenderPassEncoder} pass
   * @param {Float32Array} viewProj  P · V
   * @param {Float32Array} model     M (this object's world matrix)
   * @param {import('./renderer.js').Renderer} renderer  for the vertex counter
   */
  draw(pass, viewProj, model, renderer) {
    const mvp = mat4.multiply(viewProj, model);   // P · V · M
    this.uniformData.set(mvp, 0);                 // floats 0–15
    this.uniformData.set(model, 16);              // floats 16–31
    this.uniformData.set([...this.color, 1], 32); // floats 32–35
    this.gpu.device.queue.writeBuffer(this.uniforms, 0, this.uniformData);

    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.setVertexBuffer(0, this.vertices);
    pass.draw(this.vertexCount);
    renderer.countDraw(this.vertexCount);
  }
}
