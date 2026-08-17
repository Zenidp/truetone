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
 * The client sends two versions of the same photo, because each endpoint wants
 * something different from it: Skin AI and the tone analyser reject frames
 * whose face spans less than 60% of the width, while Apparel VTO needs the
 * untouched frame so it has a body to dress and shoulders to find. Cropping
 * happens on the client, where the platform's own image pipeline can do it
 * properly. The cloth file id is returned so the try-on step never re-uploads.
 */
import { CATALOG } from '../../src/data/catalog';
import { buildProfile, scoreGarment } from '../../src/logic/colorEngine';
import type { FacialColors } from '../../src/logic/colorEngine';

import { readSkinResult } from '../../src/server/skinResult';
import {
  createSkinTask,
  createToneTask,
  FACE_TOO_SMALL,
  pollTask,
  uploadImage,
  YouCamError,
} from '../../src/server/youcam';

const decode = (b64: string) =>
  Buffer.from(b64.replace(/^data:image\/\w+;base64,/, ''), 'base64');

export async function POST(request: Request): Promise<Response> {
  let full: Buffer;
  let faceCrop: Buffer;

  try {
    const body = await request.json();
    const { imageBase64, faceBase64 } = body ?? {};
    if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
      return Response.json({ error: 'imageBase64 is required' }, { status: 400 });
    }
    full = decode(imageBase64);
    // Older clients may not send a crop; the full frame is a poor substitute
    // but the API's own error message will say so clearly.
    faceCrop = typeof faceBase64 === 'string' && faceBase64.length > 100
      ? decode(faceBase64)
      : full;
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  try {
    // Apparel VTO needs the untouched frame — it rejects a face crop with
    // error_no_shoulder — so all three uploads run together.
    const [clothFileId, skinFileId, toneFileId] = await Promise.all([
      uploadImage('cloth-v4', full),
      uploadImage('skin-analysis', faceCrop),
      uploadImage('skin-tone-analysis', faceCrop),
    ]);

    // Both analyses are independent, so run them together rather than in turn.
    const [skinTaskId, toneTaskId] = await Promise.all([
      createSkinTask(skinFileId),
      createToneTask(toneFileId),
    ]);

    const [skinTask, toneTask] = await Promise.all([
      pollTask('skin-analysis', skinTaskId),
      pollTask('skin-tone-analysis', toneTaskId),
    ]);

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
    const reading = readSkinResult(skinTask.raw);
    if (Object.keys(reading.skin).length === 0) {
      return Response.json(
        { error: 'skin analysis returned no readable scores', raw: skinTask.raw },
        { status: 502 }
      );
    }

    /* --- profile and palette ------------------------------------- */
    const profile = buildProfile(colors);

    /* --- palette, scored twice ----------------------------------------
     * Once with the skin reading applied and once on colour geometry alone.
     * The difference is the honest answer to "what did Skin AI actually
     * contribute?" — and when a complexion is clear, the honest answer is
     * "very little", which the app says rather than hides.
     */
    const withSkin = CATALOG.map((g) => ({
      garmentId: g.id,
      ...scoreGarment(g.hex, profile, reading.skin),
    })).sort((a, b) => b.score - a.score);

    const colourOnly = CATALOG.map((g) => ({
      garmentId: g.id,
      ...scoreGarment(g.hex, profile, {}),
    })).sort((a, b) => b.score - a.score);

    const rankOf = (list: { garmentId: string }[], id: string) =>
      list.findIndex((x) => x.garmentId === id);

    const predictions = withSkin.map((p) => {
      const base = colourOnly.find((x) => x.garmentId === p.garmentId)!;
      return {
        garmentId: p.garmentId,
        score: p.score,
        deltaE: p.deltaE,
        reasons: p.reasons,
        /** Score this garment would get from colour geometry alone. */
        scoreWithoutSkin: base.score,
        /** Positions it moved once the skin reading was applied. */
        rankShift: rankOf(colourOnly, p.garmentId) - rankOf(withSkin, p.garmentId),
      };
    });

    const skinInfluence = {
      movedCount: predictions.filter((p) => p.rankShift !== 0).length,
      maxScoreShift: Math.max(
        ...predictions.map((p) => Math.abs(p.score - p.scoreWithoutSkin))
      ),
    };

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
      overlays: reading.overlays,
      skinAge: reading.skinAge,
      overallHealth: reading.overallHealth,
      provenance: reading.provenance,
      faceQuality: toneTask.raw?.results?.face_quality ?? null,
      predictions,
      skinInfluence,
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
