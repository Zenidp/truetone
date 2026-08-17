/**
 * Runs one Skin AI analysis and unpacks the result ZIP so we can see exactly
 * what the API returns — file names, JSON shape, score keys and ranges.
 *
 *   node scripts/probe-result.mjs .devfixtures/cropped.jpg
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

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

const src = process.argv[2] ?? '.devfixtures/cropped.jpg';
const bytes = fs.readFileSync(src);

const reg = await api('POST', `/s2s/${V}/file/skin-analysis`, {
  files: [{ content_type: 'image/jpeg', file_name: 'r.jpg', file_size: bytes.length }],
});
const entry = (reg.data ?? reg.result).files[0];
const req = entry.requests[0];
await fetch(req.url, {
  method: 'PUT',
  headers: { ...req.headers, 'Content-Type': 'image/jpeg' },
  body: new Uint8Array(bytes),
});

const task = await api('POST', `/s2s/${V}/task/skin-analysis`, {
  src_file_id: entry.file_id,
  dst_actions: [
    'hd_redness',
    'hd_dark_circle',
    'hd_radiance',
    'hd_texture',
    'hd_oiliness',
    'hd_eye_bag',
  ],
});
const taskId = (task.data ?? task.result).task_id;
console.log('task:', taskId.slice(0, 24), '…');

let done;
for (let i = 0; i < 45; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const poll = await api('GET', `/s2s/${V}/task/skin-analysis/${encodeURIComponent(taskId)}`);
  const d = poll.data ?? poll.result;
  const st = String(d?.task_status ?? '').toLowerCase();
  if (st === 'error') {
    console.log('ERROR:', d.error);
    process.exit(1);
  }
  if (st === 'success') {
    done = d;
    break;
  }
}

console.log('\nraw result object:');
console.log(JSON.stringify(done, null, 2).slice(0, 1200));

const url = JSON.stringify(done).match(/https?:\/\/[^"']+\.zip[^"']*/)?.[0];
if (!url) {
  console.log('\nno zip url found — the payload may already hold the scores');
  process.exit(0);
}

const zip = Buffer.from(await (await fetch(url.replace(/\\u0026/g, '&'))).arrayBuffer());
fs.mkdirSync('.devfixtures/result', { recursive: true });
fs.writeFileSync('.devfixtures/result.zip', zip);
execSync('rm -rf .devfixtures/result && mkdir -p .devfixtures/result');
execSync('unzip -o -q .devfixtures/result.zip -d .devfixtures/result');

console.log('\nzip contents:');
console.log(execSync('find .devfixtures/result -type f | head -40').toString());

for (const f of execSync('find .devfixtures/result -name "*.json" | head -5')
  .toString()
  .split('\n')
  .filter(Boolean)) {
  console.log(`\n--- ${f} ---`);
  console.log(fs.readFileSync(f, 'utf8').slice(0, 3000));
}
