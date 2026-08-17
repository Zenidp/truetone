import type { ConcernKey, SkinState, Undertone } from './logic/colorEngine';

export type { ConcernKey, SkinState, Undertone };

/** One garment, after the engine has had an opinion about it. */
export interface Prediction {
  garmentId: string;
  score: number;
  reasons: string[];
}

/** One garment, after Skin AI has actually measured the try-on render. */
export interface Measurement {
  garmentId: string;
  /** URL of the Apparel VTO render. */
  imageUrl: string;
  /** Skin state measured on the render. */
  skin: SkinState;
  /** Per-concern change vs baseline. Positive = concern improved. */
  deltas: Partial<Record<ConcernKey, number>>;
  /** Single headline number, positive = skin reads better in this garment. */
  overall: number;
}

export interface Baseline {
  /** Local URI of the photo the user gave us. */
  photoUri: string;
  skin: SkinState;
  undertone: Undertone;
  /** Raw API payload, kept for the debug panel and for judges reading the repo. */
  raw?: unknown;
}
