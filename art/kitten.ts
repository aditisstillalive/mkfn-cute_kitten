// "Mitten Thief": a ginger kitten that has crawled into a knitted mitten on a snowy windowsill,
// still holding the yarn it unravelled. Painted entirely with the SDF painter in raster.ts.
import type { RGB, SDF, Box } from "./raster.ts";
import {
  Canvas, clamp, mix, mixRGB, scale, smoothstep, sdCircle, sdEllipse, sdRoundBox,
  sdTriangle, sdPolyline, bezier, boundsOf, smin, fbm, noise, rng,
} from "./raster.ts";

export const W = 1024;
export const H = 1024;

// What was drawn, for the run log.
export const stats = { snowflakes: 0, houses: 0, bulbs: 0, knitStitches: 0, yarnWraps: 0, furStrands: 0, whiskers: 0 };

type P = [number, number];

// ---------- head frame: the kitten's head is tilted, so face features live in local coords ----------
const HEAD: P = [512, 432];
const TILT = -0.11; // radians; a slight, curious tilt
const cosT = Math.cos(TILT), sinT = Math.sin(TILT);
const toLocal = (x: number, y: number): P => {
  const dx = x - HEAD[0], dy = y - HEAD[1];
  return [dx * cosT + dy * sinT, -dx * sinT + dy * cosT];
};
const toWorld = (lx: number, ly: number): P => [HEAD[0] + lx * cosT - ly * sinT, HEAD[1] + lx * sinT + ly * cosT];
const local = (f: SDF): SDF => (x, y) => { const [lx, ly] = toLocal(x, y); return f(lx, ly); };
const worldPts = (pts: P[]): P[] => pts.map(([x, y]) => toWorld(x, y));
const localBox = (cx: number, cy: number, r: number): Box => { const [x, y] = toWorld(cx, cy); return [x - r, y - r, x + r, y + r]; };

// ---------- palette ----------
const GINGER_DARK: RGB = [196, 108, 48];
const GINGER: RGB = [232, 150, 78];
const CREAM: RGB = [252, 236, 212];
const STRIPE: RGB = [170, 84, 36];
const PINK: RGB = [236, 138, 148];
const INNER_EAR: RGB = [240, 168, 170];
const MITTEN_RED: RGB = [186, 40, 48];
const KNIT_CREAM: RGB = [244, 232, 210];
const WOOD: RGB = [150, 96, 58];

// ---------- head shape ----------
const cranium = sdEllipse(0, -20, 222, 192);
const cheeks = sdEllipse(0, 92, 252, 122);
function headLocal(lx: number, ly: number): number {
  const a = Math.atan2(ly - 40, lx);
  const fuzz = (fbm(Math.cos(a) * 5 + 3, Math.sin(a) * 5 + 3, 3, 7) - 0.5) * 14;
  return smin(cranium(lx, ly), cheeks(lx, ly), 50) - fuzz;
}
const headWorld = local(headLocal);

// Fur colour in head-local coords: ginger crown, cream muzzle and chin, streaked along the fur flow.
function furColor(lx: number, ly: number): RGB {
  let c = mixRGB(GINGER_DARK, GINGER, smoothstep(-210, 120, ly));
  const muzzle = 1 - smoothstep(-40, 40, sdEllipse(0, 128, 118, 78)(lx, ly));
  const chin = smoothstep(120, 215, ly) * 0.75;
  c = mixRGB(c, CREAM, Math.max(muzzle, chin));
  const a = Math.atan2(ly - 100, lx), r = Math.hypot(lx, ly - 100);
  const streak = fbm(a * 16 + 40, r * 0.018, 3, 3);
  return scale(c, 0.82 + 0.34 * streak);
}

// Warm key light from the lamp (upper left), cool rim light from the window behind.
function shadeHead(lx: number, ly: number, c: RGB): RGB {
  const nx = lx / 275, ny = (ly - 30) / 255;
  const nz = Math.sqrt(Math.max(0.03, 1 - nx * nx - ny * ny));
  const diff = Math.max(0, -0.45 * nx - 0.55 * ny + 0.7 * nz);
  const k = 0.6 + 0.55 * diff;
  const rim = Math.pow(1 - nz, 3) * 0.55;
  return [c[0] * k + rim * 150, c[1] * k + rim * 172, c[2] * k + rim * 225];
}

// ---------- background: wall, dusk window, rooftops, snow, fairy lights ----------
function background(cv: Canvas): void {
  cv.fill([0, 0, W, H], () => -1, (x, y) => mixRGB([92, 58, 46], [132, 88, 64], smoothstep(900, 0, x + y * 0.3)));

  // window frame and glass
  cv.fill([40, 0, 984, 620], sdRoundBox(512, 305, 462, 300, 10), [118, 76, 48]);
  const glass = sdRoundBox(512, 305, 430, 272, 4);
  cv.fill([70, 20, 954, 590], glass, (_x, y) => mixRGB([24, 36, 84], [118, 108, 168], smoothstep(40, 560, y)));
  cv.glow(800, 150, 190, [70, 80, 120], 0.55);
  cv.fill([760, 110, 840, 190], sdCircle(800, 150, 28), [238, 236, 220], 1, 2.5);

  // distant snowy rooftops with lit windows
  const r = rng(11);
  let x = 70;
  while (x < 954) {
    const w = 70 + r() * 80, top = 430 + r() * 70, peak = top - 30 - r() * 35;
    const body = sdRoundBox(x + w / 2, (top + 600) / 2, w / 2, (600 - top) / 2, 2);
    const roof = sdTriangle([x - 6, top], [x + w + 6, top], [x + w / 2, peak]);
    const house: SDF = (px, py) => Math.max(Math.min(body(px, py), roof(px, py)), glass(px, py));
    cv.fill([x - 10, peak - 5, x + w + 10, 600], house, [38, 42, 78], 1, 2.2);
    const snow = sdPolyline([[x - 4, top + 2], [x + w / 2, peak + 3], [x + w + 4, top + 2]], 4);
    cv.fill([x - 12, peak - 8, x + w + 12, top + 10], (px, py) => Math.max(snow(px, py), glass(px, py)), [196, 206, 236], 0.9, 2.2);
    for (let k = 0; k < 2; k++) {
      if (r() < 0.35) continue;
      const wx = x + w * (0.3 + 0.4 * k), wy = top + 30 + r() * 30;
      if (glass(wx, wy) > -30) continue; // window and its glow must stay on the glass
      cv.fill([wx - 10, wy - 10, wx + 10, wy + 10], (px, py) => Math.max(sdRoundBox(wx, wy, 6, 8, 1)(px, py), glass(px, py)), [255, 204, 120], 0.95, 1.8);
      cv.glow(wx, wy, 28, [120, 80, 30], 0.5);
    }
    stats.houses++;
    x += w + 6 + r() * 20;
  }

  // falling snow, bigger flakes nearer and blurrier (outside the glass, so behind the muntins)
  const s = rng(5);
  for (let i = 0; i < 240; i++) {
    const fx = 75 + s() * 875, fy = 25 + s() * 560, fr = 1 + Math.pow(s(), 3) * 5;
    cv.fill([fx - 12, fy - 12, fx + 12, fy + 12], (px, py) => Math.max(sdCircle(fx, fy, fr)(px, py), glass(px, py)), [236, 240, 255], 0.55 + 0.4 * s(), 1 + fr * 0.6);
    stats.snowflakes++;
  }

  // muntins, over the snow
  cv.fill([500, 20, 524, 590], sdRoundBox(512, 305, 9, 272, 2), [110, 70, 44]);
  cv.fill([70, 296, 954, 316], sdRoundBox(512, 306, 430, 8, 2), [110, 70, 44]);

  // fairy lights along the top of the window
  const wire = bezier([30, 60], [512, 230], [994, 60], 40);
  cv.fill(boundsOf(wire, 4), sdPolyline(wire, 1.4), [46, 34, 28]);
  const warm: RGB[] = [[255, 196, 96], [255, 150, 90], [255, 226, 160]];
  for (let i = 1; i < 14; i++) {
    const t = i / 14, u = 1 - t;
    const bx = u * u * 30 + 2 * u * t * 512 + t * t * 994, by = u * u * 60 + 2 * u * t * 230 + t * t * 60 + 10;
    const c = warm[i % 3];
    cv.glow(bx, by, 70, scale(c, 0.55), 0.6);
    cv.fill([bx - 10, by - 12, bx + 10, by + 12], sdEllipse(bx, by, 6, 9), mixRGB(c, [255, 255, 240], 0.5), 1, 1.5);
    stats.bulbs++;
  }

  // windowsill
  cv.fill([0, 585, W, H], sdRoundBox(512, 810, 530, 225, 0), (px, py) => {
    const grain = fbm(px * 0.006, py * 0.09, 4, 21);
    return scale(mixRGB(WOOD, [104, 64, 40], smoothstep(600, 1024, py)), 0.8 + 0.4 * grain);
  });
  cv.fill([0, 586, W, 600], sdRoundBox(512, 593, 530, 4, 2), [214, 156, 104], 0.7, 1.5);
}

// ---------- the knitted mitten ----------
// One stockinette "V" stitch: two slanted legs; returns brightness 0..1 for a point in the cell.
const STITCH_W = 22, STITCH_H = 18;
function knit(x: number, y: number): number {
  const u = ((x % STITCH_W) + STITCH_W) % STITCH_W / STITCH_W - 0.5;
  const v = ((y % STITCH_H) + STITCH_H) % STITCH_H / STITCH_H - 0.5;
  let best = 0;
  for (const s of [-1, 1]) {
    const cx = u - s * 0.23, ang = s * 0.55;
    const px = cx * Math.cos(ang) + v * Math.sin(ang), py = -cx * Math.sin(ang) + v * Math.cos(ang);
    const k = (px / 0.22) ** 2 + (py / 0.56) ** 2;
    best = Math.max(best, 1 - k);
  }
  return clamp(best, 0, 1);
}

// Cream hearts knitted into a band of the red body (7x6 stitch chart, one 1 = cream stitch).
const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
function heartStitch(col: number, row: number): boolean {
  const c = ((col % 9) + 9) % 9 - 1, r = row;
  return r >= 0 && r < 6 && c >= 0 && c < 7 && HEART[r][c] === "1";
}

// Pass 2: a narrower body so the yarn ball has room on the sill.
const BODY: SDF = (x, y) => smin(sdEllipse(536, 872, 350, 196)(x, y), sdEllipse(862, 772, 92, 60, -0.65)(x, y), 40);
const CUFF = sdRoundBox(512, 668, 286, 62, 40);
const OPENING = sdEllipse(512, 624, 250, 46);

function mitten(cv: Canvas): void {
  // shadow on the sill
  cv.fill([90, 640, 980, 1024], sdEllipse(520, 900, 420, 150), [40, 22, 16], 0.45, 40);
  // body with heart band
  cv.fill([110, 650, 990, 1024], BODY, (x, y) => {
    // a centred trio of hearts: stitch columns 11..37 (three 9-stitch repeats around x = 536)
    const col = Math.floor(x / STITCH_W) - 11, row = Math.floor(y / STITCH_H) - 44;
    const base = col >= 0 && col < 27 && heartStitch(col, row) ? KNIT_CREAM : MITTEN_RED;
    const k = knit(x, y);
    // rounded body: lit from the upper left, falling off toward the edges and the sill
    const nx = (x - 536) / 380, ny = (y - 800) / 260, nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
    const shade = 0.45 + 0.75 * Math.max(0, -0.35 * nx - 0.45 * ny + 0.82 * nz);
    return scale(base, (0.62 + 0.45 * k) * shade + 0.08);
  });
  stats.knitStitches = Math.round((780 * 300) / (STITCH_W * STITCH_H));
  // cuff, ribbed
  cv.fill([220, 600, 804, 736], CUFF, (x, y) => {
    const rib = Math.pow(Math.cos((Math.PI * (x - 512)) / 13), 2);
    const lit = 0.75 + 0.3 * (1 - smoothstep(610, 730, y));
    return scale([164, 34, 42], (0.7 + 0.35 * rib) * lit);
  });
  // the dark inside of the mitten
  cv.fill([256, 574, 768, 674], OPENING, (x, y) => mixRGB([92, 28, 30], [36, 12, 14], 1 - smoothstep(0, 46, Math.hypot((x - 512) / 5.4, y - 624))));
}

// the front lip of the cuff, drawn again over the kitten so it sits inside the mitten
function cuffFront(cv: Canvas): void {
  cv.fill([220, 600, 804, 736], (x, y) => Math.max(CUFF(x, y), -OPENING(x, y)), (x, y) => {
    const rib = Math.pow(Math.cos((Math.PI * (x - 512)) / 13), 2);
    const lit = 0.8 + 0.3 * (1 - smoothstep(650, 730, y));
    return scale([170, 36, 44], (0.7 + 0.35 * rib) * lit);
  });
  // highlight along the rim
  const rim: P[] = [];
  for (let i = 0; i <= 40; i++) { const a = Math.PI * (i / 40); rim.push([512 - Math.cos(a) * 248, 624 + Math.sin(a) * 45]); }
  cv.fill(boundsOf(rim, 6), sdPolyline(rim, 2.5), [230, 110, 110], 0.5, 2);
}

// ---------- the kitten ----------
function ears(cv: Canvas): void {
  for (const s of [-1, 1]) {
    // Pass 2: ears shaded tip-to-base in their own right (they read as paper with the head's light).
    const outer = sdTriangle([s * -228, -40], [s * -70, -178], [s * -210, -306], 26);
    cv.fill(localBox(s * -160, -170, 190), local(outer), (x, y) => {
      const [lx, ly] = toLocal(x, y);
      const c = mixRGB([168, 86, 36], GINGER, smoothstep(-320, -80, ly));
      // lamp side: brighter toward the left on both ears (lx spans about -228..228 across the pair)
      const side = 0.75 + 0.35 * smoothstep(230, -230, lx);
      return scale(c, side * (0.85 + 0.25 * fbm(lx * 0.08, ly * 0.02, 2, 9)));
    }, 1, 1.5);
    // fur along the ear's two free edges, seeded on the rounded rim (the triangle is dilated by 26)
    const er = rng(s > 0 ? 41 : 43);
    const tip: P = [s * -210, -306], centroid: P = [s * -169, -175];
    for (let i = 0; i < 70; i++) {
      const t = er(), edge = er() < 0.5;
      const a: P = edge ? [s * -228, -40] : [s * -70, -178];
      let ox = -(tip[1] - a[1]), oy = tip[0] - a[0];
      const ol = Math.hypot(ox, oy);
      ox /= ol; oy /= ol;
      const ex = mix(a[0], tip[0], t), ey = mix(a[1], tip[1], t);
      if ((ex - centroid[0]) * ox + (ey - centroid[1]) * oy < 0) { ox = -ox; oy = -oy; } // point outward
      const bx = ex + ox * 26, by = ey + oy * 26;
      const len = 3 + er() * 5;
      const pts = worldPts([[bx - ox * 3, by - oy * 3], [bx + ox * len, by + oy * len]]);
      cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.7), mixRGB([168, 86, 36], [210, 128, 62], 1 - t), 0.5, 1);
      stats.furStrands++;
    }
    const inner = sdTriangle([s * -196, -80], [s * -104, -176], [s * -204, -282], 14);
    cv.fill(localBox(s * -160, -180, 150), local(inner), (x, y) => {
      const [, ly] = toLocal(x, y);
      return mixRGB(INNER_EAR, [196, 110, 116], smoothstep(-280, -90, ly));
    }, 0.95, 3);
    // white ear tufts
    const r = rng(s > 0 ? 31 : 37);
    for (let i = 0; i < 26; i++) {
      const bx = s * (-170 + r() * 40), by = -100 - r() * 40;
      const tx = bx + s * (-10 - r() * 30), ty = by - 60 - r() * 70;
      const pts = worldPts(bezier([bx, by], [bx + s * 8, (by + ty) / 2], [tx, ty], 6));
      cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.8), [255, 246, 236], 0.55, 1);
      stats.furStrands++;
    }
  }
}

function headAndFur(cv: Canvas): void {
  // chest fluff in the mitten opening, then the head
  cv.fill([300, 560, 724, 700], sdEllipse(512, 646, 180, 58), (x, y) => scale(CREAM, 0.7 - 0.25 * smoothstep(620, 680, y)), 1, 3);
  cv.fill([200, 80, 824, 720], headWorld, (x, y) => { const [lx, ly] = toLocal(x, y); return shadeHead(lx, ly, furColor(lx, ly)); }, 1, 1.5);

  // tabby markings: the forehead "M" and cheek stripes
  const stripes: P[][] = [
    [[-48, -178], [-40, -140], [-28, -98]], [[0, -198], [3, -150], [0, -106]], [[48, -178], [40, -140], [28, -98]],
    [[-96, -164], [-86, -140], [-72, -116]], [[96, -164], [86, -140], [72, -116]],
    [[-244, 40], [-212, 44], [-176, 58]], [[-248, 82], [-214, 84], [-182, 92]],
    [[244, 40], [212, 44], [176, 58]], [[248, 82], [214, 84], [182, 92]],
  ];
  for (const st of stripes) {
    const pts = worldPts(bezier(st[0], st[1], st[2], 10));
    cv.fill(boundsOf(pts, 24), (x, y) => Math.max(sdPolyline(pts, 8)(x, y), headWorld(x, y) + 4), STRIPE, 0.42, 7);
  }

  // fur strands across the face, flowing out from the nose and up over the crown
  const r = rng(99);
  for (let i = 0; i < 2600; i++) {
    const lx = (r() - 0.5) * 520, ly = -230 + r() * 450;
    if (headLocal(lx, ly) > -6) continue;
    if (Math.hypot((Math.abs(lx) - 96) / 74, (ly - 12) / 80) < 1) continue; // keep the eyes clean
    const dx = lx, dy = ly - 110, dl = Math.hypot(dx, dy) || 1;
    const len = 9 + r() * 10;
    const ex = lx + (dx / dl) * len + (r() - 0.5) * 4, ey = ly + (dy / dl) * len + (r() - 0.5) * 4;
    const base = shadeHead(lx, ly, furColor(lx, ly));
    const c = scale(base, r() < 0.5 ? 1.16 : 0.84);
    const pts = worldPts([[lx, ly], [ex, ey]]);
    cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.75), c, 0.38, 1);
    stats.furStrands++;
  }

  // fluffy silhouette: strands growing out of the head outline.
  // Pass 2: shorter, curlier and denser, swept back toward the crown, so it reads soft, not spiky.
  for (let i = 0; i < 1700; i++) {
    const a = (i / 1700) * Math.PI * 2 + r() * 0.01;
    const dx = Math.cos(a), dy = Math.sin(a);
    if (dy > 0.55) continue; // hidden in the mitten
    let lo = 20, hi = 420;
    for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (headLocal(dx * m, 40 + dy * m) < 0) lo = m; else hi = m; }
    const bx = dx * lo, by = 40 + dy * lo;
    const len = 5 + r() * 10, curl = (r() - 0.5) * 14 + dx * 4;
    const pts = worldPts(bezier([bx - dx * 10, by - dy * 10], [bx + dx * len * 0.5 - dy * curl, by + dy * len * 0.5 + dx * curl], [bx + dx * len - dy * curl, by + dy * len + dx * curl * 0.5], 6));
    cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.85), scale(shadeHead(bx * 0.97, by * 0.97, furColor(bx, by)), 0.95 + r() * 0.2), 0.55, 1);
    stats.furStrands++;
  }
}

function eyes(cv: Canvas): void {
  for (const s of [-1, 1]) {
    const cx = s * 96, cy = 12, rx = 64, ry = 70, rot = s * 0.08;
    cv.fill(localBox(cx, cy, 100), local(sdEllipse(cx, cy, rx + 18, ry + 14, rot)), [150, 78, 38], 0.35, 10);
    cv.fill(localBox(cx, cy, 80), local(sdEllipse(cx, cy, rx + 5, ry + 5, rot)), [34, 22, 18], 1, 1.5);
    const iris = sdEllipse(cx, cy, rx, ry, rot);
    cv.fill(localBox(cx, cy, 76), local(iris), (x, y) => {
      const [lx, ly] = toLocal(x, y);
      const nx = (lx - cx) / rx, ny = (ly - cy) / ry, t = Math.hypot(nx, ny);
      const fib = fbm(Math.atan2(ny, nx) * 9 + 20, t * 3, 3, 13);
      let c = mixRGB([168, 214, 230], [52, 116, 150], smoothstep(0.2, 0.95, t));
      c = scale(c, 0.85 + 0.3 * fib);
      c = mixRGB(c, [26, 54, 74], smoothstep(0.82, 1, t));
      c = scale(c, 1 + 0.25 * smoothstep(0, 0.9, ny));
      return scale(c, 1 - 0.45 * smoothstep(-0.1, -0.95, ny));
    }, 1, 1.2);
    cv.fill(localBox(cx, cy, 60), local(sdEllipse(cx + s * 3, cy + 6, 36, 47)), [14, 12, 18], 1, 1.4);
    // catch-lights: the lamp, a smaller bounce, and the window
    cv.fill(localBox(cx - 22, cy - 24, 24), local(sdCircle(cx - 22, cy - 26, 17)), [255, 255, 255], 0.96, 1.4);
    cv.fill(localBox(cx + 22, cy + 26, 12), local(sdCircle(cx + 22, cy + 27, 7)), [255, 255, 255], 0.88, 1.3);
    cv.fill(localBox(cx + 18, cy - 30, 14), local(sdRoundBox(cx + 18, cy - 32, 8, 7, 2)), [214, 230, 255], 0.5, 1.2);
  }
}

function face(cv: Canvas): void {
  // blush
  for (const s of [-1, 1]) cv.fill(localBox(s * 142, 112, 70), local(sdEllipse(s * 142, 112, 42, 24)), [246, 146, 146], 0.32, 16);
  // nose
  cv.fill(localBox(0, 98, 34), local(sdTriangle([-23, 87], [23, 87], [0, 110], 6)), (x, y) => {
    const [, ly] = toLocal(x, y);
    return mixRGB([248, 170, 176], PINK, smoothstep(82, 110, ly));
  }, 1, 1.3);
  cv.fill(localBox(-6, 91, 10), local(sdEllipse(-7, 91, 6, 3.5)), [255, 230, 232], 0.7, 1.5);
  // the tiny tongue ("mlem") and the mouth
  cv.fill(localBox(8, 139, 16), local(sdEllipse(8, 139, 9, 8)), [232, 112, 128], 1, 1.2);
  const mouth = [worldPts([[0, 111], [0, 124]]), worldPts(bezier([0, 124], [-11, 139], [-27, 130], 10)), worldPts(bezier([0, 124], [11, 139], [27, 130], 10))];
  for (const m of mouth) cv.fill(boundsOf(m, 4), sdPolyline(m, 1.5), [112, 58, 54], 1, 1.1);
  // whiskers and eyebrow whiskers
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const pts = worldPts(bezier([s * 58, 116 + k * 10], [s * 180, 100 + k * 20], [s * 310, 96 + k * 34], 14));
      cv.fill(boundsOf(pts, 3), sdPolyline(pts, 1.05), [255, 250, 242], 0.78, 1);
      stats.whiskers++;
    }
    for (let k = 0; k < 2; k++) {
      const pts = worldPts(bezier([s * (70 + k * 22), -62], [s * (110 + k * 22), -120], [s * (150 + k * 26), -150], 10));
      cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.8), [255, 248, 238], 0.6, 1);
      stats.whiskers++;
    }
  }
}

// Soft shadow where the head sinks into the mitten.
function sinkShadow(cv: Canvas): void {
  cv.fill([250, 590, 774, 700], sdEllipse(512, 652, 262, 34), [40, 14, 14], 0.55, 22);
}

function paws(cv: Canvas): void {
  for (const s of [-1, 1]) {
    const cx = 512 + s * 112, cy = 664;
    cv.fill([cx - 90, cy - 30, cx + 90, cy + 70], sdEllipse(cx, cy + 22, 66, 26), [60, 14, 18], 0.45, 12);
    const paw = sdEllipse(cx, cy, 62, 40);
    cv.fill([cx - 80, cy - 60, cx + 80, cy + 60], paw, (x, y) => {
      const k = 0.75 + 0.35 * (1 - smoothstep(cy - 40, cy + 40, y)) + 0.12 * (fbm(x * 0.15, y * 0.05, 2, 3) - 0.5);
      return scale(CREAM, k);
    }, 1, 1.5);
    for (const t of [-20, 20]) {
      const pts: P[] = [[cx + t, cy + 4], [cx + t * 1.1, cy + 36]];
      cv.fill(boundsOf(pts, 4), sdPolyline(pts, 1.4), [176, 136, 112], 0.6, 1.5);
    }
    const r = rng(s > 0 ? 3 : 4);
    for (let i = 0; i < 90; i++) {
      const a = Math.PI + r() * Math.PI, bx = cx + Math.cos(a) * 60, by = cy + Math.sin(a) * 38;
      const pts: P[] = [[bx, by], [bx + Math.cos(a) * (5 + r() * 7), by + Math.sin(a) * (5 + r() * 7)]];
      cv.fill(boundsOf(pts, 3), sdPolyline(pts, 0.8), [255, 246, 232], 0.6, 1);
      stats.furStrands++;
    }
  }
}

// A ball of teal yarn on the sill, its loose end trailing up to the kitten's paw.
function yarn(cv: Canvas): void {
  // Pass 2: in front of the mitten, lower left, so the ball and its strand are both visible.
  const cx = 112, cy = 918, R = 84;
  cv.fill([0, 960, 260, 1024], sdEllipse(cx + 14, 1000, 100, 20), [30, 16, 12], 0.5, 18);
  cv.fill([cx - R - 4, cy - R - 4, cx + R + 4, cy + R + 4], sdCircle(cx, cy, R), (x, y) => {
    const nx = (x - cx) / R, ny = (y - cy) / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    return scale([70, 150, 160], 0.45 + 0.7 * Math.max(0, -0.5 * nx - 0.5 * ny + 0.7 * nz));
  }, 1, 1.5);
  const r = rng(77);
  for (let i = 0; i < 70; i++) {
    const rot = r() * Math.PI, ry = R * (0.15 + r() * 0.8);
    const pts: P[] = [];
    for (let k = 0; k <= 36; k++) {
      const a = (k / 36) * Math.PI * 2, ex = Math.cos(a) * R * 0.97, ey = Math.sin(a) * ry;
      pts.push([cx + ex * Math.cos(rot) - ey * Math.sin(rot), cy + ex * Math.sin(rot) + ey * Math.cos(rot)]);
    }
    const lit = r() < 0.5 ? 1.25 : 0.8;
    cv.fill(boundsOf(pts, 4), (x, y) => Math.max(sdPolyline(pts, 1.8)(x, y), sdCircle(cx, cy, R - 1)(x, y)), (x, y) => {
      const nx = (x - cx) / R, ny = (y - cy) / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      return scale([84, 170, 180], lit * (0.45 + 0.7 * Math.max(0, -0.5 * nx - 0.5 * ny + 0.7 * nz)));
    }, 0.55, 1.2);
    stats.yarnWraps++;
  }
}

// The yarn's loose end, laid over the cuff and tucked under the kitten's left paw.
function yarnStrand(cv: Canvas): void {
  const strand = bezier([142, 842], [236, 690], [418, 668], 30);
  cv.fill(boundsOf(strand, 8), sdPolyline(strand, 2.6), [40, 20, 16], 0.35, 4);
  cv.fill(boundsOf(strand, 5), sdPolyline(strand, 2.4), [84, 170, 180], 1, 1.3);
}

// Lamp warmth, then a vignette that keeps the eye on the face.
function grade(cv: Canvas): void {
  cv.glow(-60, 180, 760, [70, 40, 12], 0.4);
  cv.map((x, y, c) => {
    const d = Math.hypot((x - 512) / 512, (y - 470) / 560);
    const v = 1 - 0.38 * smoothstep(0.55, 1.25, d);
    return [c[0] * v, c[1] * v * 0.99, c[2] * v * 0.97];
  });
}

export function paint(): Canvas {
  const cv = new Canvas(W, H);
  background(cv);
  mitten(cv);
  yarn(cv);
  ears(cv);
  headAndFur(cv);
  eyes(cv);
  face(cv);
  sinkShadow(cv);
  cuffFront(cv);
  yarnStrand(cv);
  paws(cv);
  grade(cv);
  return cv;
}

// keep noise/mix imported for callers that tweak the scene
export { noise, mix };
