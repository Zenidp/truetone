/**
 * Reads the garment colour out of a try-on render.
 *
 * This decodes JPEG in pure JavaScript rather than using a native image
 * library. `sharp` worked locally but cannot run here: Metro bundles it into
 * the serverless function and rewrites its `import.meta.url` to
 * `globalThis.__ExpoImportMetaRegistry.url`, which only exists inside Expo's
 * own server runtime. On Vercel that is undefined and the function dies before
 * any of our code runs.
 *
 * Cropping moved to the client for the same reason — expo-image-manipulator
 * does it natively on the phone and via canvas on the web, which is both
 * faster and better quality than anything done here would be.
 */
import jpeg from 'jpeg-js';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/**
 * Candidate patches where fabric is likely to sit in a chest-up render, inset
 * from the edges so background and arms stay out of the average.
 */
const FABRIC_CANDIDATES = [
  { left: 0.36, top: 0.86, width: 0.28, height: 0.09 },
  { left: 0.36, top: 0.78, width: 0.28, height: 0.08 },
  { left: 0.14, top: 0.84, width: 0.16, height: 0.09 },
  { left: 0.7, top: 0.84, width: 0.16, height: 0.09 },
];

interface Patch {
  rgb: RGB;
  spread: number;
}

/** Mean colour of a region plus how much the pixels vary within it. */
function measurePatch(
  image: { width: number; height: number; data: Buffer | Uint8Array },
  region: { left: number; top: number; width: number; height: number }
): Patch {
  const { width: W, height: H, data } = image;

  const x0 = Math.max(0, Math.round(W * region.left));
  const y0 = Math.max(0, Math.round(H * region.top));
  const x1 = Math.min(W, x0 + Math.round(W * region.width));
  const y1 = Math.min(H, y0 + Math.round(H * region.height));

  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;

  // Two passes: the mean first, then the spread around it. Sampling every
  // second pixel is plenty for an average over thousands of them and keeps the
  // function well inside its time budget.
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      n++;
    }
  }
  if (n === 0) throw new Error('empty sample region');

  const rgb = { r: sr / n, g: sg / n, b: sb / n };

  let variance = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4;
      variance +=
        (data[i] - rgb.r) ** 2 + (data[i + 1] - rgb.g) ** 2 + (data[i + 2] - rgb.b) ** 2;
    }
  }

  return { rgb, spread: Math.sqrt(variance / (n * 3)) };
}

/**
 * Reads the garment colour out of a render.
 *
 * Rather than trusting one fixed spot, several candidate patches are sampled
 * and the most *uniform* one wins. A patch of plain fabric has very low
 * variance; one that has caught a shadow edge, a fold, an arm or the
 * background does not. Picking by uniformity finds real fabric without needing
 * to know how the model framed the shot.
 */
export function sampleGarmentColor(bytes: Buffer): RGB {
  const image = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });

  const patches: Patch[] = [];
  for (const region of FABRIC_CANDIDATES) {
    try {
      patches.push(measurePatch(image, region));
    } catch {
      // A region that falls outside an unusually shaped render is simply skipped.
    }
  }

  if (patches.length === 0) throw new Error('could not sample the garment from the render');

  patches.sort((a, b) => a.spread - b.spread);
  return patches[0].rgb;
}
