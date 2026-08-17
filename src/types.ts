import type {
  Clarity,
  ConcernKey,
  Contrast,
  Depth,
  FacialColors,
  SkinState,
  Undertone,
} from './logic/colorEngine';

export type { ConcernKey, FacialColors, SkinState, Undertone, Depth, Contrast, Clarity };

/** The four axes, derived from measured facial colours. */
export interface Profile {
  season: string;
  undertone: Undertone;
  depth: Depth;
  contrast: Contrast;
  clarity: Clarity;
  notes: string[];
  metrics: {
    skinHue: number;
    skinChroma: number;
    skinLightness: number;
    hairLightness: number;
    contrastDelta: number;
  };
}

/** One garment, as the engine judges it against this person. */
export interface Prediction {
  garmentId: string;
  score: number;
  deltaE: number;
  reasons: string[];
  /** What it would score on colour geometry alone, before the skin reading. */
  scoreWithoutSkin: number;
  /** Positions gained or lost once the skin reading was applied. */
  rankShift: number;
}

/** How much the Skin AI reading actually changed the palette. */
export interface SkinInfluence {
  movedCount: number;
  maxScoreShift: number;
}

/** What the tone analyser reported about the photo itself. */
export interface FaceQuality {
  has_face?: boolean;
  area?: string;
  frontal?: string;
  lighting?: string;
  faceangle?: string;
}

/** Everything read from the user's photo. */
export interface Reading {
  photoUri: string;
  colors: FacialColors;
  profile: Profile;
  skin: SkinState;
  /** Concern -> data: URI of the mask composited over the analysed face. */
  overlays: Partial<Record<string, string>>;
  skinAge: number | null;
  overallHealth: number | null;
  provenance: Record<string, string>;
  faceQuality: FaceQuality | null;
  skinInfluence: SkinInfluence | null;
}

/** Measurements taken from the try-on render itself. */
export interface RenderMeasurement {
  fabricHex: string;
  swatchHex: string;
  deltaE: number;
  contrast: number;
  lightnessStep: number;
  renderDrift: number;
}

export interface TryOn {
  garmentId: string;
  imageUrl: string;
  measured: RenderMeasurement;
}
