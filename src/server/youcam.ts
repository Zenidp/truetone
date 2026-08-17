/**
 * Server-side client for the YouCam (Perfect Corp) API.
 *
 * Lives behind Expo Router API routes so the API key never reaches the phone.
 *
 *   upload file  ->  create task  ->  poll task  ->  read result
 *
 * The v2.x surface takes a flat task payload and wraps every response in
 * `data`; v1.0 nests the payload and wraps responses in `result`. Both shapes
 * are unwrapped here so callers never have to care which one answered.
 */

const BASE = process.env.YOUCAM_BASE_URL || 'https://yce-api-01.makeupar.com';
const API_KEY = process.env.YOUCAM_API_KEY || '';

/**
 * Each feature is pinned to the newest engine it offers, which is not the same
 * version across the suite:
 *
 *   skin-analysis  v2.1  — the only version that supports `format: json`
 *   cloth-v4       v2.0  — engine V4.0; the bare `cloth` path is an older engine
 *   others         v2.0  — no newer version published
 *
 * File uploads all live under v2.0 regardless of which task consumes them.
 */
const TASK_VERSION: Record<string, string> = {
  'skin-analysis': 'v2.1',
};
const DEFAULT_VERSION = 'v2.0';
const FILE_VERSION = 'v2.0';

const versionFor = (kind: string) => TASK_VERSION[kind] ?? DEFAULT_VERSION;

export class YouCamError extends Error {
  constructor(message: string, readonly status?: number, readonly body?: unknown) {
    super(message);
    this.name = 'YouCamError';
  }
}

/**
 * Endpoint family. The apparel segment is singular — `clothes` 404s — and
 * `cloth-v4` selects the V4.0 generative engine over the older default.
 */
export type TaskKind = 'skin-analysis' | 'cloth-v4' | 'skin-tone-analysis';

/** Upload segments do not always match the task segment. */
const FILE_SEGMENT: Record<TaskKind, string> = {
  'skin-analysis': 'skin-analysis',
  'skin-tone-analysis': 'skin-tone-analysis',
  'cloth-v4': 'cloth',
};

/** v2.0 answers under `data`, v1.0 under `result`. */
function unwrap(body: any): any {
  return body?.data ?? body?.result ?? body;
}

async function authed(path: string, init: RequestInit = {}) {
  if (!API_KEY) {
    throw new YouCamError(
      'YOUCAM_API_KEY is not set. Generate one at https://yce.makeupar.com/api-console/en/api-keys/'
    );
  }

  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${API_KEY}` },
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new YouCamError(
      body?.error ?? `${init.method ?? 'GET'} ${path} failed`,
      res.status,
      body
    );
  }
  return body;
}

/* ------------------------------------------------------------------ */
/* file upload                                                         */
/* ------------------------------------------------------------------ */

/**
 * Registers a file, then PUTs the bytes to the signed S3 URL the API returns.
 * Yields the file_id that the task endpoints consume.
 */
export async function uploadImage(
  kind: TaskKind,
  bytes: Buffer,
  contentType = 'image/jpeg'
): Promise<string> {
  const registered = unwrap(
    await authed(`/s2s/${FILE_VERSION}/file/${FILE_SEGMENT[kind]}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [
          {
            content_type: contentType,
            file_name: `upload_${Date.now()}.jpg`,
            file_size: bytes.byteLength,
          },
        ],
      }),
    })
  );

  const entry = registered?.files?.[0];
  if (!entry?.file_id) {
    throw new YouCamError('file registration returned no file_id', 200, registered);
  }

  const req = entry.requests?.[0];
  if (!req?.url) {
    throw new YouCamError('file registration returned no upload URL', 200, registered);
  }

  // The signed request carries its headers as a plain object on v2.0 and as a
  // [{key, value}] list on v1.0. Both must be replayed verbatim or S3 rejects
  // the signature.
  const raw = req.headers ?? {};
  const headers: Record<string, string> = Array.isArray(raw)
    ? Object.fromEntries(raw.map((h: any) => [h.key ?? h.name, String(h.value)]))
    : Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));

  const put = await fetch(req.url, {
    method: req.method ?? 'PUT',
    headers: { ...headers, 'Content-Type': contentType },
    body: new Uint8Array(bytes),
  });

  if (!put.ok) {
    throw new YouCamError('upload PUT failed', put.status, await put.text().catch(() => null));
  }

  return entry.file_id as string;
}

/* ------------------------------------------------------------------ */
/* tasks                                                               */
/* ------------------------------------------------------------------ */

async function createTask(kind: TaskKind, payload: unknown): Promise<string> {
  const body = unwrap(
    await authed(`/s2s/${versionFor(kind)}/task/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );

  const taskId = body?.task_id;
  if (!taskId) throw new YouCamError('task creation returned no task_id', 200, body);
  return taskId as string;
}

/**
 * The HD concern set. SD is cheaper but omits dark_circle, and under-eye
 * shadow is one of the effects most obviously moved by what you wear — so the
 * app pays for HD rather than measure a concern it cannot see. The two sets
 * cannot be requested together.
 */
export const HD_ACTIONS = [
  'hd_redness',
  'hd_dark_circle',
  'hd_radiance',
  'hd_texture',
  'hd_oiliness',
  'hd_eye_bag',
] as const;

export function createSkinTask(fileId: string, actions: readonly string[] = HD_ACTIONS) {
  return createTask('skin-analysis', {
    src_file_id: fileId,
    dst_actions: [...actions],
    // v2.1 can answer inline instead of packaging a ZIP of scores and masks.
    // The scores arrive in the response body and the masks as URLs, so nothing
    // needs downloading and unpacking before the app can be told anything.
    format: 'json',
    miniserver_args: {
      // Let the API blend each mask onto the face and hand back a finished JPEG,
      // rather than returning a bare alpha layer for us to composite ourselves.
      enable_mask_overlay: true,
    },
  });
}

/**
 * Facial Color Tones Analyzer. Returns measured hex values for skin, hair,
 * eyes, brows and lips — the inputs a colour analyst works from by eye.
 *
 * The default face-angle strictness is 'high', which demands under 10 degrees
 * on every axis. Real selfies rarely clear that, and failing an otherwise
 * usable photo is worse than accepting a slightly turned head, so this asks for
 * the loosest setting.
 */
export function createToneTask(fileId: string, strictness = 'flexible') {
  return createTask('skin-tone-analysis', {
    src_file_id: fileId,
    face_angle_strictness_level: strictness,
  });
}

/** V4 adds `outer` to the categories the older engine accepted. */
export type GarmentCategory =
  | 'upper_body'
  | 'lower_body'
  | 'full_body'
  | 'shoes'
  | 'outer'
  | 'auto';

export function createClothTask(
  srcFileId: string,
  garmentFileId: string,
  category: GarmentCategory
) {
  return createTask('cloth-v4', {
    src_file_id: srcFileId,
    ref_file_id: garmentFileId,
    garment_category: category,
  });
}

export interface TaskResult {
  status: string;
  /** URLs of generated images, when the task produced any. */
  outputs: string[];
  /** Raw payload, so callers can read analysis scores out of it. */
  raw: any;
}

/**
 * Polls until the task settles. These jobs take seconds, so this backs off
 * instead of hammering, and gives up rather than hanging a request forever.
 */
export async function pollTask(
  kind: TaskKind,
  taskId: string,
  { timeoutMs = 180_000 }: { timeoutMs?: number } = {}
): Promise<TaskResult> {
  const started = Date.now();
  let delay = 1500;

  while (Date.now() - started < timeoutMs) {
    // v2.0 wants the id as a path segment and reports progress under
    // `task_status`; the query-string form returns 405.
    const result = unwrap(
      await authed(`/s2s/${versionFor(kind)}/task/${kind}/${encodeURIComponent(taskId)}`)
    );
    const status = String(result?.task_status ?? result?.status ?? '').toLowerCase();

    if (['success', 'succeeded', 'done', 'completed'].includes(status)) {
      return { status, outputs: collectOutputs(result), raw: result };
    }
    if (['error', 'failed'].includes(status)) {
      throw new YouCamError(describeTaskError(result), 200, result);
    }

    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.35, 5000);
  }

  throw new YouCamError(`task ${taskId} did not finish within ${timeoutMs}ms`);
}

/**
 * Turns the API's error codes into something a user can act on.
 *
 * The codes themselves are precise but say nothing about what to do
 * differently, and the face-framing ones are the failures people actually hit:
 * both Skin AI and the tone analyser require the face to span more than 60% of
 * the image width, which an ordinary arm's-length selfie does not.
 */
const ERROR_ADVICE: Record<string, string> = {
  error_src_face_too_small: 'Your face needs to fill more of the frame — hold the camera closer.',
  error_face_position_too_small: 'Your face needs to fill more of the frame — hold the camera closer.',
  error_no_face: 'No face was found in the photo.',
  error_face_position_invalid: 'Your face needs to be fully visible, facing forward and centred.',
  error_src_face_out_of_bound: 'Part of your face is outside the frame.',
  error_face_position_out_of_boundary: 'Part of your face is outside the frame.',
  error_face_not_forward_facing: 'Look straight into the camera.',
  error_face_angle_upward: 'Your head is tilted back — tilt it down slightly.',
  error_face_angle_downward: 'Your head is tilted down — lift it slightly.',
  error_face_angle_leftward: 'Your head is turned too far left — rotate right slightly.',
  error_face_angle_rightward: 'Your head is turned too far right — rotate left slightly.',
  error_face_angle_left_tilt: 'Your head is tilted left — straighten it slightly.',
  error_face_angle_right_tilt: 'Your head is tilted right — straighten it slightly.',
  error_lighting_dark: 'The photo is too dark — find brighter, even light.',
  error_below_min_image_size: 'The photo resolution is too low.',
  error_exceed_max_image_size: 'The photo resolution is too high.',
  error_multiple_people: 'More than one person is in the photo — it needs to be just you.',
  error_no_shoulder: 'Your shoulders need to be visible for a try-on.',
  error_large_face_angle: 'Your head is turned too far from the camera.',
  error_unsupport_ratio: 'That image shape is not supported — a portrait photo works best.',
  error_nsfw_content_detected: 'That image was rejected by the content filter.',
};

/** Recognisable so the analyse route can retry with a tighter crop. */
export const FACE_TOO_SMALL = 'FACE_TOO_SMALL';

function describeTaskError(result: any): string {
  const raw = String(result?.error ?? result?.error_message ?? 'task failed');

  for (const [code, advice] of Object.entries(ERROR_ADVICE)) {
    if (raw.includes(code)) {
      return code.includes('too_small') ? `${FACE_TOO_SMALL}: ${advice}` : advice;
    }
  }
  return raw;
}

/** Digs image URLs out of whichever shape the result came back in. */
function collectOutputs(result: any): string[] {
  const urls: string[] = [];
  const walk = (node: any) => {
    if (!node) return;
    if (typeof node === 'string') {
      // Apparel VTO hands back an image; Skin AI hands back a zip of scores.
      if (/^https?:\/\/[^\s]+\.(jpe?g|png|webp|zip)(\?|$)/i.test(node)) urls.push(node);
      return;
    }
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node === 'object') Object.values(node).forEach(walk);
  };
  walk(result);
  return Array.from(new Set(urls));
}
