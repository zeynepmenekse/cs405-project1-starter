// Solid-coloured, simply lit meshes (Part A objects).
// Colours are LINEAR; toOutput() (from colour.wgsl) handles the sRGB step.

struct Uniforms {
  mvp: mat4x4f,     // P · V · M  — moves a vertex all the way to clip space
  model: mat4x4f,   // M          — used to turn the normal into world space
  color: vec4f,     // the object's base colour (linear RGB, alpha)
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VSOut {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
};

@vertex
fn vs(@location(0) pos: vec3f, @location(1) normal: vec3f) -> VSOut {
  var o: VSOut;
  o.position = u.mvp * vec4f(pos, 1.0);            // a point: w = 1
  // A normal is a direction: w = 0, so translation does not affect it.
  // (Exact for rotations and uniform scale; non-uniform scale would need (M⁻¹)ᵀ.)
  o.normal = (u.model * vec4f(normal, 0.0)).xyz;
  return o;
}

@fragment
fn fs(i: VSOut) -> @location(0) vec4f {
  let n = normalize(i.normal);
  let l = normalize(vec3f(0.4, 0.8, 0.6));         // direction TOWARDS the light
  let diffuse = max(dot(n, l), 0.0);               // Lambert: cos of the angle
  let colour = u.color.rgb * (0.25 + 0.75 * diffuse); // a little ambient + diffuse
  return toOutput(vec4f(colour, u.color.a));
}
