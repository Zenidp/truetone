/**
 * Generates the catalogue's garment product shots.
 *
 * These are drawn from a vector template rather than sourced from a retailer,
 * for two reasons: the submission rules forbid third-party trademarks and
 * copyrighted material in the demo, and a generated shot lets every garment
 * differ *only* by colour — which is exactly the variable the app is testing.
 *
 *   node scripts/make-garments.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.join(process.cwd(), 'assets', 'garments');
fs.mkdirSync(OUT, { recursive: true });

const GARMENTS = [
  { file: 'garment_sage.jpg', hex: '#9CAF95' },
  { file: 'garment_coral.jpg', hex: '#FF6F5E' },
  { file: 'garment_teal.jpg', hex: '#1F6F78' },
  { file: 'garment_mustard.jpg', hex: '#C9A227' },
  { file: 'garment_ice_blue.jpg', hex: '#BBD8E8' },
  { file: 'garment_charcoal.jpg', hex: '#2E3033' },
  { file: 'garment_plum.jpg', hex: '#6B3A5B' },
  { file: 'garment_camel.jpg', hex: '#C19A6B' },
];

/** Lighten / darken a hex colour by a signed percentage, for shading. */
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const adj = (c) => Math.max(0, Math.min(255, Math.round(c + 255 * amount)));
  const r = adj((n >> 16) & 255);
  const g = adj((n >> 8) & 255);
  const b = adj(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/**
 * A plain crew-neck tee, laid flat on white. Soft shading and a few fold
 * shadows keep it from reading as flat vector art, which generative try-on
 * handles better than a hard silhouette.
 */
function teeSvg(hex) {
  const light = shade(hex, 0.1);
  const dark = shade(hex, -0.11);
  const deeper = shade(hex, -0.2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="body" x1="0" y1="0" x2="1" y2="0.6">
      <stop offset="0%" stop-color="${dark}"/>
      <stop offset="38%" stop-color="${light}"/>
      <stop offset="72%" stop-color="${hex}"/>
      <stop offset="100%" stop-color="${deeper}"/>
    </linearGradient>
    <linearGradient id="sleeveL" x1="0" y1="0" x2="1" y2="0.3">
      <stop offset="0%" stop-color="${deeper}"/>
      <stop offset="100%" stop-color="${hex}"/>
    </linearGradient>
    <linearGradient id="sleeveR" x1="1" y1="0" x2="0" y2="0.3">
      <stop offset="0%" stop-color="${deeper}"/>
      <stop offset="100%" stop-color="${hex}"/>
    </linearGradient>
  </defs>

  <rect width="1024" height="1024" fill="#FFFFFF"/>

  <!-- sleeves -->
  <path d="M300 250 L190 340 L150 470 L250 520 L300 400 Z" fill="url(#sleeveL)"/>
  <path d="M724 250 L834 340 L874 470 L774 520 L724 400 Z" fill="url(#sleeveR)"/>

  <!-- body -->
  <path d="M300 250
           C 360 210, 420 196, 512 196
           C 604 196, 664 210, 724 250
           L 724 820
           C 724 838, 712 850, 694 850
           L 330 850
           C 312 850, 300 838, 300 820
           Z"
        fill="url(#body)"/>

  <!-- crew neckline: background showing through, with a ribbed edge -->
  <path d="M418 200 C 440 286, 584 286, 606 200
           C 578 190, 546 186, 512 186
           C 478 186, 446 190, 418 200 Z"
        fill="#FFFFFF"/>
  <path d="M418 200 C 440 286, 584 286, 606 200"
        stroke="${deeper}" stroke-width="14" fill="none" opacity="0.75" stroke-linecap="round"/>

  <!-- fold shadows: enough to read as fabric, not enough to distract -->
  <path d="M400 420 C 430 540, 424 680, 404 830" stroke="${deeper}" stroke-width="16"
        fill="none" opacity="0.16" stroke-linecap="round"/>
  <path d="M624 440 C 600 560, 606 690, 626 830" stroke="${deeper}" stroke-width="14"
        fill="none" opacity="0.13" stroke-linecap="round"/>
  <path d="M512 600 C 500 690, 504 770, 512 840" stroke="${light}" stroke-width="22"
        fill="none" opacity="0.12" stroke-linecap="round"/>

  <!-- hem -->
  <path d="M300 812 L724 812" stroke="${deeper}" stroke-width="9" opacity="0.3"/>
</svg>`;
}

for (const g of GARMENTS) {
  const out = path.join(OUT, g.file);
  await sharp(Buffer.from(teeSvg(g.hex)))
    .jpeg({ quality: 94 })
    .toFile(out);
  console.log('wrote', path.relative(process.cwd(), out));
}

console.log(`\n${GARMENTS.length} garment images generated.`);
