/**
 * Server-side client for the YouCam (Perfect Corp) API, v2.0.
 *
 * Lives behind Expo Router API routes so the API key never reaches the phone.
 *
 *   upload file  ->  create task  ->  poll task  ->  read result
 *
 * The v2.0 surface takes a flat task payload and wraps every response in
 * `data`; v1.0 nests the payload and wraps responses in `result`. Both shapes
 * are unwrapped here so callers never have to care which one answered.
 */

const BASE = process.env.YOUCAM_BASE_URL || 'https://yce-api-01.perfectcorp.com';
const API_KEY = process.env.YOUCAM_API_KEY || '';
const API_VERSION = process.env.YOUCAM_API_VERSION || 'v2.0';

export class YouCamError extends Error {
  constructor(message: string, readonly status?: number, readonly body?: unknown) {
    super(message);
    this.name = 'YouCamError';
  }
}

/** Endpoint family. The apparel try-on segment is `cloth`, singular. */
export type TaskKind = 'skin-analysis' | 'cloth';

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
    await authed(`/s2s/${API_VERSION}/file/${kind}`, {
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

  const headers: Record<string, string> = Object.fromEntries(
    (req.headers ?? []).map((h: any) => [h.key ?? h.name, h.value])
  );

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
    await authed(`/s2s/${API_VERSION}/task/${kind}`, {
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
  return createTask('skin-analysis', { src_file_id: fileId, dst_actions: [...actions] });
}

export type GarmentCategory = 'upper_body' | 'lower_body' | 'full_body' | 'shoes' | 'auto';

export function createClothTask(
  srcFileId: string,
  garmentFileId: string,
  category: GarmentCategory
) {
  return createTask('cloth', {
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
    const result = unwrap(
      await authed(`/s2s/${API_VERSION}/task/${kind}?task_id=${encodeURIComponent(taskId)}`)
    );
    const status = String(result?.status ?? '').toLowerCase();

    if (['success', 'succeeded', 'done', 'completed'].includes(status)) {
      return { status, outputs: collectOutputs(result), raw: result };
    }
    if (['error', 'failed'].includes(status)) {
      throw new YouCamError(result?.error ?? 'task failed', 200, result);
    }

    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.35, 5000);
  }

  throw new YouCamError(`task ${taskId} did not finish within ${timeoutMs}ms`);
}

/** Digs image URLs out of whichever shape the result came back in. */
function collectOutputs(result: any): string[] {
  const urls: string[] = [];
  const walk = (node: any) => {
    if (!node) return;
    if (typeof node === 'string') {
      if (/^https?:\/\/[^\s]+\.(jpe?g|png|webp)(\?|$)/i.test(node)) urls.push(node);
      return;
    }
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node === 'object') Object.values(node).forEach(walk);
  };
  walk(result);
  return Array.from(new Set(urls));
}
