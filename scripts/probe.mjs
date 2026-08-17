/**
 * Standalone prober for the YouCam (Perfect Corp) API.
 *
 *   node scripts/probe.mjs                 # auth + balance only, spends nothing
 *   node scripts/probe.mjs ./selfie.jpg    # also runs one real skin analysis
 *
 * Prints raw payloads so the real response shapes drive the code rather than
 * assumptions from the docs.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/* --- tiny .env loader, no dependency --- */
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] ||= m[2].trim().replace(/^["']|["']$/g, '');
  }
}

const BASE = process.env.YOUCAM_BASE_URL || 'https://yce-api-01.perfectcorp.com';
const API_KEY = process.env.YOUCAM_API_KEY || '';
const CLIENT_ID = process.env.YOUCAM_CLIENT_ID || '';
const CLIENT_SECRET = process.env.YOUCAM_CLIENT_SECRET || '';
const VERSION = process.env.YOUCAM_API_VERSION || (API_KEY ? 'v2.0' : 'v1.0');

function box(title) {
  console.log('\n' + '='.repeat(64));
  console.log(title);
  console.log('='.repeat(64));
}

async function show(res) {
  const text = await res.text();
  console.log('status:', res.status, res.statusText);
  try {
    const json = JSON.parse(text);
    console.log(JSON.stringify(json, null, 2).slice(0, 4000));
    return json;
  } catch {
    console.log(text.slice(0, 1200));
    return null;
  }
}

function buildIdToken() {
  const payload = `client_id=${CLIENT_ID}&timestamp=${Date.now()}`;
  const pem = CLIENT_SECRET.includes('BEGIN')
    ? CLIENT_SECRET.replace(/\\n/g, '\n')
    : `-----BEGIN PUBLIC KEY-----\n${CLIENT_SECRET.replace(/\s+/g, '')
        .match(/.{1,64}/g)
        .join('\n')}\n-----END PUBLIC KEY-----`;
  return crypto
    .publicEncrypt({ key: pem, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(payload))
    .toString('base64');
}

async function getToken() {
  if (API_KEY) {
    console.log('auth mode: v2.0 — using YOUCAM_API_KEY directly as Bearer');
    return API_KEY;
  }
  box('v1.0 S2S auth -> POST /s2s/v1.0/client/auth');
  const res = await fetch(`${BASE}/s2s/v1.0/client/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, id_token: buildIdToken() }),
  });
  const json = await show(res);
  return json?.result?.access_token ?? json?.access_token ?? null;
}

let TOKEN = null;
async function call(method, url, body) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return show(res);
}

async function runSkinAnalysis(imagePath) {
  const bytes = fs.readFileSync(imagePath);
  console.log(`\nimage: ${imagePath} (${(bytes.length / 1024).toFixed(0)} KB)`);

  box(`1. register file -> POST /s2s/${VERSION}/file/skin-analysis`);
  const reg = await call('POST', `/s2s/${VERSION}/file/skin-analysis`, {
    files: [
      { content_type: 'image/jpeg', file_name: 'probe.jpg', file_size: bytes.length },
    ],
  });

  const entry = (reg?.data ?? reg?.result)?.files?.[0];
  if (!entry) return console.log('\n>> no file entry returned; stopping.');
  const fileId = entry.file_id;
  const req = entry.requests?.[0];
  console.log('\nfile_id:', fileId);

  box('2. upload bytes to the signed URL');
  const rawHeaders = req.headers ?? {};
  const headers = Array.isArray(rawHeaders)
    ? Object.fromEntries(rawHeaders.map((h) => [h.key ?? h.name, String(h.value)]))
    : Object.fromEntries(Object.entries(rawHeaders).map(([k, v]) => [k, String(v)]));
  const put = await fetch(req.url, {
    method: req.method ?? 'PUT',
    headers: { ...headers, 'Content-Type': 'image/jpeg' },
    body: new Uint8Array(bytes),
  });
  console.log('upload status:', put.status, put.statusText);
  if (!put.ok) return console.log(await put.text());

  box(`3. create task -> POST /s2s/${VERSION}/task/skin-analysis`);
  // v2.0 takes a flat payload; v1.0 nests it under payload/file_sets/actions.
  const task = await call('POST', `/s2s/${VERSION}/task/skin-analysis`, {
    src_file_id: fileId,
    dst_actions: ['hd_redness', 'hd_dark_circle', 'hd_radiance', 'hd_texture', 'hd_oiliness'],
  });

  const taskId = (task?.data ?? task?.result)?.task_id ?? task?.task_id;
  if (!taskId) return console.log('\n>> no task_id returned; stopping.');

  box('4. poll until done');
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await call('GET', `/s2s/${VERSION}/task/skin-analysis?task_id=${taskId}`);
    const status = String(
      (poll?.data ?? poll?.result)?.status ?? poll?.status ?? ''
    ).toLowerCase();
    console.log(`   [${i}] status = ${status || '(unknown)'}`);
    if (['success', 'succeeded', 'done', 'error', 'failed'].includes(status)) break;
  }
}

async function main() {
  console.log('base url:', BASE);
  console.log('version :', VERSION);
  console.log('api_key :', API_KEY ? `set (${API_KEY.length} chars)` : '(unset)');
  console.log('client  :', CLIENT_ID ? `set (${CLIENT_ID.length} chars)` : '(unset)');

  if (!API_KEY && !CLIENT_ID) {
    console.log('\nNo credentials in .env — fill YOUCAM_API_KEY and re-run.');
    process.exit(1);
  }

  TOKEN = await getToken();
  if (!TOKEN) {
    console.log('\nCould not obtain a token.');
    process.exit(1);
  }

  box(`credit balance -> GET /s2s/${VERSION}/client/credit`);
  await call('GET', `/s2s/${VERSION}/client/credit`);

  const img = process.argv[2];
  if (img && fs.existsSync(img)) {
    await runSkinAnalysis(img);
  } else {
    console.log('\n(no test image given — pass a path to run a real analysis)');
  }
}

main().catch((e) => {
  console.error('probe failed:', e);
  process.exit(1);
});
