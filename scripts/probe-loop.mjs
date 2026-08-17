/**
 * Exercises the full flow through the app's own API routes, exactly as the
 * phone does:
 *
 *   /api/analyze  -> measured facial colours, skin reading, ranked palette
 *   /api/tryon    -> VTO render + measurements taken off that render
 *
 *   node scripts/probe-loop.mjs .devfixtures/testface.jpg coral teal
 *
 * Each garment costs one Apparel VTO render, so pass only what you want.
 */
import fs from 'node:fs';

const HOST = process.env.TRUETONE_HOST || 'http://localhost:8081';
const photo = process.argv[2] ?? '.devfixtures/testface.jpg';
const garments = process.argv.slice(3);

const post = async (p, body) => {
  const res = await fetch(HOST + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

console.log('1. POST /api/analyze');
const started = Date.now();
const a = await post('/api/analyze', {
  imageBase64: fs.readFileSync(photo).toString('base64'),
});
if (a.status !== 200) {
  console.log('   failed:', JSON.stringify(a.json).slice(0, 500));
  process.exit(1);
}
console.log(`   done in ${((Date.now() - started) / 1000).toFixed(0)}s`);
console.log('   colors    :', JSON.stringify(a.json.colors));
console.log('   profile   :', a.json.profile.season, '|', a.json.profile.undertone, '|',
  a.json.profile.depth, '|', a.json.profile.contrast, '|', a.json.profile.clarity);
console.log('   quality   :', JSON.stringify(a.json.faceQuality));
console.log('   skin      :', JSON.stringify(a.json.skin));
console.log('   skin age  :', a.json.skinAge, '| overall:', a.json.overallHealth);
console.log('   overlays  :', Object.keys(a.json.overlays ?? {}).join(', ') || '(none)');
console.log('   overlay kb:', Object.values(a.json.overlays ?? {}).map(v => Math.round(v.length/1024)+'KB').join(' '));
console.log('   influence :', JSON.stringify(a.json.skinInfluence));
console.log('   palette   :');
for (const p of a.json.predictions) {
  console.log(`      ${String(p.score).padStart(4)} (no-skin ${String(p.scoreWithoutSkin).padStart(4)})  shift ${String(p.rankShift).padStart(2)}  ΔE ${p.deltaE.toFixed(0).padStart(3)}  ${p.garmentId}`);
}

const picks = garments.length
  ? garments
  : [a.json.predictions[0].garmentId, a.json.predictions.at(-1).garmentId];

for (const g of picks) {
  console.log(`\n2. POST /api/tryon  (${g})`);
  const t0 = Date.now();
  const t = await post('/api/tryon', {
    clothFileId: a.json.clothFileId,
    garmentId: g,
    skinHex: a.json.colors.skin,
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(0);

  if (t.status !== 200) {
    console.log(`   failed after ${secs}s:`, JSON.stringify(t.json).slice(0, 400));
    continue;
  }

  console.log(`   done in ${secs}s`);
  console.log('   measured:', JSON.stringify(t.json.measured));

  const out = `.devfixtures/render_${g}.jpg`;
  fs.writeFileSync(out, Buffer.from(await (await fetch(t.json.imageUrl)).arrayBuffer()));
  console.log('   saved   :', out);
}
