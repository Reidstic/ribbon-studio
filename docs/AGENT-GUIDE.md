# PerfectGift Ribbon Studio — Agent Guide

For an AI agent (or a script) that needs on-brand ribbon assets: PNG stills and
MP4/WebM loops for design work, with full control over every setting and the camera.

> **Note:** this guide was written for v1.4.0 and has not been updated since. For the current list of
> settings, names, ranges and defaults, call `RibbonStudio.schema()` on the running page — it is the source of truth.

Studio version at time of writing: **1.4.0**. Everything below is exposed as `window.RibbonStudio` on the page.

---

## 1. Open the studio in agent mode

Open the studio at a **web address** and add `?agent=1`:

```
https://<where-the-studio-is-hosted>/perfectgift-ribbon-studio.html?agent=1
```

- Agent mode hides every control and **pins the export framing to a fixed
  virtual 1280 × 800 viewport**, so the same settings give the same image no matter
  how big the browser window is. (Without it, framing follows the window.)
- Some browsers/tools can't open local `file://` pages (the Claude desktop app's
  built-in browser can't). If the studio only exists as a file on someone's computer,
  it needs to be hosted first.
- The page needs internet (three.js, JSZip and the font load from CDNs) and **WebGL**
  (Chrome: Settings → System → "Use graphics acceleration when available").
- Keep the tab **visible**. Browsers pause animation in background tabs, which
  stalls video exports (stills are fine).
- What you see on screen in agent mode is a framed preview of exactly what an export
  would contain, so a screenshot of the page is a valid way to look at your work.

You drive it by running JavaScript in the page. Every call below is a plain
function on `window.RibbonStudio`; the async ones return Promises.

## 2. The workflow

```js
await RibbonStudio.whenReady();                 // wait for the first frame — always do this first
RibbonStudio.reset({ seed: 2024 });             // known starting point (defaults + default view)
RibbonStudio.set({ width: 70, waviness: 40, ribbonColor: 'Lilac', backdropColor: 'Violet', ratio: '16:9' });
RibbonStudio.setView({ yaw: 30, pitch: 55, zoom: 35 });
const p = RibbonStudio.preview();               // look at it: p.dataURL (small JPEG, ~640px)
const out = await RibbonStudio.export({ format: 'png' });   // the real asset
```

`set()` returns `{ ok, applied, warnings, state }`. **Read `warnings`**: out-of-range
values are clamped (and reported), unknown setting names are ignored (and reported),
and invalid colors are skipped (and reported). Nothing throws.

Call `RibbonStudio.schema()` any time for the live, authoritative list of settings,
ranges, defaults, options and palettes. `RibbonStudio.help()` prints a short cheat sheet.

## 3. Settings

All values are plain numbers, booleans or strings. Colors accept a palette name
(case-insensitive) or `#RRGGBB`. Settings **persist between calls** (except the four
per-export options noted below), so call `reset()` when you want a clean slate.

| Key | Type / range | Default | Notes |
|---|---|---|---|
| `flatten` | boolean | false | Flat, edge-to-edge 2D render. While on, `width`, `perspective`, `ratio` and the view are ignored (a warning says so). |
| `alphaMask` | boolean | false | **MP4 only.** White ribbon on black, shine off — for building masks. Turning it on switches the export format to MP4; leaving MP4 turns it off. Your own colors return when it is off. **Per-export** (see below). Ignores any background. |
| `width` | 0–100 | 45 | Ribbon width (%). |
| `waviness` | 0–100 | 55 | How much it curves and folds (%). |
| `seed` | integer 0–999999999 | — | Shape seed. Same seed + settings = same ribbon. Change it for a different curve. |
| `stripes` | 1, 2 or 3 | 1 | Lengthwise stripes. |
| `stripeGap` | 0–100 | 0 | Space between stripes (%). Needs 2+ stripes. |
| `ribbonColor` | color | Violet | Stripe 1. |
| `stripe2Color` | color | Indigo | Used when `stripes` ≥ 2. |
| `stripe3Color` | color | Lilac | Used when `stripes` = 3. |
| `backdropColor` | color | Manila | Only visible in exports that include the backdrop. |
| `perspective` | 0–100 | 67 | 0 = isometric/flat, 100 = strong perspective. |
| `shine` | boolean | true | Off = flat unlit color. |
| `glossiness` | 0–100 | 65 | Satin → glossy. Needs shine. |
| `lightAngle` | 0–359 | 40 | Direction of the light around the ribbon (°). |
| `lightHeight` | 5–85 | 42 | Light elevation (°). |
| `animate` | boolean | false | Leave false for stills. Videos animate automatically. |
| `speed` | 0.3–2 | 1 | Video length is `8 / speed` seconds (one seamless loop). |
| `reverse` | boolean | false | Run the loop backwards. |
| `easing` | linear · sine · cubic · quart | linear | Animation curve. |
| `ratio` | 1:1 · 16:9 · 9:16 | 1:1 | Export frame shape. |
| `includeBackground` | boolean | false | PNG only. **Per-export** (see below). |
| `highRes` | boolean | false | Video only: larger size. **Per-export.** |
| `transparentWebm` | boolean | false | WebM, Chromium only. **Per-export.** |
| `bgZoom` | 100–400 | 100 | Background zoom (%). 100 fills the frame. Needs a background (§6). |
| `bgX` | 0–100 | 50 | Background left/right position (%) when it overflows the frame. |
| `bgY` | 0–100 | 50 | Background up/down position (%). |
| `bgShade` | −100–100 | 0 | Darken (negative) or lighten (positive) the background to help the ribbon stand out. |
| `bgStart` | 0–3600 (s) | 0 | Background **video** only: where in the clip playback starts. |

**Per-export options.** `export()` treats `includeBackground`, `highRes`, `transparentWebm`
and `alphaMask` as *off* unless you pass them in that same call (**exception:** `includeBackground`
defaults to *on* while a background image/video is loaded, so a PNG isn't silently transparent), so an earlier export can't
silently change a later one. (`set()` can still set them directly.) `alphaMask: true` with any
format other than `mp4` makes `export()` reject. The background image/video and its framing are
**not** per-export: they persist until `clearBackground()` or `reset()`.

### Brand palette

- **Ribbon colors (primary):** purples **Violet** `#2B0040`, **Lavender** `#64158C`, **Allium** `#9F2BD9`,
  **Lilac** `#DFD9FF`; blues **Indigo** `#1C1540`, **Cobalt** `#35238C`, **Bluebell** `#8066FF`,
  **Periwinkle** `#D9ECFF`; and **Manila** `#F8E9DF`. Names and hex values match the PerfectGift
  guidelines (§3.4 Color); the grays, White and Black are not offered.
- **Backdrop colors:** Violet, Indigo, Lilac, Periwinkle, Manila (unchanged).
- Extra ribbon colors: `#403500`, `#4D2600`, `#4D0000`, `#4D0033`, `#002626`, `#0D2600`
  (the guidelines' darkest shades: Yellow 300, Orange 300, Red 300, Pink 300, Teal 300, Green 300 — §3.5).
- Stay inside the palette unless asked otherwise. Default pairing: Violet ribbon on a Manila backdrop.
- Guideline rules (§3.6 Ribbon misuse) that the tool does not enforce, so you should: **don't use purple and
  blue shades together** (e.g. a Violet ribbon on a Periwinkle backdrop), **don't use secondary colors as
  backdrops**, don't overlay multiple ribbons.

## 4. Camera

`RibbonStudio.setView({...})` (or `set({ view: {...} })`) — applied instantly, all fields optional:

| Field | Meaning |
|---|---|
| `yaw` | Degrees around the ribbon. Default 45. |
| `pitch` | Degrees from straight overhead (0) toward the horizon (90). Default ≈ 65.9. |
| `zoom` | 0 (far) → 100 (close). Default ≈ 11. |
| `target` | `{x,y,z}` world point the camera looks at. Default `{0,0,0}`. |
| `panBy` | `{x,y}` screen-pixel pan relative to now; 30 = one press of the on-screen pan button. |
| `preset` | `"default"` (the opening view) or `"top"` (straight overhead, ribbon upright). Applied first. |

`RibbonStudio.get()` returns `{ settings, view }` — the full current state.
Zooming in far enough crops the ribbon at the frame edge, which is often a nice
look for backgrounds; check with `preview()`.

## 5. Looking before you export

`RibbonStudio.preview({ maxEdge: 640, format: 'jpeg', transparent: false })` renders the
**exact framed composition** an export would produce, at small size:
`{ ok, dataURL, width, height, mime, approxBytes }`. At the default it is well under
100 KB, small enough to look at through a tool result. It never changes state.

Use it to iterate: set → preview → adjust → export once you like it.

## 6. Exporting

```js
const out = await RibbonStudio.export({
  format: 'png',            // png | mp4 | webm | svg | pngseq
  ratio: '16:9',            // any setting can ride along; applied before exporting
  includeBackground: false, // transparent PNG
  filename: 'hero-ribbon.png',   // optional
  uploadUrl: '...',         // optional: POST the result straight to a URL (see §7)
  download: false           // optional: also trigger a normal browser download
});
// → { ok, format, filename, mime, bytes, width, height, seed, durationSec?, warnings, state, upload? }
```

| Format | Output |
|---|---|
| `png` | 2048 on the long edge: 2048×2048 (1:1), 2048×1152 (16:9), 1152×2048 (9:16). Transparent unless `includeBackground`. |
| `mp4` / `webm` | One seamless loop. Standard: 1080 on the short edge (1080×1080, 1920×1080, 1080×1920). `highRes`: 2048 on the long edge. Records in **real time** (`8/speed` s), so allow for that. MP4 needs Chrome/Edge. |
| `svg` | Vector snapshot of the current angle. Rarely needed. |
| `pngseq` | Zip of transparent PNG frames. |

`export()` **rejects** (with a readable message) if the format isn't supported in this
browser, another export is running, or it times out. Check `RibbonStudio.capabilities()`
to see what this browser can do (`formats.mp4`, `formats.webm`, …).

By default the file is **held in the page, not downloaded**. Hand it off with §7.

## 6b. Background image or video

An optional picture or clip that fills the export frame **behind the ribbon**, so you can export
the ribbon animating over real footage as a single MP4/WebM. This is the reliable alternative to
transparent video in Figma.

```js
const r = await RibbonStudio.setBackground({
  src: 'https://example.com/hero.jpg',   // http(s) URL that allows CORS, or a data: URL
  kind: 'image',                         // optional: 'image' | 'video' (guessed from the URL/mime)
  zoom: 120, x: 40, y: 50, shade: -30,   // optional framing + darken/lighten (same as bgZoom/bgX/bgY/bgShade)
  start: 2.5                             // optional, video only (same as bgStart)
});                                      // -> { ok, background:{kind,width,height,durationSec?}, warnings } | { ok:false, error, hint }
RibbonStudio.set({ ratio: '16:9', bgZoom: 150, bgX: 20 });
const p = RibbonStudio.preview();        // shows the media behind the ribbon
await RibbonStudio.export({ format: 'mp4' });
RibbonStudio.clearBackground();
```

- **Getting the media in.** The page can only load a URL (with CORS headers) or a `data:` URL; it
  cannot read files on a computer. A server that doesn't allow CORS is refused with an error rather
  than silently producing broken exports. Practical for small images through a tool call; for big
  files, host them somewhere that sends `Access-Control-Allow-Origin`.
- **Framing.** The media always *fills* the frame (cover fit); the overflow is cropped. `bgZoom`
  crops tighter, `bgX`/`bgY` slide it. The values are fractions, so they carry across 1:1, 16:9
  and 9:16 — but each ratio crops different parts, so re-check with `preview()` after changing `ratio`.
- **Where it shows.** It replaces the backdrop color in: `preview()` (unless `transparent`), `png`
  **with `includeBackground: true`**, `mp4`, and non-transparent `webm`. It is ignored by transparent
  PNG (the default), `transparentWebm`, `pngseq`, `svg`, flatten mode and `alphaMask`.
  `get().background.visible` says whether it is currently being used.
- **Video backgrounds** are muted, start at `bgStart`, and play in real time while a video records, so
  the ribbon animates over moving footage. A clip shorter than the export loop (`8 / speed` s) repeats
  from `bgStart`, and the cut will show — trim or slow the speed down so the clip covers the loop.
  Stills and `preview()` use the frame at `bgStart`. After `set({ bgStart })`, `await whenReady()`
  before `preview()` so the seek has finished.
- Use `bgShade` to improve contrast: a light ribbon over busy footage usually wants a negative value
  (e.g. −30 to −50); a dark ribbon wants a positive one. Check with `preview()`.
- `reset()` removes the background. It is **not** part of `shareURL()`.
- The studio has Undo/Redo buttons for people; they are inactive in agent mode (`?agent=1`), so use `reset()`
  and `set()` to go back.

## 7. Getting the file out

The last export is held in the page. Three ways to move it:

1. **Straight to Figma (PNG/SVG/JPG)** — Figma's `upload_assets` returns single-use
   upload URLs that accept raw bytes. Get a URL from `upload_assets`, then either pass it
   as `uploadUrl` in `export()` or call `await RibbonStudio.upload(url)` after exporting. The
   page POSTs the bytes with the right `Content-Type`. Result: `{ ok, status, response }` or
   `{ ok:false, error, hint }`.
   *Not yet confirmed live:* browsers enforce CORS on this POST, so it can fail if Figma's
   upload endpoint doesn't allow it. If it fails, the export is still held — use 2 or 3.
2. **Download** — `RibbonStudio.download()` saves the last export through the browser's
   normal download (usually the Downloads folder), where a file-capable tool can pick it up.
3. **Read the bytes** — `await RibbonStudio.readExport({ offset: 0, length: 150000 })` returns
   base64 chunks (`{ base64, offset, length, total, done }`). Practical for small files only.

**Video can't go through Figma's `upload_assets`** (it accepts PNG, JPG, GIF, WebP and SVG, up to
10 MB). For MP4/WebM use `download()` (or option 3) and place the file in the design by hand.
`upload()` refuses video and files over 10 MB with an explanation rather than failing silently.

## 8. Reproducing and sharing a look

`RibbonStudio.shareURL()` returns a link that reopens the studio with every setting,
the seed and the camera restored (and agent mode on). Save it with the asset so the exact
look can be regenerated or tweaked later.

## 9. Recipes

**Transparent hero ribbon for a page (16:9 PNG):**
```js
RibbonStudio.reset({ seed: 311 });
RibbonStudio.set({ width: 65, waviness: 60, ribbonColor: 'Lilac', ratio: '16:9' });
RibbonStudio.setView({ yaw: 20, pitch: 60, zoom: 40 });
await RibbonStudio.export({ format: 'png' });
```

**Striped ribbon on a brand backdrop (square PNG with background):**
```js
RibbonStudio.reset({ seed: 88 });
RibbonStudio.set({ stripes: 3, stripeGap: 25, ribbonColor: 'Violet', stripe2Color: 'Lilac',
                   stripe3Color: 'Periwinkle', backdropColor: 'Manila' });
await RibbonStudio.export({ format: 'png', includeBackground: true });
```

**Ribbon animating over a background video (16:9 MP4):**
```js
RibbonStudio.reset({ seed: 21 });
await RibbonStudio.setBackground({ src: 'https://cdn.example.com/hero-loop.mp4', kind: 'video', start: 1 });
RibbonStudio.set({ ratio: '16:9', ribbonColor: 'Lilac', speed: 1, bgZoom: 110 });
RibbonStudio.preview();                        // check the framing first
await RibbonStudio.export({ format: 'mp4' });  // ~8 s, real time; keep the tab visible
```

**Looping motion asset (9:16 MP4 for stories):**
```js
RibbonStudio.reset({ seed: 5 });
RibbonStudio.set({ ratio: '9:16', easing: 'sine', speed: 1 });
await RibbonStudio.export({ format: 'mp4' });   // ~8 s; keep the tab visible
```

**Top-down flat shape:** `RibbonStudio.set({ perspective: 0, view: { preset: 'top' } })`.

## 10. Things that trip people up

- Call `whenReady()` first; nothing renders before the first frame.
- Read `warnings` from `set()` — a typo in a setting name doesn't throw.
- Don't change the window size to change framing; use `ratio`, `zoom` and `view`.
- `animate:true` leaves the ribbon mid-motion; for reproducible stills keep it `false`.
- Videos take real time and need a visible tab. Don't start a second export until the first resolves.
- Settings persist; `reset()` between unrelated assets (it also removes the background).
- A background appears in a PNG only when `includeBackground` is on. `export()` turns it on by default
  while a background is loaded; pass `includeBackground: false` for a transparent PNG.
- `alphaMask` is MP4-only and per-export: turning it on switches the format to MP4, and the format
  select leaving MP4 turns it off. Read the warning `set()` gives when it switches the format.
- Flatten mode ignores `width`, `perspective`, `ratio` and the camera.
