# Devpost submission copy

Paste-ready text for the submission form. Track: **Skin AI + Apparel VTO**.

US spelling throughout, unlike the repo's docs — this copy is read by the
judges, not by contributors.

---

## Project name

```
TrueTone
```

## Elevator pitch

```
Personal color analysis, measured instead of guessed — then rendered on your body.
```

## Built with

18 of the 25 allowed slots, sponsor APIs first so the entry surfaces under them.

```
youcam-api, perfect-corp, skin-analysis, apparel-vto, facial-color-tones,
react-native, expo, expo-router, react, typescript, node.js, vercel,
react-native-web, android, rest-api, cielab, ciede2000, jpeg-js
```

`sharp` is deliberately absent — it survives only in the offline generator
scripts, not in anything that ships.

---

# Project Story

Everything below pastes into **About the project** as-is. The headings match
Devpost's template; the "we" ones are written as "I" because this is a solo
build.

---

## Inspiration

Being told which colors suit you is a real, paid service. Sessions run $80–$300,
the well-known analysts have months-long waiting lists, and the whole industry
comes down to one person holding fabric under your chin and giving you their
opinion. Ask two analysts and you get two answers.

But the idea underneath it is not folklore. Whether a color flatters you depends
on things that are genuinely measurable: the undertone of your skin, how deep
your coloring is, and how much contrast sits between your hair and your face.
Those are numbers. Nobody was measuring them — they were being eyeballed.

YouCam's Facial Color Tones Analyzer returns exactly those numbers. That is the
whole reason this project exists.

## What it does

TrueTone turns one selfie into a color profile you can see on yourself.

1. **Measures your coloring.** The Facial Color Tones Analyzer returns the actual
   hex values of your skin, hair, eyes, brows and lips — `skin #967054`,
   `hair #000000`, `eyes #1e161a`.
2. **Reads your skin.** YouCam Skin AI scores redness, under-eye shadow,
   radiance, texture, shine and eye bags, plus a skin age — so the advice fits
   the skin you have today, not a generic type.
3. **Derives your profile.** Those values are converted to CIELAB and reduced to
   the four axes a color analyst actually works from — undertone (the b\*/a\*
   ratio of skin), depth (skin L\*), contrast (the L\* gap between hair and skin)
   and clarity (skin chroma) — landing on a season such as True Autumn.
4. **Ranks a palette,** scoring each garment by CIEDE2000 distance, lightness
   step and hue geometry, weighted by what the skin reading found. Every verdict
   comes with its reasoning in plain words.
5. **Proves it.** Apparel VTO renders your picks onto your body, and the render
   is then measured: the fabric color is read back out of the image and compared
   against your skin tone in CIELAB.

It also shows its working. Skin AI's per-concern mask layers are composited over
your analyzed face and displayed, so a score becomes something you can point at.
And the palette is scored twice — with the skin reading and without — so you can
see exactly how much your skin's current condition moved the ranking. On a clear
complexion that shift is small, and the app says so rather than implying the
skin data did work it did not do.

## How I built it

React Native (Expo SDK 57, TypeScript), one codebase running as an Android app
and as a web build on Vercel. Server-side API routes hold the API key and
orchestrate three YouCam APIs; the same route implementation serves both
platforms.

| API | Endpoint | Role |
| --- | --- | --- |
| Facial Color Tones Analyzer | `POST /s2s/v2.0/task/skin-tone-analysis` | Measured skin, hair, eye, brow and lip hex |
| AI Skin Analysis (HD) | `POST /s2s/v2.1/task/skin-analysis` | Concern scores + skin age, weighting the palette |
| AI Clothes (Apparel VTO) | `POST /s2s/v2.0/task/cloth-v4` | Renders each garment onto the user |

Each feature is pinned to the newest engine it publishes, which is not the same
version across the suite. Uploads and polling run in parallel, so a full
analysis is one round trip of about eight seconds.

The color reasoning is mine. CIELAB conversion, CIEDE2000 difference, the
four-axis profile and the garment scoring all live in `src/logic/` and make no
API calls at all — they can be checked offline without spending a credit. The
APIs supply measurements; the engine supplies judgment.

## Challenges I ran into

**The original premise was wrong, and testing caught it.** The first design ran
Skin AI on the try-on render, compared it against the baseline, and claimed a
garment *improved your skin* by a measured amount. It was a great pitch. It was
also false: coral (predicted +33) and teal (predicted −16) both moved the
measured skin scores by −1. Apparel VTO replaces fabric without relighting the
face, so the face pixels are essentially unchanged and any skin analyzer must
return the same scores. There was no effect to measure, by construction.

Rather than ship a claim a judge could disprove in two try-ons, I moved the
measurement to something the garment genuinely determines — the fabric-to-skin
color relationship, taken off the render itself.

**The two APIs want opposite things from the same photo.** Skin AI and the tone
analyzer reject frames whose face is small in shot (`error_src_face_too_small`)
— an ordinary chest-up selfie fails outright. Apparel VTO needs the untouched
frame and rejects a face crop with `error_no_shoulder`. The app therefore
uploads the photo twice, cropped for analysis and whole for try-on.
`face_quality.area` flips from `toosmall` to `good` once cropped.

**A silent image-processing bug.** Every sampled fabric color came back
identical, because `sharp`'s `.stats()` reads the input image and ignores a
queued `.extract()`. It was returning whole-image averages while looking
perfectly plausible — the kind of bug that produces numbers rather than errors.

**And then `sharp` could not ship at all.** It worked locally and died on
Vercel: Metro bundles it into the serverless function and rewrites its
`import.meta.url` to `globalThis.__ExpoImportMetaRegistry.url`, which exists
only inside Expo's own server runtime. The function crashed before any of my
code ran. Fabric sampling now decodes JPEG in pure JavaScript, and cropping
moved to the client — `expo-image-manipulator` does it natively on the phone and
via canvas on the web, which turned out both faster and better quality.

## Accomplishments that I'm proud of

**Every number in the app is one it observed.** No score is invented for effect,
and where the engine makes a prediction it is printed next to the measurement
taken off the actual render. They can be compared, and sometimes they disagree
in public. The engine marked Deep Teal down partly because its lightness sits
too close to the wearer's skin; measured off the render, the lightness step was
1.9 — prediction and measurement agreeing for the same reason.

**Choosing the honest product over the impressive one,** after the false premise
had already been built, demoed and written up.

**The app admits when an API barely contributed.** On a clear complexion the
skin reading moves almost nothing, and the screen says that in plain words
instead of dressing it up.

**Chasing the newest engine paid off measurably.** `cloth-v4` cut the render's
drift from the requested swatch from 7.0 ΔE to 1.8 ΔE. Skin Analysis v2.1
returns scores inline instead of a ~1 MB ZIP, cutting analysis from ~11 s to
~8 s and removing a dependency.

**One codebase, two platforms, one server implementation** — Android via Expo Go
and web on Vercel, with the API key living only on the server in both.

## What I learned

Undocumented API behavior I mapped by probing the live endpoints: the apparel
segment is `cloth` (singular — `clothes` 404s); v2.0 takes a flat task payload
and wraps responses in `data` while v1.0 nests both; polling is a path
parameter, not a query string, and reports under `task_status`; Skin AI v2.0
returns a ZIP containing `score_info.json` plus a mask PNG per concern, while
v2.1 will answer inline; `enable_mask_overlay` makes the API composite the masks
for you; and the SD concern set has no `dark_circle`, which is why this app pays
for HD.

I also learned that undertone has to be inferred from the b\*/a\* ratio rather
than b\* alone — b\* by itself mostly tracks how dark skin is, not how warm it
is. Skin always sits in the orange quadrant; the question is how far it leans
within it.

More broadly: the honest version of a product is usually better than the
impressive-sounding one, and it is worth finding that out before a judge does.

## What's next for TrueTone

Sampling the user's own wardrobe instead of a fixed catalog of eight garments;
using the per-concern mask overlays Skin AI already returns to show *where* a
concern sits rather than only that it exists; and extending the profile to the
rest of the fashion suite — the same four axes apply to bags, scarves and
jewelry, so the engine does not need to change to cover them.

---

## Repository

https://github.com/Zenidp/truetone

## Live demo

https://truetone-beige.vercel.app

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

Worth naming on camera: three YouCam APIs, chained — Facial Color Tones supplies
the measurements, Skin AI weights them, Apparel VTO proves it.
