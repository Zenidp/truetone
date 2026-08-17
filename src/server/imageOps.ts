/**
 * Image preparation.
 *
 * The two YouCam APIs want opposite things from the same photo:
 *
 *   Apparel VTO  needs the body in frame, so it gets the picture untouched.
 *   Skin AI      rejects anything whose face is small in the frame
 *                (`error_src_face_too_small`), so it gets a tight crop.
 *
 * A chest-up selfie that looks perfectly reasonable fails Skin AI outright
 * without this step, so cropping is part of the pipeline rather than a
 * fallback.
 */
import sharp from 'sharp';

/** The HD concern set wants at least this on the short side. */
const MIN_SHORT_SIDE = 1080;

/**
 * Crop widths to try, in order. The first is right for a normal chest-up
 * selfie; the tighter one rescues a photo taken further back.
 */
export const CROP_LADDER = [0.55, 0.38];

export interface CropOptions {
  /** Fraction of the frame to keep. Smaller = tighter on the face. */
  zoom?: number;
  /** Where the crop window starts vertically, as a fraction of height. */
  topBias?: number;
}

/**
 * Keeps a centred window of the frame, biased upward to where a face sits in a
 * portrait, then upscales it past the resolution floor.
 *
 * Both Skin AI and the tone analyser require the face to span more than 60% of
 * the image width, and an ordinary arm's-length selfie is nowhere near that —
 * which is why this runs on every photo rather than only as a fallback.
 *
 * It is a heuristic, not face detection: none of the analysis endpoints return
 * a bounding box, and the ones that could describe a face demand the same 60%
 * framing to run at all. So the crop assumes a roughly centred, upright subject
 * — what the capture screen asks for — and the caller retries tighter if the
 * API still says the face is too small.
 */
export async function cropToFace(bytes: Buffer, opts: CropOptions = {}): Promise<Buffer> {
  const { zoom = 0.55, topBias = 0.08 } = opts;

  const meta = await sharp(bytes).metadata();
  const { width, height } = meta;
  if (!width || !height) return bytes;

  const cropW = Math.round(width * zoom);
  const top = Math.round(height * topBias);
  const cropH = Math.min(Math.round(height * zoom), height - top);
  const left = Math.round((width - cropW) / 2);

  const scale = Math.max(1, MIN_SHORT_SIDE / Math.min(cropW, cropH));

  return sharp(bytes)
    .extract({ left, top, width: cropW, height: cropH })
    .resize(Math.round(cropW * scale), Math.round(cropH * scale), { kernel: 'lanczos3' })
    .jpeg({ quality: 95 })
    .toBuffer();
}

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

/**
 * Reads the garment colour out of a render.
 *
 * Rather than trusting one fixed spot, several candidate patches are sampled
 * and the most *uniform* one wins. A patch of plain fabric has very low
 * variance; one that has caught a shadow edge, a fold, an arm or the
 * background does not. Picking by uniformity finds real fabric without needing
 * to know how the model framed the shot.
 */
export async function sampleGarmentColor(bytes: Buffer): Promise<RGB> {
  const results = await Promise.all(
    FABRIC_CANDIDATES.map(async (region) => {
      try {
        return await sampleRegionWithSpread(bytes, region);
      } catch {
        return null;
      }
    })
  );

  const usable = results.filter((r): r is { rgb: RGB; spread: number } => r !== null);
  if (usable.length === 0) throw new Error('could not sample the garment from the render');

  usable.sort((a, b) => a.spread - b.spread);
  return usable[0].rgb;
}

/** Mean colour of a region plus how much the pixels vary within it. */
async function sampleRegionWithSpread(
  bytes: Buffer,
  region: { left: number; top: number; width: number; height: number }
): Promise<{ rgb: RGB; spread: number }> {
  const meta = await sharp(bytes).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  if (!W || !H) throw new Error('could not read image dimensions');

  // sharp's stats() reads the *input* image and ignores operations queued ahead
  // of it, so the crop must be materialised into its own buffer first. Chaining
  // .extract().stats() silently returns whole-image averages instead.
  const patch = await sharp(bytes)
    .extract({
      left: Math.round(W * region.left),
      top: Math.round(H * region.top),
      width: Math.max(1, Math.round(W * region.width)),
      height: Math.max(1, Math.round(H * region.height)),
    })
    .toBuffer();

  const stats = await sharp(patch).stats();
  const [r, g, b] = stats.channels;

  return {
    rgb: { r: r.mean, g: g.mean, b: b.mean },
    spread: (r.stdev + g.stdev + b.stdev) / 3,
  };
}

/** Raises an image to the resolution floor without cropping anything away. */
export async function upscaleToMinimum(bytes: Buffer): Promise<Buffer> {
  const { width, height } = await sharp(bytes).metadata();
  if (!width || !height) return bytes;

  const shortSide = Math.min(width, height);
  if (shortSide >= MIN_SHORT_SIDE) return bytes;

  const scale = MIN_SHORT_SIDE / shortSide;
  return sharp(bytes)
    .resize(Math.round(width * scale), Math.round(height * scale), { kernel: 'lanczos3' })
    .jpeg({ quality: 95 })
    .toBuffer();
}
