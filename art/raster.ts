// Raster: a small signed-distance-field painter on a float RGB canvas.
// Every shape is a distance function; coverage comes from the distance, so edges are
// anti-aliased (soft = 1 px) or blurred (soft = many px) by the same code path.

export type RGB = [number, number, number];
export type Paint = RGB | ((x: number, y: number, d: number) => RGB);
export type SDF = (x: number, y: number) => number;
export type Box = [number, number, number, number];

export class Canvas {
  w: number;
  h: number;
  data: Float32Array;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Float32Array(w * h * 3);
  }

  // Paint every pixel of box whose SDF coverage is > 0, blended over what is there.
  fill(box: Box, sdf: SDF, paint: Paint, alpha = 1, soft = 1): void {
    const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1]));
    const x1 = Math.min(this.w - 1, Math.ceil(box[2])), y1 = Math.min(this.h - 1, Math.ceil(box[3]));
    const fixed = typeof paint === "function" ? null : paint;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const d = sdf(px, py);
        const cov = clamp(0.5 - d / soft, 0, 1);
        if (cov <= 0) continue;
        const c = fixed ?? (paint as Exclude<Paint, RGB>)(px, py, d);
        const a = cov * alpha;
        const i = (y * this.w + x) * 3;
        this.data[i] += (c[0] - this.data[i]) * a;
        this.data[i + 1] += (c[1] - this.data[i + 1]) * a;
        this.data[i + 2] += (c[2] - this.data[i + 2]) * a;
      }
    }
  }

  // Additive light: adds colour * falloff, used for glows and bokeh.
  glow(cx: number, cy: number, r: number, c: RGB, strength: number): void {
    const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        if (t >= 1) continue;
        const f = (1 - t) * (1 - t) * strength;
        const i = (y * this.w + x) * 3;
        this.data[i] += c[0] * f;
        this.data[i + 1] += c[1] * f;
        this.data[i + 2] += c[2] * f;
      }
    }
  }

  // Map every pixel through f (colour grading, vignette).
  map(f: (x: number, y: number, c: RGB) => RGB): void {
    const c: RGB = [0, 0, 0];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 3;
        c[0] = this.data[i]; c[1] = this.data[i + 1]; c[2] = this.data[i + 2];
        const o = f(x + 0.5, y + 0.5, c);
        this.data[i] = o[0]; this.data[i + 1] = o[1]; this.data[i + 2] = o[2];
      }
    }
  }

  sample(x: number, y: number): RGB {
    const xi = clamp(Math.floor(x), 0, this.w - 1), yi = clamp(Math.floor(y), 0, this.h - 1);
    const i = (yi * this.w + xi) * 3;
    return [this.data[i], this.data[i + 1], this.data[i + 2]];
  }

  toBytes(): Uint8Array {
    const out = new Uint8Array(this.w * this.h * 3);
    for (let i = 0; i < out.length; i++) out[i] = clamp(Math.round(this.data[i]), 0, 255);
    return out;
  }
}

// ---- maths ----
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---- distance functions ----
export const sdCircle = (cx: number, cy: number, r: number): SDF => (x, y) => Math.hypot(x - cx, y - cy) - r;

// Ellipse distance (Inigo Quilez's first-order approximation, good for anti-aliasing).
export function sdEllipse(cx: number, cy: number, rx: number, ry: number, rot = 0): SDF {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  return (x, y) => {
    const dx = x - cx, dy = y - cy;
    const px = dx * cs + dy * sn, py = -dx * sn + dy * cs;
    const k0 = Math.hypot(px / rx, py / ry);
    const k1 = Math.hypot(px / (rx * rx), py / (ry * ry));
    return k1 === 0 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
  };
}

export function sdSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay || 1), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

export function sdRoundBox(cx: number, cy: number, hw: number, hh: number, r: number): SDF {
  return (x, y) => {
    const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
}

// Triangle distance (exact, after Inigo Quilez), minus r to round its corners.
export function sdTriangle(a: [number, number], b: [number, number], c: [number, number], r = 0): SDF {
  return (x, y) => {
    const e0x = b[0] - a[0], e0y = b[1] - a[1], e1x = c[0] - b[0], e1y = c[1] - b[1], e2x = a[0] - c[0], e2y = a[1] - c[1];
    const v0x = x - a[0], v0y = y - a[1], v1x = x - b[0], v1y = y - b[1], v2x = x - c[0], v2y = y - c[1];
    const h0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
    const h1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
    const h2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
    const p0x = v0x - e0x * h0, p0y = v0y - e0y * h0;
    const p1x = v1x - e1x * h1, p1y = v1y - e1y * h1;
    const p2x = v2x - e2x * h2, p2y = v2y - e2y * h2;
    const s = Math.sign(e0x * e2y - e0y * e2x);
    const d0 = p0x * p0x + p0y * p0y, s0 = s * (v0x * e0y - v0y * e0x);
    const d1 = p1x * p1x + p1y * p1y, s1 = s * (v1x * e1y - v1y * e1x);
    const d2 = p2x * p2x + p2y * p2y, s2 = s * (v2x * e2y - v2y * e2x);
    const d = Math.min(d0, d1, d2);
    const sg = Math.min(s0, s1, s2);
    return -Math.sqrt(d) * Math.sign(sg) - r;
  };
}

// Distance to a polyline stroke of half-width hw.
export function sdPolyline(pts: Array<[number, number]>, hw: number): SDF {
  return (x, y) => {
    let d = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, sdSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    return d - hw;
  };
}

// Quadratic Bezier sampled to a polyline.
export function bezier(a: [number, number], c: [number, number], b: [number, number], n = 16): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

export function boundsOf(pts: Array<[number, number]>, pad: number): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

// Smooth union: blends two distance fields with a rounded seam of size k.
export function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return mix(b, a, h) - k * h * (1 - h);
}

// ---- noise ----
function hash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function noise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

export function fbm(x: number, y: number, octaves = 4, seed = 0): number {
  let v = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) { v += amp * noise(x * f, y * f, seed + o * 17); norm += amp; amp *= 0.5; f *= 2; }
  return v / norm;
}

// Deterministic PRNG (mulberry32) so the picture is identical on every run.
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
