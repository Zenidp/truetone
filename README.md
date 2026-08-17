# TrueTone

**Personal colour analysis, measured instead of guessed — then rendered on your body.**

Built for the YouCam API Skin AI & Apparel VTO Hackathon (Skin AI + Apparel VTO track).

---

## The problem

Being told which colours suit you is a real, paid service. Sessions run from $80
to $300, there is a months-long waiting list for the well-known analysts, and
the entire industry rests on one person holding fabric under your chin and
giving you their opinion. Two analysts will hand you two different answers.

The underlying idea is not folklore. Whether a colour flatters you genuinely
depends on measurable things: the undertone of your skin, how deep your
colouring is, and how much contrast sits between your hair and your face. Those
are numbers. Nobody was measuring them.

Meanwhile, online apparel shoppers are guessing twice over — once about the
colour, once about the fit — and "it didn't look right on me" is a judgement you
cannot make from a product photo shot on a model.

## What TrueTone does

Three YouCam APIs, wired in series, turn one selfie into a palette you can see
on yourself.

**1. Measure the colouring.** The Facial Color Tones Analyzer returns the actual
hex values of your skin, hair, eyes, brows and lips:

```
skin #967054   hair #000000 (Black)   eyes #1e161a (Brown)
```

**2. Read the skin.** YouCam Skin AI scores redness, under-eye shadow, radiance,
texture, shine and eye bags, and reports a skin age. This is what makes the
advice specific to *today* — a complexion with marked redness gets different
guidance from a clear one.

**3. Derive the profile.** Those measurements are converted to CIELAB and
reduced to the four axes a colour analyst actually works from:

| Axis | How it is derived |
| --- | --- |
| **Undertone** | the b\*/a\* ratio of skin — how far it leans yellow versus pink |
| **Depth** | skin L\* |
| **Contrast** | the L\* gap between hair and skin |
| **Clarity** | skin chroma |

Which lands on a season — `True Autumn`, `Deep Winter`, `Soft Summer` — derived
rather than assigned.

**4. Rank the palette.** Every garment is scored against the profile using
CIEDE2000 distance, lightness step and hue geometry, weighted by what the skin
reading found. Each verdict comes with its reasoning in plain language.

**5. Prove it.** Apparel VTO renders the picks onto your body — and the render
is then measured. The fabric colour is read back out of the image and compared
against your skin tone in CIELAB.

### Showing its working

Two things keep the app honest about what each API contributed.

**The concern masks are shown, not just scored.** Skin AI returns a mask layer
per concern alongside the numbers. Those are composited over the analysed face
and displayed, so "under-eye shadow: moderate" becomes something you can point
at on your own face.

**The palette is scored twice** — once with the skin reading applied, once on
colour geometry alone — and the difference is reported. On a clear complexion
the honest answer is that the skin data barely moved anything, and the app says
exactly that instead of implying work the data did not do. On skin with marked
redness or shadow, garments visibly change position and the app shows by how
many places.

## The claim this app does *not* make

The first version of this project tried something more ambitious: run Skin AI on
the try-on render, compare against the baseline, and report that a garment
*improved your skin* by a measurable amount.

Testing killed it. Coral (predicted +33) and teal (predicted −16) both moved the
measured skin scores by −1:

| Garment | Predicted | Measured skin delta |
| --- | --- | --- |
| Coral | +33 | −1 |
| Teal | −16 | −1 |

The reason is structural, not a bug. Apparel VTO replaces the fabric without
relighting the face, so the face pixels in the render are essentially identical
to the original — and a skin analyser reading identical pixels must return
identical scores. There was no effect to measure, by construction.

So the measurement moved to something the garment genuinely *does* determine:
the colour relationship between fabric and skin, taken off the render the user
is actually looking at. Every number in the app is something it observed.

This mattered enough to keep in the README: the honest version is a better
product than the impressive-sounding one, and a judge who tried two extreme
colours would have found what we found.

## YouCam APIs used

| API | Endpoint | Role |
| --- | --- | --- |
| **Facial Color Tones Analyzer** | `POST /s2s/v2.0/task/skin-tone-analysis` | Measured skin, hair, eye, brow and lip hex — the basis of the whole profile |
| **AI Skin Analysis** | `POST /s2s/v2.1/task/skin-analysis` | HD concern scores + skin age, weighting the palette |
| **AI Clothes (Apparel VTO)** | `POST /s2s/v2.0/task/cloth-v4` | Renders each garment onto the user, `garment_category: upper_body` |
| **File API** | `POST /s2s/v2.0/file/{kind}` | Registers and uploads every image |

Each feature is pinned to the newest engine it publishes, which is not the same
version across the suite — and the differences are not cosmetic:

- **Skin Analysis v2.1** accepts `format: 'json'`, returning scores inline and
  masks as URLs. The v2.0 path returns a ~1 MB ZIP that has to be downloaded and
  unpacked before anything can be shown. Switching cut analysis from ~11 s to
  ~8 s and removed a dependency.
- **`cloth-v4`** runs engine V4.0; the bare `cloth` path is an older engine.
  Since this app measures the rendered fabric colour, the difference is directly
  visible in its own numbers — the render's drift from the requested swatch fell
  from **7.0 ΔE to 1.8 ΔE**, and the drape and neckline are markedly better.
- **`miniserver_args.enable_mask_overlay`** makes the API blend each concern
  mask onto the face and return a finished JPEG, replacing a server-side
  compositing step.

### Things worth knowing that the docs do not spell out

Discovered by probing the live API, and all of them change how you must build:

- **The apparel segment is `cloth`, singular.** `clothes` returns 404.
- **The photo has to be uploaded twice, prepared differently.** Skin AI and the
  tone analyser both reject frames whose face is small in shot
  (`error_src_face_too_small`) — a perfectly normal chest-up selfie fails. But
  Apparel VTO needs the untouched frame, and rejects a face crop with
  `error_no_shoulder`. So the app crops for analysis and keeps the original for
  try-on. `face_quality.area` flips from `toosmall` to `good` once cropped.
- **v2.0 takes a flat task payload** (`src_file_id`, `dst_actions`) and wraps
  responses in `data`; v1.0 nests the payload and wraps in `result`.
- **Polling is a path parameter,** `GET /task/{kind}/{task_id}` — the
  query-string form returns 405. Progress is under `task_status`, not `status`.
- **Skin AI returns a ZIP,** not inline JSON: `score_info.json` plus one mask
  PNG per concern. The masks are worth having — they show *where* each concern
  was detected.
- **The SD concern set has no `dark_circle`.** Only HD does, which is why this
  app pays for HD.
- **Result URLs live for 2 hours**; file and task ids for 30 days.

## Running it

### Requirements

- Node 20+
- A YouCam API key from <https://yce.makeupar.com/api-console/en/api-keys/>
- An Android or iOS device with a current [Expo Go](https://expo.dev/go)

### Setup

```bash
npm install
cp .env.example .env      # paste your key after YOUCAM_API_KEY=
```

### Web

```bash
npm run build:web         # exports dist/client + dist/server
npm run serve:web         # serves the production build with its API routes
```

The web build is deployable to Vercel as-is. `vercel.json` runs the export as
the build step and routes `/api/*` through `api/index.js`, which mounts the same
Expo Router API routes that run in development — so there is one server
implementation, not one per platform.

```bash
npx vercel            # first deploy, or connect the repo in the dashboard
```

Set **`YOUCAM_API_KEY`** as an environment variable in the Vercel project. It is
read only on the server; it is never bundled into the client.

### Android

```bash
npm start                 # then open the printed exp:// URL in Expo Go
```

Expo Go must be recent enough for this SDK. For a standalone APK, build with EAS
and point the app at your deployment:

```bash
EXPO_PUBLIC_API_BASE=https://your-deployment.vercel.app npx eas build -p android --profile preview
```

The API base is resolved per platform: the page's own origin on web, the Expo
dev server's host during development, and `EXPO_PUBLIC_API_BASE` in a packaged
build.

Frame yourself from the chest up in even light — both analysers require the face
to span more than 60% of the image width.

### Verifying before you spend units

```bash
npm run probe                          # auth + endpoint check, spends nothing
node scripts/probe-tone.mjs face.jpg   # one Facial Color Tones run
node scripts/probe-loop.mjs face.jpg coral   # the whole flow, end to end
node --experimental-strip-types scripts/check-engine.ts   # engine only, no API
```

### Regenerating the catalogue

```bash
node scripts/make-garments.mjs
```

Garment shots are generated from a vector template rather than taken from a
retailer — the rules forbid third-party trademarks and copyrighted material, and
a generated shot means every garment differs *only* by colour, which is exactly
the variable being tested.

## Layout

```
app/
  index.tsx              capture + intro
  analysis.tsx           measured colours, profile, skin reading, palette
  tryon.tsx              renders and what was measured off them
  api/
    analyze+api.ts       tone analysis + skin analysis, run in parallel
    tryon+api.ts         VTO, then measures the render
src/
  logic/colorEngine.ts   the four axes and garment scoring — no API calls here
  logic/colorSpace.ts    CIELAB, CIEDE2000, contrast ratio
  server/youcam.ts       YouCam v2.0 client: upload, task, poll
  server/skinResult.ts   unpacks the Skin AI result archive
  server/imageOps.ts     face cropping, garment colour sampling
  data/catalog.ts        the eight garments
scripts/                 probes and generators, see above
```

The API key is read only inside the server-side API routes. It is never bundled
into the app.

## Notes on the model

The rules in `colorEngine.ts` are a hypothesis, and the app is built so they can
be checked: predictions are shown next to measurements taken off the render, and
where they disagree the user can see it.

One example from testing: the engine marked Deep Teal down partly because its
lightness sits too close to the wearer's skin. Measured off the actual render,
the lightness step was **1.9** — the prediction and the measurement agreed for
the same reason.

Undertone is inferred from the b\*/a\* ratio rather than b\* alone, because b\*
by itself mostly tracks how dark skin is, not how warm it is. Skin always sits
in the orange quadrant; the question is how far it leans within it.

## Licence

MIT — see [LICENSE](LICENSE).
