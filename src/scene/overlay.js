/**
 * Overlay2D — builds thick lines and dots that lie flat in the plane of the
 * painting (z = constant), as triangles for a ColourObject('triangle-list').
 *
 * WebGPU lines are always 1 pixel wide, so a thick line from a to b is drawn
 * as a thin rectangle: a and b pushed sideways by ± width/2 along the normal
 * n = (−dy, dx) / |d| of the direction d = b − a.
 */
export class Overlay2D {
  constructor(z = 0.004) {
    this.z = z;      // a little in front of the painting (z = 0) so it is not hidden by it
    this.out = [];
  }

  clear() { this.out.length = 0; return this; }

  /** One triangle with colour c. */
  #tri(a, b, c, col) {
    for (const p of [a, b, c]) this.out.push(p[0], p[1], this.z, col[0], col[1], col[2]);
  }

  /** Axis-aligned filled square of side `size` centred at p. */
  dot(p, size, col) {
    const h = size / 2;
    const A = [p[0] - h, p[1] - h], B = [p[0] + h, p[1] - h];
    const C = [p[0] + h, p[1] + h], D = [p[0] - h, p[1] + h];
    this.#tri(A, B, C, col);
    this.#tri(A, C, D, col);
    return this;
  }

  /** Thick straight line from a to b. */
  line(a, b, width, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return this;
    const nx = (-dy / len) * width / 2, ny = (dx / len) * width / 2;
    const A = [a[0] + nx, a[1] + ny], B = [a[0] - nx, a[1] - ny];
    const C = [b[0] - nx, b[1] - ny], D = [b[0] + nx, b[1] + ny];
    this.#tri(A, B, C, col);
    this.#tri(A, C, D, col);
    return this;
  }

  /** Thick line through a list of points; small dots fill the gaps at corners. */
  polyline(pts, width, col, closed = false) {
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) this.line(pts[i], pts[i + 1], width, col);
    if (closed && n > 2) this.line(pts[n - 1], pts[0], width, col);
    for (const p of pts) this.dot(p, width, col);
    return this;
  }

  /** Hollow square (for control points). */
  ring(p, size, width, col) {
    const h = size / 2;
    return this.polyline([[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h]], width, col, true);
  }

  data() { return new Float32Array(this.out); }
}
