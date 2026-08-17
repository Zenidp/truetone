/**
 * POST /api/tryon
 *
 * Body: { clothFileId, garmentId, skinHex, predictedScore? }
 *
 * Renders the garment onto the user with Apparel VTO, then measures the render:
 * the fabric's colour is read back out of the returned image and compared, in
 * CIELAB, against the skin tone the Facial Color Tones Analyzer measured.
 *
 * An earlier version re-ran Skin AI on the render and reported the change in
 * skin scores. Testing killed that: Apparel VTO replaces fabric without
 * relighting the face, so coral and teal both moved the scores by -1. The
 * measurement here is of something the garment genuinely does determine — how
 * its colour sits against the wearer's — and it is taken from the render the
 * user is actually looking at, not from the catalogue swatch that was sent in.
 */
import fs from 'node:fs';
import path from 'node:path';

import { garmentById } from '../../src/data/catalog';
import { deltaE2000, contrastRatio, rgbToLab } from '../../src/logic/colorSpace';
import { hexToRgb } from '../../src/logic/colorEngine';
import { sampleGarmentColor } from '../../src/server/imageOps';
import { createClothTask, pollTask, uploadImage, YouCamError } from '../../src/server/youcam';

/** Garment shots live in the repo, so a run never depends on an outside CDN. */
function readGarmentImage(fileName: string): Buffer {
  const p = path.join(process.cwd(), 'assets', 'garments', fileName);
  if (!fs.existsSync(p)) throw new YouCamError(`garment image missing: ${fileName}`);
  return fs.readFileSync(p);
}

const toHex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  '#' +
  [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export async function POST(request: Request): Promise<Response> {
  let clothFileId: string;
  let garmentId: string;
  let skinHex: string;

  try {
    const body = await request.json();
    ({ clothFileId, garmentId, skinHex } = body);
    if (!clothFileId || !garmentId || !skinHex) {
      return Response.json(
        { error: 'clothFileId, garmentId and skinHex are all required' },
        { status: 400 }
      );
    }
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const garment = garmentById(garmentId);
  if (!garment) return Response.json({ error: `unknown garment ${garmentId}` }, { status: 400 });

  try {
    /* --- render the user wearing this garment ------------------------ */
    const garmentFileId = await uploadImage('cloth-v4', readGarmentImage(garment.image));
    const taskId = await createClothTask(clothFileId, garmentFileId, garment.category);
    const vto = await pollTask('cloth-v4', taskId);

    const imageUrl = vto.outputs[0];
    if (!imageUrl) {
      return Response.json({ error: 'try-on produced no image', raw: vto.raw }, { status: 502 });
    }

    /* --- measure the fabric as rendered ------------------------------ */
    const rendered = Buffer.from(await (await fetch(imageUrl)).arrayBuffer());
    const fabricRgb = await sampleGarmentColor(rendered);

    const skinRgb = hexToRgb(skinHex);
    const fabricLab = rgbToLab(fabricRgb);
    const skinLab = rgbToLab(skinRgb);

    const measured = {
      /** The fabric colour as it actually appears on the body. */
      fabricHex: toHex(fabricRgb),
      /** The catalogue swatch that was sent in, for comparison. */
      swatchHex: garment.hex,
      /** Perceptual distance from the wearer's measured skin tone. */
      deltaE: Number(deltaE2000(skinLab, fabricLab).toFixed(1)),
      /** Luminance contrast between fabric and skin, 1..21. */
      contrast: Number(contrastRatio(skinRgb, fabricRgb).toFixed(2)),
      /** Lightness step between fabric and skin, in CIELAB L*. */
      lightnessStep: Number(Math.abs(fabricLab.L - skinLab.L).toFixed(1)),
      /** How far the render drifted from the swatch under scene lighting. */
      renderDrift: Number(deltaE2000(rgbToLab(hexToRgb(garment.hex)), fabricLab).toFixed(1)),
    };

    return Response.json({ garmentId, imageUrl, measured });
  } catch (e) {
    const err = e as YouCamError;
    return Response.json(
      { error: err.message, status: err.status, detail: err.body ?? null },
      { status: 502 }
    );
  }
}
