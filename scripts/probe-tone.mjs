/**
 * Probes the Facial Color Tones Analyzer (skin-tone-analysis).
 *
 *   node scripts/probe-tone.mjs .devfixtures/testface.jpg
 *
 * Returns measured hex values for skin, eyes, hair, brows and lips — the inputs
 * a human colour analyst works from, but measured instead of eyeballed.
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
  return { status: res.status, json: await res.json().catch(() => null) };
};

const src = process.argv[2] ?? '.devfixtures/testface.jpg';
const bytes = fs.readFileSync(src);

// The file API segment is named after the task, same as every other feature.
console.log('1. register file');
const reg = await api('POST', '/s2s/v2.0/file/skin-tone-analysis', {
  files: [{ content_type: 'image/jpeg', file_name: 't.jpg', file_size: bytes.length }],
});
if (reg.status !== 200) {
  console.log('   failed:', JSON.stringify(reg.json).slice(0, 300));
  process.exit(1);
}
const entry = (reg.json.data ?? reg.json.result).files[0];
const req = entry.requests[0];

const put = await fetch(req.url, {
  method: 'PUT',
  headers: { ...req.headers, 'Content-Type': 'image/jpeg' },
  body: new Uint8Array(bytes),
});
console.log('2. upload:', put.status);

console.log('3. create task');
const task = await api('POST', '/s2s/v2.0/task/skin-tone-analysis', {
  src_file_id: entry.file_id,
  // The default is 'high'; a real selfie is rarely within 10 degrees on every
  // axis, so loosen it rather than fail an otherwise usable photo.
  face_angle_strictness_level: 'flexible',
});
if (task.status !== 200) {
  console.log('   failed:', JSON.stringify(task.json).slice(0, 400));
  process.exit(1);
}
const taskId = (task.json.data ?? task.json.result).task_id;

console.log('4. poll');
for (let i = 0; i < 45; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const poll = await api('GET', `/s2s/v2.0/task/skin-tone-analysis/${encodeURIComponent(taskId)}`);
  const d = poll.json?.data ?? poll.json?.result;
  const st = String(d?.task_status ?? '').toLowerCase();
  if (st === 'error') {
    console.log('   ERROR:', d.error, d.error_message ?? '');
    process.exit(1);
  }
  if (st === 'success') {
    console.log('\nRESULT:');
    console.log(JSON.stringify(d.results, null, 2));
    process.exit(0);
  }
}
console.log('timed out');
