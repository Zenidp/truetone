/**
 * Talks to this app's own API routes, which in turn talk to YouCam.
 *
 * The same code runs in three places and each one locates the server
 * differently:
 *
 *   deployed web   the API lives on the page's own origin
 *   dev on device  there is no "localhost" on a phone, so the host is taken
 *                  from wherever Expo is serving the bundle from
 *   packaged app   no dev server exists, so EXPO_PUBLIC_API_BASE must point at
 *                  the deployment
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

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

  // On the web the API routes are served from the same origin as the page, so
  // there is nothing to configure — this is what makes the Vercel deploy work
  // without any environment variable.
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/$/, '');
  }

  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)?.debuggerHost;

  if (!hostUri) {
    throw new Error(
      'Cannot work out the API host. Set EXPO_PUBLIC_API_BASE to your deployment URL, ' +
        'or run against a dev server.'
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

/**
 * `imageBase64` is the whole frame, for Apparel VTO; `faceBase64` is the tight
 * crop the two analysers require. Sending both avoids any server-side image
 * processing, which is what lets this run on a plain serverless runtime.
 */
export function analyzePhoto(imageBase64: string, faceBase64: string): Promise<AnalyzeResponse> {
  return post<AnalyzeResponse>('/api/analyze', { imageBase64, faceBase64 });
}

export function tryOnGarment(
  clothFileId: string,
  garmentId: string,
  skinHex: string
): Promise<TryOn> {
  return post<TryOn>('/api/tryon', { clothFileId, garmentId, skinHex });
}
