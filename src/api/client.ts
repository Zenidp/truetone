/**
 * Talks to this app's own API routes, which in turn talk to YouCam.
 *
 * On a physical device there is no "localhost", so the base URL is derived from
 * whichever host Expo is serving this bundle from — the LAN address in normal
 * dev, the tunnel domain when started with `--tunnel`. Setting
 * EXPO_PUBLIC_API_BASE overrides it, which is what a deployed build would use.
 */
import Constants from 'expo-constants';

import type {
  FaceQuality,
  FacialColors,
  Prediction,
  Profile,
  SkinInfluence,
  SkinState,
  TryOn,
} from '../types';

function resolveBase(): string {
  const explicit = process.env.EXPO_PUBLIC_API_BASE;
  if (explicit) return explicit.replace(/\/$/, '');

  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)?.debuggerHost;

  if (!hostUri) {
    throw new Error(
      'Cannot work out the API host. Start with `npm run tunnel`, or set EXPO_PUBLIC_API_BASE.'
    );
  }

  const scheme = hostUri.includes('.exp.direct') || hostUri.startsWith('https') ? 'https' : 'http';
  return `${scheme}://${hostUri.replace(/^https?:\/\//, '')}`;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${resolveBase()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = json?.detail ? ` — ${JSON.stringify(json.detail).slice(0, 240)}` : '';
    throw new Error((json?.error ?? `request failed (${res.status})`) + detail);
  }
  return json as T;
}

export interface AnalyzeResponse {
  /** The full photo, already uploaded for Apparel VTO — reused by every try-on. */
  clothFileId: string;
  colors: FacialColors;
  profile: Profile;
  skin: SkinState;
  overlays: Partial<Record<string, string>>;
  skinAge: number | null;
  overallHealth: number | null;
  provenance: Record<string, string>;
  faceQuality: FaceQuality | null;
  predictions: Prediction[];
  skinInfluence: SkinInfluence | null;
}

export function analyzePhoto(imageBase64: string): Promise<AnalyzeResponse> {
  return post<AnalyzeResponse>('/api/analyze', { imageBase64 });
}

export function tryOnGarment(
  clothFileId: string,
  garmentId: string,
  skinHex: string
): Promise<TryOn> {
  return post<TryOn>('/api/tryon', { clothFileId, garmentId, skinHex });
}
