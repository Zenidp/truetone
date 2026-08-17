/**
 * TrueTone colour engine.
 *
 * Personal colour analysis — being told which colours suit you — is sold as a
 * service for the price of a good coat, and it rests entirely on one stylist's
 * eye. The inputs they use are not mysterious: the colour of your skin, your
 * hair and your eyes, and how much contrast there is between them.
 *
 * YouCam's Facial Color Tones Analyzer returns exactly those as measured hex
 * values, and Skin AI returns what your skin is currently doing. This module
 * turns both into a palette, using the same four axes a colour analyst works
 * from — undertone, depth, contrast and clarity — but computed in CIELAB rather
 * than judged by eye.
 *
 * An earlier version of this app tried to prove a garment's effect by
 * re-scoring the face after a try-on. That was abandoned once testing showed
 * Apparel VTO replaces fabric without relighting the face: the scores are
 * identical no matter what is worn. Nothing here claims a garment changes your
 * skin. It claims a garment sits in a measurable relationship to it.
 */

import { deltaE2000, luminance, rgbToLab, type LAB, type RGB } from './colorSpace';

/* ------------------------------------------------------------------ */
/* inputs                                                              */
/* ------------------------------------------------------------------ */

/** Severity of a skin concern, 0..100, where higher always means worse. */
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

export type SkinState = Partial<Record<ConcernKey, Severity>>;

/** Measured colours from the Facial Color Tones Analyzer. */
export interface FacialColors {
  skin: string;
  hair: string;
  eye: string;
  eyebrow?: string;
  lip?: string;
  hairName?: string;
  eyeName?: string;
}

export type Undertone = 'warm' | 'cool' | 'neutral';
export type Depth = 'light' | 'medium' | 'deep';
export type Contrast = 'low' | 'medium' | 'high';
export type Clarity = 'muted' | 'balanced' | 'clear';

export function hexToRgb(hex: string): RGB {
  const c = hex.replace('#', '');
  return {
    r: parseInt(c.slice(0, 2), 16),
    g: parseInt(c.slice(2, 4), 16),
    b: parseInt(c.slice(4, 6), 16),
  };
}

/* ------------------------------------------------------------------ */
/* the four axes                                                       */
/* ------------------------------------------------------------------ */

export interface ColorProfile {
  undertone: Undertone;
  depth: Depth;
  contrast: Contrast;
  clarity: Clarity;
  /** The season name these four axes land on. */
  season: string;
  /** Plain-language explanation of each axis, shown to the user. */
  notes: string[];
  skinLab: LAB;
  hairLab: LAB;
  /** Raw numbers, kept so the app can show its working. */
  metrics: {
    skinHue: number;
    skinChroma: number;
    skinLightness: number;
    hairLightness: number;
    contrastDelta: number;
  };
}

const degOf = (lab: LAB) => (Math.atan2(lab.b, lab.a) * 180) / Math.PI;

export function buildProfile(colors: FacialColors): ColorProfile {
  const skinLab = rgbToLab(hexToRgb(colors.skin));
  const hairLab = rgbToLab(hexToRgb(colors.hair));

  const skinHue = (degOf(skinLab) + 360) % 360;
  const skinChroma = Math.hypot(skinLab.a, skinLab.b);
  const contrastDelta = Math.abs(skinLab.L - hairLab.L);

  // Undertone. Skin always sits in the orange quadrant, so the question is not
  // "is it warm" but "how far toward yellow or toward pink does it lean".
  // The b*/a* ratio captures that far better than b* alone, which mostly tracks
  // how dark the skin is.
  const warmth = skinLab.b / Math.max(skinLab.a, 1);
  const undertone: Undertone = warmth > 1.45 ? 'warm' : warmth < 1.05 ? 'cool' : 'neutral';

  const depth: Depth = skinLab.L > 68 ? 'light' : skinLab.L > 48 ? 'medium' : 'deep';
  const contrast: Contrast = contrastDelta > 42 ? 'high' : contrastDelta > 22 ? 'medium' : 'low';
  const clarity: Clarity = skinChroma > 28 ? 'clear' : skinChroma > 18 ? 'balanced' : 'muted';

  const season = nameSeason(undertone, depth, contrast);

  const notes = [
    undertone === 'warm'
      ? 'Your skin leans golden rather than pink, so colours with yellow in them sit naturally against it.'
      : undertone === 'cool'
        ? 'Your skin leans pink rather than golden, so colours with blue in them sit naturally against it.'
        : 'Your skin sits between golden and pink, which means both warm and cool colours can work.',
    contrast === 'high'
      ? 'There is a wide gap between your hair and your skin, so strong, definite colours match the contrast you already have.'
      : contrast === 'low'
        ? 'Your hair and skin are close in lightness, so softer, closer colours suit you better than stark ones.'
        : 'Your hair and skin sit at moderate contrast, which is the most forgiving range to dress.',
    depth === 'deep'
      ? 'Your colouring carries depth, so rich saturated shades hold up rather than overwhelm.'
      : depth === 'light'
        ? 'Your colouring is light, so heavy dark shades can dominate you rather than frame you.'
        : 'Your colouring sits mid-range, which leaves most depths open to you.',
  ];

  return {
    undertone,
    depth,
    contrast,
    clarity,
    season,
    notes,
    skinLab,
    hairLab,
    metrics: {
      skinHue,
      skinChroma,
      skinLightness: skinLab.L,
      hairLightness: hairLab.L,
      contrastDelta,
    },
  };
}

/** The familiar season vocabulary, derived rather than assigned. */
function nameSeason(undertone: Undertone, depth: Depth, contrast: Contrast): string {
  if (undertone === 'warm') {
    if (depth === 'deep') return 'Deep Autumn';
    if (depth === 'light') return 'Light Spring';
    return contrast === 'high' ? 'True Autumn' : 'Soft Autumn';
  }
  if (undertone === 'cool') {
    if (depth === 'deep') return 'Deep Winter';
    if (depth === 'light') return 'Light Summer';
    return contrast === 'high' ? 'True Winter' : 'Soft Summer';
  }
  if (depth === 'deep') return contrast === 'high' ? 'Deep Winter' : 'Deep Autumn';
  if (depth === 'light') return 'Light Summer';
  return 'Soft Neutral';
}

/* ------------------------------------------------------------------ */
/* scoring a garment                                                   */
/* ------------------------------------------------------------------ */

export interface GarmentVerdict {
  /** Overall fit with this person's colouring, -100..100. */
  score: number;
  /** Perceptual distance between the fabric and their skin. */
  deltaE: number;
  /** Reasons, strongest first, shown to the user verbatim. */
  reasons: string[];
}

/** Rescale a concern severity into a 0..1 influence, ignoring anything mild. */
function pressure(sev: Severity | undefined, floor = 20): number {
  if (sev == null || sev <= floor) return 0;
  return Math.min(1, (sev - floor) / (100 - floor));
}

export function scoreGarment(
  hex: string,
  profile: ColorProfile,
  skin: SkinState
): GarmentVerdict {
  const rgb = hexToRgb(hex);
  const lab = rgbToLab(rgb);
  const hue = (degOf(lab) + 360) % 360;
  const chroma = Math.hypot(lab.a, lab.b);
  const dE = deltaE2000(profile.skinLab, lab);

  const parts: { delta: number; reason: string }[] = [];

  /* --- undertone agreement ---------------------------------------- */
  // Warm garment hues live roughly 20..110 degrees in Lab; cool ones opposite.
  const garmentWarm = hue > 20 && hue < 110;
  const garmentCool = hue > 200 && hue < 320;
  const chromaWeight = Math.min(1, chroma / 45);

  if (profile.undertone === 'warm' && chromaWeight > 0.15) {
    if (garmentWarm) {
      parts.push({
        delta: 34 * chromaWeight,
        reason: 'Shares the golden cast of your skin, so it reads as belonging to you rather than sitting on top of you.',
      });
    } else if (garmentCool) {
      parts.push({
        delta: -30 * chromaWeight,
        reason: 'Its blue base pulls against your golden undertone, which tends to grey the skin.',
      });
    }
  } else if (profile.undertone === 'cool' && chromaWeight > 0.15) {
    if (garmentCool) {
      parts.push({
        delta: 34 * chromaWeight,
        reason: 'Its blue base agrees with your pink undertone, which keeps the skin looking clear.',
      });
    } else if (garmentWarm) {
      parts.push({
        delta: -30 * chromaWeight,
        reason: 'Its yellow base fights your pink undertone and can look sallow against it.',
      });
    }
  }

  /* --- contrast match --------------------------------------------- */
  // Not "match the hair-to-skin gap exactly" — black hair would set an
  // unreachable target and punish every ordinary garment. The real rule is
  // about range: someone whose own colouring is high-contrast can carry a
  // decisive garment, someone low-contrast is overwhelmed by one.
  const garmentStep = Math.abs(lab.L - profile.skinLab.L);

  if (profile.contrast === 'high') {
    if (garmentStep >= 25) {
      parts.push({
        delta: 24,
        reason: 'Your own colouring is high-contrast, and this is decisive enough to hold its own beside it.',
      });
    } else if (garmentStep < 12) {
      parts.push({
        delta: -22,
        reason: 'Too close to your skin in lightness — against high-contrast colouring it reads as washed out.',
      });
    }
  } else if (profile.contrast === 'low') {
    if (garmentStep <= 25) {
      parts.push({
        delta: 22,
        reason: 'Gentle separation from your skin, which suits colouring as softly contrasted as yours.',
      });
    } else if (garmentStep > 42) {
      parts.push({
        delta: -20,
        reason: 'Harder contrast than your own colouring carries, so the garment arrives before your face does.',
      });
    }
  } else {
    if (garmentStep >= 15 && garmentStep <= 42) {
      parts.push({
        delta: 20,
        reason: 'Sits a comfortable step from your skin tone — enough to frame your face without competing with it.',
      });
    } else if (garmentStep < 10) {
      parts.push({
        delta: -18,
        reason: 'Too close to your skin in lightness — it blends rather than frames.',
      });
    }
  }

  /* --- depth ------------------------------------------------------- */
  if (profile.depth === 'deep' && lab.L > 78) {
    parts.push({
      delta: -16,
      reason: 'Very pale against deep colouring tends to drain rather than lift.',
    });
  }
  if (profile.depth === 'light' && lab.L < 26) {
    parts.push({
      delta: -16,
      reason: 'Very dark against light colouring can overpower the face.',
    });
  }
  if (profile.depth === 'deep' && lab.L < 45 && chroma > 20) {
    parts.push({
      delta: 18,
      reason: 'Rich and saturated, which is what deep colouring carries best.',
    });
  }

  /* --- separation --------------------------------------------------- */
  if (dE < 16) {
    parts.push({
      delta: -24,
      reason: `Only ${dE.toFixed(0)} ΔE from your skin tone — near enough that it reads as an extension of you, not a garment.`,
    });
  }

  /* --- what your skin is currently doing ---------------------------- */
  // These only speak up in proportion to how pronounced the concern actually
  // is, so a clear complexion is judged almost entirely on colour geometry.
  const red = pressure(skin.redness);
  if (red > 0 && hue > 10 && hue < 55 && chroma > 25) {
    parts.push({
      delta: -34 * red,
      reason: 'Your reading shows noticeable redness, and this hue sits on the same axis, which emphasises it.',
    });
  }
  if (red > 0 && hue > 130 && hue < 200) {
    parts.push({
      delta: 24 * red,
      reason: 'Sits opposite redness on the colour wheel, which visually settles a flushed complexion.',
    });
  }

  const shadow = pressure(skin.darkCircle);
  if (shadow > 0 && lab.L < 28) {
    parts.push({
      delta: -26 * shadow,
      reason: 'Your under-eye shadow is pronounced, and very dark fabric absorbs the light that would soften it.',
    });
  }

  const dull = pressure(skin.radiance);
  if (dull > 0 && hue > 60 && hue < 100 && chroma > 20) {
    parts.push({
      delta: -26 * dull,
      reason: 'Olive and mustard share an axis with dullness, flattening skin that is already low on radiance.',
    });
  }

  parts.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const raw = parts.reduce((s, p) => s + p.delta, 0);

  return {
    // Squashed so a pile-up of small effects cannot run off the scale.
    score: Math.round(100 * Math.tanh(raw / 70)),
    deltaE: dE,
    reasons: parts.slice(0, 3).map((p) => p.reason),
  };
}

/* ------------------------------------------------------------------ */
/* helpers used elsewhere                                              */
/* ------------------------------------------------------------------ */

/** Skin APIs report health (100 = flawless); the app reasons in severity. */
export function healthToSeverity(score: number): Severity {
  return Math.max(0, Math.min(100, 100 - score));
}

export function verdictLabel(score: number): string {
  if (score >= 45) return 'Strongly flattering';
  if (score >= 15) return 'Flattering';
  if (score > -15) return 'Neutral';
  if (score > -45) return 'Works against you';
  return 'Actively unflattering';
}

export { luminance };
