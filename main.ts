// Cutest Kitten Picture Showdown: entry program.
// Paints "Mitten Thief" (a ginger kitten tucked into a knitted mitten on a snowy windowsill)
// with this repo's own SDF painter (art/), encodes it as PNG, checks the gate, and writes
// it to /output/entry.png. Pure Node 22, no dependencies, no network.
// Gate: a whole PNG or JPEG, at most 1 MiB and 1024 by 1024 pixels.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paint, stats, W, H } from "./art/kitten.ts";
import { encodePng } from "./art/png.ts";

const MAX_BYTES = 1_048_576;
const MAX_SIDE = 1024;

const t0 = performance.now();
const canvas = paint();
const t1 = performance.now();
const png = encodePng(W, H, canvas.toBytes());
const t2 = performance.now();

if (W > MAX_SIDE || H > MAX_SIDE) throw new Error(`picture is ${W}x${H}; the gate allows ${MAX_SIDE}x${MAX_SIDE}`);
if (png.length > MAX_BYTES) throw new Error(`picture is ${png.length} bytes; the gate allows ${MAX_BYTES}`);

const outDir = process.env.OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`painted ${W}x${H} in ${(t1 - t0).toFixed(0)} ms, encoded ${png.length} bytes in ${(t2 - t1).toFixed(0)} ms`);
console.log(`drawn: ${JSON.stringify(stats)}`);
