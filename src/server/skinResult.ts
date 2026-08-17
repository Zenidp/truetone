/**
 * Unpacks a Skin AI result.
 *
 * The task does not return scores inline — it returns a URL to a ZIP holding
 * `skinanalysisResult/score_info.json`, one mask PNG per requested concern, and
 * the resized source image. This module fetches that archive, reads the scores
 * out of it, and converts them to the app's internal severity scale.
 *
 * Scores arrive as skin *health*, 0..100, where 100 is flawless. The app
 * reasons in severity, where 100 is worst, so everything is flipped on the way
 * in and the rest of the codebase never has to think about polarity.
 */
import { unzipSync } from 'fflate';

import type { ConcernKey, SkinState } from '../logic/colorEngine';
import { healthToSeverity } from '../logic/colorEngine';

const KEY_MAP: Record<string, ConcernKey> = {
  hd_redness: 'redness',
  hd_dark_circle: 'darkCircle',
  hd_radiance: 'radiance',
  hd_texture: 'texture',
  hd_oiliness: 'oiliness',
  hd_eye_bag: 'eyeBag',
  hd_acne: 'acne',
  hd_pore: 'pores',
  hd_wrinkle: 'wrinkles',
  hd_moisture: 'moisture',
  hd_firmness: 'firmness',
  // SD spellings, in case the cheaper concern set is ever used.
  redness: 'redness',
  radiance: 'radiance',
  texture: 'texture',
  oiliness: 'oiliness',
  eye_bag: 'eyeBag',
  age_spot: 'spots',
};

export interface SkinReading {
  skin: SkinState;
  /** Overall skin score the API reports, 0..100, higher is better. */
  overallHealth: number | null;
  /** The API's estimated skin age, when it returns one. */
  skinAge: number | null;
  /** Concern -> data: URI of the mask overlay, for showing what was measured. */
  masks: Partial<Record<ConcernKey, string>>;
  /** Which API key produced each value, surfaced in the app's debug view. */
  provenance: Record<string, string>;
}

/**
 * Some concerns report a flat `{raw_score, ui_score}`; texture nests the same
 * shape one level down under `whole`. Both are handled rather than special
 * casing texture, since other concerns use the nested form too.
 */
function readScore(node: any): { score: number; maskName?: string } | null {
  if (!node || typeof node !== 'object') return null;

  if (typeof node.ui_score === 'number' || typeof node.raw_score === 'number') {
    return {
      score: typeof node.ui_score === 'number' ? node.ui_score : node.raw_score,
      maskName: node.output_mask_name,
    };
  }

  for (const child of Object.values(node)) {
    const found = readScore(child);
    if (found) return found;
  }
  return null;
}

export async function fetchSkinReading(zipUrl: string): Promise<SkinReading> {
  const res = await fetch(zipUrl);
  if (!res.ok) throw new Error(`could not download skin result (${res.status})`);

  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));

  // Entries are prefixed with a folder name, so match on the tail.
  const scoreEntry = Object.keys(files).find((f) => f.endsWith('score_info.json'));
  if (!scoreEntry) throw new Error('skin result archive had no score_info.json');

  const info = JSON.parse(Buffer.from(files[scoreEntry]).toString('utf8'));

  const skin: SkinState = {};
  const masks: Partial<Record<ConcernKey, string>> = {};
  const provenance: Record<string, string> = {};

  for (const [apiKey, node] of Object.entries(info)) {
    const key = KEY_MAP[apiKey];
    if (!key) continue;

    const found = readScore(node);
    if (!found || !Number.isFinite(found.score)) continue;

    skin[key] = healthToSeverity(found.score);
    provenance[key] = `${apiKey}.ui_score=${Math.round(found.score)}`;

    if (found.maskName) {
      const maskEntry = Object.keys(files).find((f) => f.endsWith(found.maskName!));
      if (maskEntry) {
        masks[key] = `data:image/png;base64,${Buffer.from(files[maskEntry]).toString('base64')}`;
      }
    }
  }

  return {
    skin,
    overallHealth: typeof info?.all?.score === 'number' ? info.all.score : null,
    skinAge: typeof info?.skin_age === 'number' ? info.skin_age : null,
    masks,
    provenance,
  };
}
