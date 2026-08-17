/**
 * POST /api/analyze
 *
 * Body: { imageBase64: string }
 *
 * Reads the user with two YouCam APIs at once and returns a colour profile plus
 * a ranked palette:
 *
 *   Facial Color Tones Analyzer -> measured skin, hair, eye, brow, lip hex
 *   Skin AI                     -> what the skin is currently doing
 *
 * The photo is uploaded three times, because each endpoint wants something
 * different from it: Skin AI and the tone analyser both reject frames whose
 * face is small, while Apparel VTO needs the untouched frame so it has a body
 * to dress and shoulders to find. The cloth file id is returned so the try-on
 * step never re-uploads.
 */
import { CATALOG } from '../../src/data/catalog';
import { buildProfile, scoreGarment } from '../../src/logic/colorEngine';
import type { FacialColors } from '../../src/logic/colorEngine';
import { CROP_LADDER, cropToFace } from '../../src/server/imageOps';
import { fetchSkinReading } from '../../src/server/skinResult';
import {
  createSkinTask,
  createToneTask,
  FACE_TOO_SMALL,
  pollTask,
  uploadImage,
  YouCamError,
} from '../../src/server/youcam';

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

  const full = Buffer.from(imageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64');

  /**
   * Runs both analyses on a crop of the given width. Separated so it can be
   * retried tighter — the APIs reject a face narrower than 60% of the frame,
   * and how tight a crop that needs depends on how far back the photo was taken.
   */
  async function analyseAt(zoom: number) {
    const faceCrop = await cropToFace(full, { zoom });

    const [skinFileId, toneFileId] = await Promise.all([
      uploadImage('skin-analysis', faceCrop),
      uploadImage('skin-tone-analysis', faceCrop),
    ]);

    // Both analyses are independent, so run them together rather than in turn.
    const [skinTaskId, toneTaskId] = await Promise.all([
      createSkinTask(skinFileId),
      createToneTask(toneFileId),
    ]);

    return Promise.all([
      pollTask('skin-analysis', skinTaskId),
      pollTask('skin-tone-analysis', toneTaskId),
    ]);
  }

  try {
    // Apparel VTO needs the untouched frame — it rejects a face crop with
    // error_no_shoulder — so the original is uploaded once, in parallel.
    const clothUpload = uploadImage('cloth', full);

    let skinTask;
    let toneTask;

    for (let i = 0; i < CROP_LADDER.length; i++) {
      try {
        [skinTask, toneTask] = await analyseAt(CROP_LADDER[i]);
        break;
      } catch (e) {
        const isFraming = String((e as Error).message).includes(FACE_TOO_SMALL);
        if (!isFraming || i === CROP_LADDER.length - 1) throw e;
        // Otherwise fall through and try a tighter crop.
      }
    }

    if (!skinTask || !toneTask) {
      return Response.json({ error: 'analysis did not complete' }, { status: 502 });
    }

    const clothFileId = await clothUpload;

    /* --- measured facial colours --------------------------------- */
    const color = toneTask.raw?.results?.color;
    if (!color?.skin_color) {
      return Response.json(
        { error: 'the tone analyser returned no facial colours', raw: toneTask.raw },
        { status: 502 }
      );
    }

    const colors: FacialColors = {
      skin: color.skin_color,
      hair: color.hair_color ?? '#000000',
      eye: color.eye_color ?? '#000000',
      eyebrow: color.eyebrow_color,
      lip: color.lip_color,
      hairName: color.hair_color_name,
      eyeName: color.eye_color_name,
    };

    /* --- current skin condition ---------------------------------- */
    const zipUrl = skinTask.outputs[0];
    if (!zipUrl) {
      return Response.json(
        { error: 'skin analysis returned no result archive', raw: skinTask.raw },
        { status: 502 }
      );
    }
    const reading = await fetchSkinReading(zipUrl);

    /* --- profile and palette ------------------------------------- */
    const profile = buildProfile(colors);

    const predictions = CATALOG.map((g) => {
      const v = scoreGarment(g.hex, profile, reading.skin);
      return { garmentId: g.id, score: v.score, deltaE: v.deltaE, reasons: v.reasons };
    }).sort((a, b) => b.score - a.score);

    return Response.json({
      clothFileId,
      colors,
      profile: {
        season: profile.season,
        undertone: profile.undertone,
        depth: profile.depth,
        contrast: profile.contrast,
        clarity: profile.clarity,
        notes: profile.notes,
        metrics: profile.metrics,
      },
      skin: reading.skin,
      masks: reading.masks,
      skinAge: reading.skinAge,
      overallHealth: reading.overallHealth,
      provenance: reading.provenance,
      faceQuality: toneTask.raw?.results?.face_quality ?? null,
      predictions,
    });
  } catch (e) {
    const err = e as YouCamError;
    // The retry marker is for this route's own logic, not for the user.
    const message = err.message.replace(new RegExp(`^${FACE_TOO_SMALL}:\\s*`), '');
    return Response.json(
      { error: message, status: err.status, detail: err.body ?? null },
      { status: 502 }
    );
  }
}
