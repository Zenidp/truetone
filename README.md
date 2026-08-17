# TrueTone

**Which shirt makes your skin look better? Not which one you like — which one measurably improves how your skin reads.**

Built for the YouCam API Skin AI & Apparel VTO Hackathon (combined track).

---

## The problem

Personal colour analysis — being told which colours "suit" you — is a real,
paid service. Sessions run from $80 to $300, and the whole industry rests on a
stylist holding fabric under your chin and giving you an opinion.

The underlying effect is real. A garment sits directly below the face and
bounces its colour up onto the skin. The right shade makes flushing recede and
under-eye shadow lift; the wrong one amplifies sallowness and shadow. But the
verdict has always been subjective, unrepeatable, and impossible to check.

Meanwhile online apparel shoppers are guessing. Colour is one of the top drivers
of apparel returns, and "it didn't look right on me" is a judgement nobody can
make from a product photo shot on someone else.

## What TrueTone does

TrueTone replaces the stylist's opinion with a measurement.

1. **Read the skin.** YouCam Skin AI scores the user's face from one photo —
   redness, under-eye shadow, radiance, texture, shine, eye bags.

2. **Predict the colours.** Those scores drive a colour model
   ([`src/logic/colorEngine.ts`](src/logic/colorEngine.ts)) that reasons about
   hue, value and saturation against each specific concern. High redness pushes
   away from corals and toward sage-teal, which sits opposite red on the wheel.
   Low radiance pushes away from olive and mustard, which share the yellow axis
   with dull skin. Marked under-eye shadow pushes away from near-black, which
   absorbs the bounce light that would otherwise fill the eye socket.

3. **Prove it.** Each chosen garment is rendered onto the user with YouCam
   Apparel VTO — and then **the render is fed back into YouCam Skin AI**. The
   same concerns are scored again, on the same face, now wearing the garment.

4. **Report the difference.** The user sees the before/after pair and the
   per-concern delta. Redness −12. Under-eye shadow +6. Ranked by measured
   effect, not by taste.

The app holds itself accountable: every garment card shows what the engine
**predicted** next to what the API **measured**, so the user can see when the
model was right and when it was not.

## Why this is not a wrapper

The two YouCam APIs are not two features side by side. They are wired in series:

```
photo ──► Skin AI ──► baseline scores
                          │
                          ▼
                   colour engine  (our logic)
                          │
                          ▼
                    Apparel VTO ──► render of the user in the garment
                          │
                          ▼
                      Skin AI  ◄── the render is the input
                          │
                          ▼
              delta vs baseline ──► the verdict
```

**The output of Apparel VTO becomes the input of Skin AI.** That is what makes
this one instrument rather than two demos. Skin AI is being used for something
it was not built for — not as a diagnostic endpoint, but as an objective
measuring device for a styling decision.

## YouCam APIs used

| API | Endpoint | Role |
| --- | --- | --- |
| **AI Skin Analysis** | `POST /s2s/v2.0/task/skin-analysis` | Baseline read of the user's face, then re-run on every try-on render |
| **AI Clothes (Apparel VTO)** | `POST /s2s/v2.0/task/cloth` | Renders each garment onto the user, `garment_category: upper_body` |
| **File API** | `POST /s2s/v2.0/file/{skin-analysis,cloth}` | Registers and uploads every image |

The HD concern set (`hd_redness`, `hd_dark_circle`, `hd_radiance`, `hd_texture`,
`hd_oiliness`, `hd_eye_bag`) is used rather than SD. SD is cheaper but has no
`dark_circle`, and under-eye shadow is one of the effects most obviously moved
by what you wear — the app declines to measure a concern it cannot see.

A single run costs **one** Skin AI call for the baseline, then **two** calls per
garment (one VTO render, one re-analysis).

## Running it

### Requirements

- Node 20+
- A YouCam API key from <https://yce.makeupar.com/api-console/en/api-keys/>
- An Android or iOS device with [Expo Go](https://expo.dev/go) installed

### Setup

```bash
npm install
cp .env.example .env      # then paste your key after YOUCAM_API_KEY=
npm run tunnel            # tunnel mode works regardless of network setup
```

Open the printed `exp://…` URL in Expo Go. Frame yourself from the chest up in
even light.

### Verifying credentials before you start

```bash
npm run probe                      # auth + endpoint check, spends no units
node scripts/probe.mjs selfie.jpg  # full end-to-end skin analysis
```

### Regenerating the catalogue

```bash
node scripts/make-garments.mjs
```

Garment shots are generated from a vector template rather than taken from a
retailer — the submission rules forbid third-party trademarks and copyrighted
material, and a generated shot means every garment differs *only* by colour,
which is exactly the variable being tested.

## Layout

```
app/
  index.tsx              capture + intro
  analysis.tsx           baseline scores, predictions, garment picking
  tryon.tsx              renders, measured deltas, verdict
  api/
    analyze+api.ts       Skin AI baseline  (server-side, holds the key)
    tryon+api.ts         VTO -> Skin AI -> delta
src/
  logic/colorEngine.ts   the colour reasoning; no API calls live here
  server/youcam.ts       YouCam v2.0 client: upload, task, poll
  server/normalize.ts    API payload -> internal severity scale
  data/catalog.ts        the eight garments
scripts/
  probe.mjs              credential + endpoint prober
  make-garments.mjs      garment image generator
```

The API key is only ever read server-side, inside the Expo Router API routes.
It is never bundled into the app.

## Notes on the colour model

The rules in `colorEngine.ts` are a hypothesis, not received truth. Each concern
only votes in proportion to how severe it actually is, so a clear-skinned user
is judged mostly on undertone agreement while someone with marked redness has
that rule dominate. The predictions are deliberately displayed next to the
measured result so the model can be seen to be wrong.

Undertone is inferred from the relationship between redness and sallowness
rather than asserted — the Skin Analysis API scores concerns but does not name
an undertone.

## Licence

MIT — see [LICENSE](LICENSE).
