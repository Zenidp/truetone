/**
 * Reads a Skin AI result.
 *
 * v2.1 with `format: 'json'` returns the scores inline as a flat array and the
 * mask images as URLs, so nothing has to be downloaded and unpacked before the
 * app can be told anything. The earlier v2.0 path returned a ~1 MB ZIP that had
 * to be fetched, unzipped and composited server-side; this replaces all of it.
 *
 * Scores arrive as skin *health*, 0..100, where 100 is flawless. The app
 * reasons in severity, where 100 is worst, so everything is flipped on the way
 * in and the rest of the codebase never has to think about polarity.
 */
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
  hd_age_spot: 'spots',
  // SD spellings, in case the cheaper concern set is ever used.
  redness: 'redness',
  dark_circle_v2: 'darkCircle',
  radiance: 'radiance',
  texture: 'texture',
  oiliness: 'oiliness',
  eye_bag: 'eyeBag',
  age_spot: 'spots',
};

/** How many overlays to surface. More would only add weight to the response. */
const MAX_OVERLAYS = 3;

export interface SkinReading {
  skin: SkinState;
  /** Overall skin score the API reports, 0..100, higher is better. */
  overallHealth: number | null;
  /** The API's estimated skin age, when it returns one. */
  skinAge: number | null;
  /**
   * Concern -> URL of the mask already blended onto the analysed face, so the
   * user can see *where* a concern was found rather than only its score.
   * These links expire two hours after the task completes.
   */
  overlays: Partial<Record<ConcernKey, string>>;
  /** Which API key produced each value, surfaced in the app's debug view. */
  provenance: Record<string, string>;
}

interface OutputEntry {
  type?: string;
  region?: string;
  ui_score?: number;
  raw_score?: number;
  score?: number;
  mask_urls?: string[];
}

export function readSkinResult(raw: any): SkinReading {
  const output: OutputEntry[] = raw?.results?.output ?? [];

  const skin: SkinState = {};
  const provenance: Record<string, string> = {};
  const maskUrls: Partial<Record<ConcernKey, string>> = {};

  let overallHealth: number | null = null;
  let skinAge: number | null = null;

  for (const entry of output) {
    const type = entry.type;
    if (!type) continue;

    if (type === 'all') {
      if (typeof entry.score === 'number') overallHealth = entry.score;
      continue;
    }
    if (type === 'skin_age') {
      if (typeof entry.score === 'number') skinAge = entry.score;
      continue;
    }

    const key = KEY_MAP[type];
    if (!key) continue;

    // ui_score is the calibrated figure the API intends for display; raw_score
    // is the model's direct output. Prefer the former, fall back to the latter.
    const value = typeof entry.ui_score === 'number' ? entry.ui_score : entry.raw_score;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;

    const severity = healthToSeverity(value);

    // A concern can appear once per facial region; keep the worst reading so a
    // forgiving region cannot mask a real problem elsewhere on the face.
    if (skin[key] == null || severity > (skin[key] as number)) {
      skin[key] = severity;
      provenance[key] = `${type}${entry.region ? `.${entry.region}` : ''}=${Math.round(value)}`;
      if (entry.mask_urls?.[0]) maskUrls[key] = entry.mask_urls[0];
    }
  }

  // Only illustrate the concerns that are actually pronounced — an overlay of
  // something the user does not have is a blank picture of their face.
  const overlays: Partial<Record<ConcernKey, string>> = {};
  for (const key of (Object.keys(skin) as ConcernKey[])
    .filter((k) => maskUrls[k])
    .sort((a, b) => (skin[b] ?? 0) - (skin[a] ?? 0))
    .slice(0, MAX_OVERLAYS)) {
    overlays[key] = maskUrls[key];
  }

  return { skin, overallHealth, skinAge, overlays, provenance };
}
