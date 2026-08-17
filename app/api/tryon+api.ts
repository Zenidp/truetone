/**
 * POST /api/tryon
 *
 * Body: { fileId: string, garmentId: string, baseline: SkinState }
 *
 * This route is the whole point of the app. It does not just render a try-on —
 * it renders the try-on and then measures it:
 *
 *   Apparel VTO  ->  a render of the user wearing the garment
 *   Skin AI      ->  the same analysis, run again on that render
 *   diff         ->  what the garment actually did to how the skin reads
 *
 * Feeding one YouCam API's output into another's input is what turns two
 * separate features into a single instrument.
 */
import fs from 'node:fs';
import path from 'node:path';

import { garmentById } from '../../src/data/catalog';
import type { ConcernKey, SkinState } from '../../src/logic/colorEngine';
import { normalizeSkinResult } from '../../src/server/normalize';
import {
  createClothTask,
  createSkinTask,
  pollTask,
  uploadImage,
  YouCamError,
} from '../../src/server/youcam';

/** Concerns colour can plausibly move, weighted by how visible the shift is. */
const SCORED: { key: ConcernKey; weight: number }[] = [
  { key: 'redness', weight: 1.0 },
  { key: 'radiance', weight: 0.9 },
  { key: 'darkCircle', weight: 0.8 },
  { key: 'texture', weight: 0.4 },
  { key: 'oiliness', weight: 0.4 },
  { key: 'eyeBag', weight: 0.3 },
];

/** Garment shots live in the repo, so a run never depends on an outside CDN. */
function readGarmentImage(fileName: string): Buffer {
  const p = path.join(process.cwd(), 'assets', 'garments', fileName);
  if (!fs.existsSync(p)) throw new YouCamError(`garment image missing: ${fileName}`);
  return fs.readFileSync(p);
}

export async function POST(request: Request): Promise<Response> {
  let fileId: string;
  let garmentId: string;
  let baseline: SkinState;

  try {
    const body = await request.json();
    ({ fileId, garmentId, baseline } = body);
    if (!fileId || !garmentId || !baseline) {
      return Response.json(
        { error: 'fileId, garmentId and baseline are all required' },
        { status: 400 }
      );
    }
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const garment = garmentById(garmentId);
  if (!garment) return Response.json({ error: `unknown garment ${garmentId}` }, { status: 400 });

  try {
    /* --- 1. render the user wearing this garment --------------------- */
    const garmentFileId = await uploadImage('cloth', readGarmentImage(garment.image));
    const vtoTaskId = await createClothTask(fileId, garmentFileId, garment.category);
    const vto = await pollTask('cloth', vtoTaskId);

    const imageUrl = vto.outputs[0];
    if (!imageUrl) {
      return Response.json({ error: 'try-on produced no image', raw: vto.raw }, { status: 502 });
    }

    /* --- 2. run the same skin analysis on that render ----------------- */
    const rendered = Buffer.from(await (await fetch(imageUrl)).arrayBuffer());
    const renderFileId = await uploadImage('skin-analysis', rendered);
    const skinTaskId = await createSkinTask(renderFileId);
    const after = await pollTask('skin-analysis', skinTaskId);

    const { skin } = normalizeSkinResult(after.raw);

    if (Object.keys(skin).length === 0) {
      return Response.json(
        {
          error:
            'the render came back but Skin AI found no readable face in it — try a photo framed from the chest up',
          imageUrl,
        },
        { status: 422 }
      );
    }

    /* --- 3. what actually changed ------------------------------------ */
    const deltas: Partial<Record<ConcernKey, number>> = {};
    let weighted = 0;
    let totalWeight = 0;

    for (const { key, weight } of SCORED) {
      const before = baseline[key];
      const now = skin[key];
      if (before == null || now == null) continue;
      // Severity fell => the concern improved => positive delta.
      const d = before - now;
      deltas[key] = Math.round(d);
      weighted += d * weight;
      totalWeight += weight;
    }

    const overall = totalWeight > 0 ? Math.round((weighted / totalWeight) * 2.2) : 0;

    return Response.json({ garmentId, imageUrl, skin, deltas, overall });
  } catch (e) {
    const err = e as YouCamError;
    return Response.json(
      { error: err.message, status: err.status, detail: err.body ?? null },
      { status: 502 }
    );
  }
}
