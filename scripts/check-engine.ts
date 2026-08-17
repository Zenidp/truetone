/**
 * Sanity check for the colour engine, run against real measured values.
 *
 *   node --experimental-strip-types scripts/check-engine.ts
 *
 * Prints the derived profile and the full garment ranking so the reasoning can
 * be eyeballed without spending API units.
 */
import { CATALOG } from '../src/data/catalog';
import { buildProfile, scoreGarment, verdictLabel } from '../src/logic/colorEngine';
import type { FacialColors, SkinState } from '../src/logic/colorEngine';

// Measured by the Facial Color Tones Analyzer on the test photo.
const colors: FacialColors = {
  skin: '#997457',
  hair: '#000000',
  eye: '#21191d',
  eyebrow: '#5b575a',
  lip: '#aa7f91',
  hairName: 'Black',
  eyeName: 'Brown',
};

// Measured by Skin AI on the same photo, already flipped to severity.
const skin: SkinState = {
  redness: 1,
  radiance: 20,
  darkCircle: 29,
  eyeBag: 29,
  oiliness: 15,
  texture: 11,
};

const profile = buildProfile(colors);

console.log('PROFILE');
console.log('  season    :', profile.season);
console.log('  undertone :', profile.undertone);
console.log('  depth     :', profile.depth);
console.log('  contrast  :', profile.contrast);
console.log('  clarity   :', profile.clarity);
console.log('  metrics   :', {
  skinL: profile.metrics.skinLightness.toFixed(1),
  hairL: profile.metrics.hairLightness.toFixed(1),
  contrastDelta: profile.metrics.contrastDelta.toFixed(1),
  chroma: profile.metrics.skinChroma.toFixed(1),
});

console.log('\nNOTES');
profile.notes.forEach((n) => console.log('  -', n));

console.log('\nRANKING');
const ranked = CATALOG.map((g) => ({ g, v: scoreGarment(g.hex, profile, skin) })).sort(
  (a, b) => b.v.score - a.v.score
);

for (const { g, v } of ranked) {
  console.log(
    `  ${String(v.score).padStart(4)}  ΔE ${v.deltaE.toFixed(0).padStart(3)}  ${g.name.padEnd(20)} ${verdictLabel(v.score)}`
  );
  if (v.reasons[0]) console.log(`        ${v.reasons[0]}`);
}
