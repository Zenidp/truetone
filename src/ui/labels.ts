import type { ConcernKey } from '../logic/colorEngine';

/** Wording aimed at someone standing in front of a mirror, not a dermatologist. */
export const CONCERN_LABEL: Record<ConcernKey, string> = {
  redness: 'Redness',
  darkCircle: 'Under-eye shadow',
  radiance: 'Radiance',
  texture: 'Texture',
  spots: 'Pigmentation',
  oiliness: 'Shine',
  acne: 'Blemishes',
  pores: 'Pores',
  wrinkles: 'Fine lines',
  eyeBag: 'Eye bags',
  moisture: 'Hydration',
  firmness: 'Firmness',
};

/** Severity read back in plain words. */
export function severityWord(severity: number): string {
  if (severity >= 70) return 'Marked';
  if (severity >= 45) return 'Moderate';
  if (severity >= 25) return 'Mild';
  return 'Minimal';
}

export const UNDERTONE_COPY: Record<string, string> = {
  cool: 'Your readings lean cool — redness outweighs sallowness.',
  warm: 'Your readings lean warm — sallowness outweighs redness.',
  neutral: 'Your readings sit balanced between warm and cool.',
};
