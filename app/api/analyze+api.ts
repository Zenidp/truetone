/**
 * POST /api/analyze
 *
 * Body: { imageBase64: string }
 *
 * Runs YouCam Skin AI on the user's photo and returns the baseline reading,
 * plus the colour engine's prediction for every garment in the catalogue.
 *
 * The uploaded file_id comes back too, so the try-on step can reuse the photo
 * already sitting on YouCam's side instead of paying to upload it again.
 */
import { CATALOG } from '../../src/data/catalog';
import { predictColorEffect } from '../../src/logic/colorEngine';
import { inferUndertone, normalizeSkinResult } from '../../src/server/normalize';
import { createSkinTask, pollTask, uploadImage, YouCamError } from '../../src/server/youcam';

export async function POST(request: Request): Promise<Response> {
  let imageBase64: string;
  try {
    const body = await request.json();
    imageBase64 = body?.imageBase64;
    if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
      return Response.json({ error: 'imageBase64 is required' }, { status: 400 });
    }
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const bytes = Buffer.from(imageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64');

  try {
    const fileId = await uploadImage('skin-analysis', bytes);
    const taskId = await createSkinTask(fileId);
    const result = await pollTask('skin-analysis', taskId);

    const { skin, provenance } = normalizeSkinResult(result.raw);

    if (Object.keys(skin).length === 0) {
      // Say so rather than invent a reading from a payload we did not recognise.
      return Response.json(
        { error: 'no skin scores recognised in the API response', raw: result.raw },
        { status: 502 }
      );
    }

    const undertone = inferUndertone(skin);

    const predictions = CATALOG.map((g) => {
      const v = predictColorEffect(g.hex, skin, undertone);
      return { garmentId: g.id, score: v.score, reasons: v.reasons };
    }).sort((a, b) => b.score - a.score);

    return Response.json({ fileId, skin, undertone, provenance, predictions, raw: result.raw });
  } catch (e) {
    const err = e as YouCamError;
    return Response.json(
      { error: err.message, status: err.status, detail: err.body ?? null },
      { status: 502 }
    );
  }
}
