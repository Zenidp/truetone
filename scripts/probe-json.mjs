/**
 * Probes Skin Analysis v2.1 with format=json to see the real response shape
 * before any parsing code is written against it.
 *
 *   node scripts/probe-json.mjs .devfixtures/cropped.jpg
 */
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.join(process.cwd(), '.env');
for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] ||= m[2].trim();
}

const BASE = process.env.YOUCAM_BASE_URL;
const KEY = process.env.YOUCAM_API_KEY;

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

const src = process.argv[2] ?? '.devfixtures/cropped.jpg';
const bytes = fs.readFileSync(src);

const reg = await api('POST', '/s2s/v2.0/file/skin-analysis', {
  files: [{ content_type: 'image/jpeg', file_name: 'j.jpg', file_size: bytes.length }],
});
const entry = (reg.data ?? reg.result).files[0];
await fetch(entry.requests[0].url, {
  method: 'PUT',
  headers: { ...entry.requests[0].headers, 'Content-Type': 'image/jpeg' },
  body: new Uint8Array(bytes),
});

const task = await api('POST', '/s2s/v2.1/task/skin-analysis', {
  src_file_id: entry.file_id,
  dst_actions: [
    'hd_redness',
    'hd_dark_circle',
    'hd_radiance',
    'hd_texture',
    'hd_oiliness',
    'hd_eye_bag',
  ],
  format: 'json',
  miniserver_args: { enable_mask_overlay: true },
});

console.log('create:', JSON.stringify(task).slice(0, 300));
const taskId = (task.data ?? task.result)?.task_id;
if (!taskId) process.exit(1);

for (let i = 0; i < 45; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const poll = await api('GET', `/s2s/v2.1/task/skin-analysis/${encodeURIComponent(taskId)}`);
  const d = poll.data ?? poll.result;
  const st = String(d?.task_status ?? '').toLowerCase();
  if (st === 'error') {
    console.log('ERROR:', d.error, d.error_message ?? '');
    process.exit(1);
  }
  if (st === 'success') {
    console.log('\nFULL RESULT:');
    console.log(JSON.stringify(d, null, 2).slice(0, 4000));
    process.exit(0);
  }
}
console.log('timed out');
