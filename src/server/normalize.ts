/**
 * Turns a YouCam Skin AI payload into the app's internal `SkinState`.
 *
 * Two things need normalising and both are easy to get wrong:
 *
 *  1. Naming. The API reports concerns under its own keys, and the HD and SD
 *     concern sets do not use identical names. The alias table below maps every
 *     spelling we have seen onto one internal key.
 *
 *  2. Polarity. Skin APIs conventionally report a *health* score where 100 is
 *     flawless, while this app reasons in *severity* where 100 is worst. Every
 *     value is flipped on the way in, so the rest of the codebase never has to
 *     wonder which direction a number points.
 */
import type { ConcernKey, SkinState } from '../logic/colorEngine';
import { healthToSeverity } from '../logic/colorEngine';

/**
 * The HD concern set prefixes every key with `hd_`, the SD set does not, and
 * results sometimes echo the request key verbatim. Strip the prefix so one
 * alias table serves both.
 */
function canonical(key: string): string {
  return key.toLowerCase().replace(/^(hd|sd)_/, '');
}

const ALIASES: Record<string, ConcernKey> = {
  redness: 'redness',
  red: 'redness',
  sensitivity: 'redness',
  dark_circle: 'darkCircle',
  darkcircle: 'darkCircle',
  dark_circles: 'darkCircle',
  radiance: 'radiance',
  brightness: 'radiance',
  dullness: 'radiance',
  skin_tone: 'radiance',
  texture: 'texture',
  skin_texture: 'texture',
  roughness: 'texture',
  spots: 'spots',
  spot: 'spots',
  pigmentation: 'spots',
  dark_spot: 'spots',
  age_spot: 'spots',
  oiliness: 'oiliness',
  oily: 'oiliness',
  shine: 'oiliness',
  acne: 'acne',
  pores: 'pores',
  pore: 'pores',
  wrinkles: 'wrinkles',
  wrinkle: 'wrinkles',
  eye_bag: 'eyeBag',
  eyebag: 'eyeBag',
  eye_bags: 'eyeBag',
  moisture: 'moisture',
  hydration: 'moisture',
  firmness: 'firmness',
};

/** Concerns the API scores as "more is worse" rather than "more is better". */
const ALREADY_SEVERITY = new Set<string>(['acne_count', 'spot_count', 'wrinkle_count']);

interface Found {
  key: ConcernKey;
  value: number;
  sourceKey: string;
}

/**
 * Walks the payload looking for anything that reads like a concern score.
 * A recursive search is used rather than a fixed path because the response
 * nests scores differently between the SD and HD result sets.
 */
function harvest(node: unknown, out: Found[], depth = 0): void {
  if (!node || depth > 8) return;

  if (Array.isArray(node)) {
    for (const item of node) harvest(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;

  const obj = node as Record<string, unknown>;

  // Shape A: { name: 'redness', score: 72 } / { concern: 'redness', value: 72 }
  const nameField = obj.name ?? obj.concern ?? obj.type ?? obj.id;
  const scoreField = obj.score ?? obj.value ?? obj.raw_score ?? obj.ui_score;
  if (typeof nameField === 'string' && typeof scoreField === 'number') {
    const key = ALIASES[canonical(nameField)];
    if (key) out.push({ key, value: scoreField, sourceKey: nameField });
  }

  // Shape B: { redness: 72, dark_circle: 48, ... }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number') {
      const key = ALIASES[canonical(k)];
      if (key) out.push({ key, value: v, sourceKey: k });
    } else {
      harvest(v, out, depth + 1);
    }
  }
}

export interface NormalizedSkin {
  skin: SkinState;
  /** Which API keys produced each value — surfaced in the app's debug panel. */
  provenance: Record<string, string>;
}

export function normalizeSkinResult(raw: unknown): NormalizedSkin {
  const found: Found[] = [];
  harvest(raw, found);

  const skin: SkinState = {};
  const provenance: Record<string, string> = {};

  for (const f of found) {
    // Scores can arrive 0..1 or 0..100; put everything on 0..100 first.
    const scaled = f.value <= 1 && f.value > 0 ? f.value * 100 : f.value;
    if (!Number.isFinite(scaled) || scaled < 0 || scaled > 100) continue;

    const severity = ALREADY_SEVERITY.has(f.sourceKey.toLowerCase())
      ? scaled
      : healthToSeverity(scaled);

    // Keep the worst reading when a concern appears more than once, so a
    // forgiving duplicate cannot mask a real problem.
    if (skin[f.key] == null || severity > (skin[f.key] as number)) {
      skin[f.key] = severity;
      provenance[f.key] = `${f.sourceKey}=${f.value}`;
    }
  }

  return { skin, provenance };
}

/**
 * The API scores concerns but does not name an undertone, so it is inferred
 * from the relationship between redness and sallowness. This is a starting
 * guess the user can override in the UI — it is never presented as fact.
 */
export function inferUndertone(skin: SkinState): 'cool' | 'warm' | 'neutral' {
  const red = skin.redness ?? 0;
  const dull = skin.radiance ?? 0;
  if (red - dull > 15) return 'cool';
  if (dull - red > 15) return 'warm';
  return 'neutral';
}
