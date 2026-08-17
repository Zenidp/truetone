/**
 * Finds out how tightly a photo must be cropped before Skin AI accepts it.
 *
 *   node scripts/probe-face.mjs .devfixtures/testface.jpg
 *
 * Skin AI rejects images whose face occupies too little of the frame
 * (`error_src_face_too_small`). That threshold decides how the app has to
 * prepare both the user's photo and the try-on render, so it is worth knowing
 * exactly rather than guessing.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const envPath = path.join(process.cwd(), '.env');
for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] ||= m[2].trim();
}

const BASE = process.env.YOUCAM_BASE_URL;
const KEY = process.env.YOUCAM_API_KEY;
const V = 'v2.0';

const api = async (method, p, body) => {
  const res = await fetch(BASE + p, {
    method,
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return res.json();
};

async function analyze(bytes, label) {
  const reg = await api('POST', `/s2s/${V}/file/skin-analysis`, {
    files: [{ content_type: 'image/jpeg', file_name: 'c.jpg', file_size: bytes.length }],
  });
  const entry = (reg.data ?? reg.result).files[0];
  const req = entry.requests[0];

  const put = await fetch(req.url, {
    method: 'PUT',
    headers: { ...req.headers, 'Content-Type': 'image/jpeg' },
    body: new Uint8Array(bytes),
  });
  if (!put.ok) return console.log(`${label}: upload failed ${put.status}`);

  const task = await api('POST', `/s2s/${V}/task/skin-analysis`, {
    src_file_id: entry.file_id,
    dst_actions: ['hd_redness', 'hd_dark_circle', 'hd_radiance', 'hd_texture', 'hd_oiliness'],
  });
  const taskId = (task.data ?? task.result)?.task_id;
  if (!taskId) return console.log(`${label}: no task_id`, JSON.stringify(task).slice(0, 200));

  for (let i = 0; i < 45; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await api('GET', `/s2s/${V}/task/skin-analysis/${encodeURIComponent(taskId)}`);
    const d = poll.data ?? poll.result;
    const st = String(d?.task_status ?? '').toLowerCase();
    if (st === 'error') return console.log(`${label}: ERROR — ${d.error}`);
    if (st === 'success') {
      console.log(`${label}: SUCCESS`);
      console.log(JSON.stringify(d.results ?? d, null, 2).slice(0, 2500));
      return d;
    }
  }
  console.log(`${label}: timed out`);
}

const src = process.argv[2] ?? '.devfixtures/testface.jpg';
const zoom = Number(process.argv[3] ?? 0.55);

const img = sharp(src);
const { width, height } = await img.metadata();

// Keep a centred window of the frame, biased upward to where a face sits, then
// upscale it so the short side clears the HD minimum.
const cropW = Math.round(width * zoom);
const cropH = Math.round(height * zoom);
const left = Math.round((width - cropW) / 2);
const top = Math.round(height * 0.08);
const scale = Math.max(1, 1080 / Math.min(cropW, cropH));

const cropped = await sharp(src)
  .extract({ left, top, width: cropW, height: Math.min(cropH, height - top) })
  .resize(Math.round(cropW * scale))
  .jpeg({ quality: 95 })
  .toBuffer();

fs.writeFileSync('.devfixtures/cropped.jpg', cropped);
console.log(
  `source ${width}x${height} -> crop ${cropW}x${cropH} at zoom ${zoom} -> upscaled x${scale.toFixed(2)}`
);
console.log('wrote .devfixtures/cropped.jpg\n');

await analyze(cropped, `zoom=${zoom}`);
