/**
 * TrueTone color engine.
 *
 * This is the part that is *not* an API call. YouCam Skin AI tells us what a
 * face is actually doing (how red, how dull, how shadowed). This module turns
 * that into a prediction about garment colour: which hues, worn against the
 * neck and chest, will make those specific concerns read better or worse to
 * the eye.
 *
 * The predictions made here are later checked against reality — we re-run Skin
 * AI on the Apparel VTO render and compare. So these rules are a hypothesis the
 * app holds itself accountable to, not decoration.
 */

/** Severity of a concern, 0..100, where higher always means "more of a problem". */
export type Severity = number;

export type ConcernKey =
  | 'redness'
  | 'darkCircle'
  | 'radiance'
  | 'texture'
  | 'spots'
  | 'oiliness'
  | 'acne'
  | 'pores'
  | 'wrinkles'
  | 'eyeBag'
  | 'moisture'
  | 'firmness';

/** Normalised skin state. Every value is a severity: higher = worse. */
export type SkinState = Partial<Record<ConcernKey, Severity>>;

export type Undertone = 'cool' | 'warm' | 'neutral';

export interface HSL {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

/* ------------------------------------------------------------------ */
/* colour utilities                                                    */
/* ------------------------------------------------------------------ */

export function hexToHsl(hex: string): HSL {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) return { h: 0, s: 0, l: l * 100 };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  return { h: h * 360, s: s * 100, l: l * 100 };
}

/** Shortest distance between two hues on the colour wheel, 0..180. */
function hueDistance(a: number, b: number): number {
  const d = Math.abs(((a % 360) + 360) % 360 - ((b % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/**
 * How strongly a hue sits inside a band, 1 at the centre falling to 0 at the
 * edge. Bands are soft on purpose — colour perception has no hard borders, and
 * a cliff edge would make two near-identical shirts score very differently.
 */
function bandWeight(hue: number, center: number, halfWidth: number): number {
  const d = hueDistance(hue, center);
  if (d >= halfWidth) return 0;
  return 1 - d / halfWidth;
}

/** Rescale a severity into a 0..1 influence, ignoring anything mild. */
function pressure(sev: Severity | undefined, floor = 25): number {
  if (sev == null) return 0;
  if (sev <= floor) return 0;
  return Math.min(1, (sev - floor) / (100 - floor));
}

/* ------------------------------------------------------------------ */
/* the rules                                                           */
/* ------------------------------------------------------------------ */

export interface ColorVerdict {
  /** Predicted effect on how the skin reads, roughly -100..+100. */
  score: number;
  /** Plain-language reasons, strongest first — shown to the user verbatim. */
  reasons: string[];
}

interface Rule {
  concern: ConcernKey;
  /** Returns signed contribution before severity weighting, plus a reason. */
  apply: (c: HSL, undertone: Undertone) => { delta: number; reason: string } | null;
}

const RULES: Rule[] = [
  {
    // Red garments push reflected red light onto skin that is already flushed.
    // The opposite side of the wheel — sage, teal, cool green — visually
    // cancels it, which is why dermatology clinics use green-tinted concealer.
    concern: 'redness',
    apply: (c) => {
      const warmRed = Math.max(bandWeight(c.h, 0, 45), bandWeight(c.h, 350, 40));
      const green = bandWeight(c.h, 150, 60);
      const sat = c.s / 100;

      if (warmRed > 0 && sat > 0.25) {
        return {
          delta: -70 * warmRed * sat,
          reason: 'Reds and corals bounce warm light onto skin that is already flushed, so redness reads stronger.',
        };
      }
      if (green > 0) {
        return {
          delta: 60 * green * Math.min(1, 0.4 + sat),
          reason: 'Green-teal sits opposite red on the colour wheel and visually cancels flushing.',
        };
      }
      return null;
    },
  },
  {
    // Sallow, low-radiance skin is already yellow-leaning. Olive and mustard
    // sit on the same axis and remove the contrast that made skin look clear.
    concern: 'radiance',
    apply: (c) => {
      const olive = bandWeight(c.h, 65, 40);
      const jewel = Math.max(bandWeight(c.h, 200, 45), bandWeight(c.h, 285, 45));
      const sat = c.s / 100;

      if (olive > 0 && sat > 0.2) {
        return {
          delta: -65 * olive * sat,
          reason: 'Mustard and olive share the yellow axis with dull skin, flattening it further.',
        };
      }
      if (jewel > 0 && sat > 0.35) {
        return {
          delta: 55 * jewel * sat,
          reason: 'Clear jewel tones give dull skin a contrast edge, so it reads brighter by comparison.',
        };
      }
      return null;
    },
  },
  {
    // Value, not hue. Light fabric near the collarbone acts as a bounce card
    // and fills under-eye shadow; near-black deepens it.
    concern: 'darkCircle',
    apply: (c) => {
      if (c.l < 25) {
        return {
          delta: -55 * (1 - c.l / 25),
          reason: 'Very dark fabric absorbs the upward bounce light that would otherwise fill under-eye shadow.',
        };
      }
      if (c.l > 60) {
        return {
          delta: 45 * Math.min(1, (c.l - 60) / 30),
          reason: 'Light fabric reflects light up into the eye socket, softening shadow.',
        };
      }
      return null;
    },
  },
  {
    // Pigmentation is a contrast problem. Extremes at either end of the value
    // scale raise the contrast the eye uses to pick spots out.
    concern: 'spots',
    apply: (c) => {
      const extreme = c.l > 88 || c.l < 12;
      if (extreme) {
        return {
          delta: -40,
          reason: 'Stark white or black raises overall contrast, which makes uneven pigment easier to notice.',
        };
      }
      if (c.l >= 35 && c.l <= 65 && c.s <= 55) {
        return {
          delta: 35,
          reason: 'Mid-tone, softly saturated colour lowers contrast so pigment blends instead of standing out.',
        };
      }
      return null;
    },
  },
  {
    // Shine is specular. Pale, high-reflectance fabric throws more light at an
    // already reflective face; deeper matte tones absorb it.
    concern: 'oiliness',
    apply: (c) => {
      if (c.l > 78) {
        return {
          delta: -35 * Math.min(1, (c.l - 78) / 22),
          reason: 'Pale fabric throws extra light onto an already shiny T-zone.',
        };
      }
      if (c.l < 45) {
        return {
          delta: 30,
          reason: 'Deeper tones absorb bounce light, so shine on the forehead and nose reads softer.',
        };
      }
      return null;
    },
  },
  {
    // Texture and pores are also read through contrast and colour temperature.
    concern: 'texture',
    apply: (c) => {
      if (c.s > 75 && c.l < 50) {
        return {
          delta: -25,
          reason: 'Deep saturated colour casts a hard edge on the jaw that exaggerates surface texture.',
        };
      }
      return null;
    },
  },
];

/** Undertone agreement — applied on top of the concern rules. */
function undertoneVerdict(c: HSL, undertone: Undertone): { delta: number; reason: string } | null {
  if (undertone === 'neutral') return null;

  const isBlueBased = c.h >= 170 && c.h <= 300;
  const isWarmBased = c.h <= 60 || c.h >= 330;
  const sat = c.s / 100;
  if (sat < 0.15) return null; // near-neutrals read fine on anyone

  if (undertone === 'cool') {
    if (isBlueBased) {
      return { delta: 30 * sat, reason: 'Blue-based colour agrees with your cool undertone, so skin looks clearer.' };
    }
    if (isWarmBased) {
      return { delta: -30 * sat, reason: 'Warm orange-yellow fights a cool undertone and can look sallow.' };
    }
  } else {
    if (isWarmBased) {
      return { delta: 30 * sat, reason: 'Warm colour agrees with your warm undertone and looks natural against it.' };
    }
    if (isBlueBased) {
      return { delta: -25 * sat, reason: 'Icy blue-violet drains a warm undertone, greying the skin.' };
    }
  }
  return null;
}

/**
 * Predict how a garment colour will affect how this face reads.
 * Every concern only gets a vote in proportion to how severe it actually is,
 * so a clear-skinned user is judged mostly on undertone, while someone with
 * marked redness has that rule dominate.
 */
export function predictColorEffect(
  hex: string,
  skin: SkinState,
  undertone: Undertone
): ColorVerdict {
  const c = hexToHsl(hex);
  const scored: { delta: number; reason: string }[] = [];

  for (const rule of RULES) {
    const p = pressure(skin[rule.concern]);
    if (p === 0) continue;
    const out = rule.apply(c, undertone);
    if (!out) continue;
    scored.push({ delta: out.delta * p, reason: out.reason });
  }

  const ut = undertoneVerdict(c, undertone);
  if (ut) scored.push(ut);

  scored.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const raw = scored.reduce((sum, s) => sum + s.delta, 0);
  // Squash so a pile-up of small effects cannot run away past the scale.
  const score = Math.round(100 * Math.tanh(raw / 90));

  return {
    score,
    reasons: scored.slice(0, 3).map((s) => s.reason),
  };
}

/**
 * Severity is the app's internal currency, but skin APIs usually report
 * "health" (100 = flawless). Flip anything that arrives that way.
 */
export function healthToSeverity(score: number): Severity {
  return Math.max(0, Math.min(100, 100 - score));
}

/** Human label for a predicted or measured score. */
export function verdictLabel(score: number): string {
  if (score >= 45) return 'Strongly flattering';
  if (score >= 15) return 'Flattering';
  if (score > -15) return 'Neutral';
  if (score > -45) return 'Works against you';
  return 'Actively unflattering';
}
