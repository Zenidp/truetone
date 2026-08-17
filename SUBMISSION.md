# Devpost submission copy

Paste-ready text for the submission form. Track: **Skin AI + Apparel VTO**.

---

## Tagline

Personal colour analysis, measured instead of guessed — then rendered on your body.

---

## Inspiration

Being told which colours suit you is a real, paid service. Sessions run $80–$300,
the well-known analysts have months-long waiting lists, and the whole industry
comes down to one person holding fabric under your chin and giving you their
opinion. Ask two analysts and you get two answers.

But the idea underneath it is not folklore. Whether a colour flatters you
depends on things that are genuinely measurable: the undertone of your skin, how
deep your colouring is, and how much contrast sits between your hair and your
face. Those are numbers. Nobody was measuring them — they were being eyeballed.

YouCam's Facial Color Tones Analyzer returns exactly those numbers. That is the
whole reason this project exists.

## What it does

TrueTone turns one selfie into a colour profile you can see on yourself.

1. **Measures your colouring.** The Facial Color Tones Analyzer returns the
   actual hex values of your skin, hair, eyes, brows and lips.
2. **Reads your skin.** YouCam Skin AI scores redness, under-eye shadow,
   radiance, texture, shine and eye bags, plus a skin age — so the advice fits
   the skin you have today, not a generic type.
3. **Derives your profile.** Those values are converted to CIELAB and reduced to
   the four axes a colour analyst actually works from — undertone (the b*/a*
   ratio of skin), depth (skin L*), contrast (the L* gap between hair and skin),
   and clarity (skin chroma) — landing on a season such as True Autumn.
4. **Ranks a palette,** scoring each garment by CIEDE2000 distance, lightness
   step and hue geometry, weighted by what the skin reading found. Every verdict
   comes with its reasoning in plain words.
5. **Proves it.** Apparel VTO renders your picks onto your body, and the render
   is then measured: the fabric colour is read back out of the image and
   compared against your skin tone in CIELAB.

It also shows its working. Skin AI's per-concern mask layers are composited
over your analysed face and displayed, so a score becomes something you can
point at. And the palette is scored twice — with the skin reading and without —
so you can see exactly how much your skin's current condition moved the
ranking. On a clear complexion that shift is small, and the app says so rather
than implying the skin data did work it did not do.

## How I built it

React Native (Expo SDK 57, TypeScript) for the Android app; Node.js server-side
API routes hold the API key and orchestrate three YouCam APIs in series:

| API | Endpoint |
| --- | --- |
| Facial Color Tones Analyzer | `POST /s2s/v2.0/task/skin-tone-analysis` |
| AI Skin Analysis (HD set) | `POST /s2s/v2.0/task/skin-analysis` |
| AI Clothes / Apparel VTO | `POST /s2s/v2.0/task/cloth` |

The colour reasoning is mine — CIELAB conversion, CIEDE2000 difference, the
four-axis profile and the garment scoring all live in `src/logic/` and make no
API calls. The APIs supply measurements; the engine supplies judgement.

## Challenges I ran into

**The original premise was wrong, and testing caught it.** The first design ran
Skin AI on the try-on render, compared it against the baseline, and claimed a
garment *improved your skin* by a measured amount. It was a great pitch. It was
also false: coral (predicted +33) and teal (predicted −16) both moved the
measured skin scores by −1. Apparel VTO replaces fabric without relighting the
face, so the face pixels are essentially unchanged and any skin analyser must
return the same scores. There was no effect to measure, by construction.

Rather than ship a claim a judge could disprove in two try-ons, I moved the
measurement to something the garment genuinely determines — the fabric-to-skin
colour relationship, taken off the render itself.

**The two APIs want opposite things from the same photo.** Skin AI and the tone
analyser reject frames whose face is small in shot (`error_src_face_too_small`)
— an ordinary chest-up selfie fails outright. Apparel VTO needs the untouched
frame and rejects a face crop with `error_no_shoulder`. The app therefore
uploads the photo twice, cropped for analysis and whole for try-on.
`face_quality.area` flips from `toosmall` to `good` once cropped.

**A silent image-processing bug.** Every sampled fabric colour was identical
because `sharp`'s `.stats()` reads the input image and ignores a queued
`.extract()`. It was returning whole-image averages while looking perfectly
plausible. The crop now has to be materialised into its own buffer first.

## What I learned

Undocumented API behaviour I mapped by probing the live endpoints: the apparel
segment is `cloth` (singular — `clothes` 404s); v2.0 takes a flat task payload
and wraps responses in `data` while v1.0 nests both; polling is a path
parameter, not a query string, and reports under `task_status`; Skin AI returns
a ZIP containing `score_info.json` plus a mask PNG per concern rather than
inline scores; and the SD concern set has no `dark_circle`, which is why this
app pays for HD.

More broadly: the honest version of a product is usually better than the
impressive-sounding one, and it is worth finding that out before a judge does.

## What's next

Sampling the user's own wardrobe instead of a fixed catalogue; using the
per-concern mask overlays Skin AI already returns to show *where* a concern sits;
and extending the profile to the rest of the fashion suite — the same four axes
apply to bags, scarves and jewellery.

---

## Repository

https://github.com/Zenidp/truetone

## Live demo

<VERCEL URL — paste once Deployment Protection is disabled>

## Demo video

<YOUTUBE URL HERE>

---

## Recording notes

Run the flow end to end in one take:

1. Land on the intro — the three steps state what will be measured.
2. Pick a chest-up photo. Analysis takes about 8 seconds.
3. The profile appears: season, the four measured swatches (skin, hair, eyes,
   lips) with their hex values, and the four axes.
4. Scroll to the skin reading and the mask overlays — say out loud that these
   come from Skin AI and show *where* each concern was found.
5. Point at the line reporting how much the skin reading moved the ranking.
   This is the honest bit and it is worth saying plainly.
6. Pick the top and bottom garments — the contrast is the point.
7. Try-on renders in ~15s each. Show the before/after pair and the measured
   ΔE, contrast and lightness step read off the render itself.

Worth naming on camera: three YouCam APIs, chained — Facial Color Tones
supplies the measurements, Skin AI weights them, Apparel VTO proves it.
