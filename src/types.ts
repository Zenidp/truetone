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
  masks: Partial<Record<string, string>>;
  skinAge: number | null;
  overallHealth: number | null;
  provenance: Record<string, string>;
  faceQuality: FaceQuality | null;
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
