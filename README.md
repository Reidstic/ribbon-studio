# PerfectGift Ribbon Studio

A web tool that generates on-brand 3D ribbon assets for PerfectGift — stills,
loops and image sequences — that the client can use in-house. Created by
[Matchstic](https://matchstic.com) with Claude.

- Live ribbon preview with orbit camera, perspective, colors from the PerfectGift palette, shine / glossiness, thickness, stripes, three ribbon styles — **Waves**, **Twist** and **Loops** — each with its own animation, backdrop color or image/video
- Exports: **PNG**, **SVG**, **MP4**, **WebM**, **PNG sequence** (transparent, zipped), plus a *Flatten* fill mode and an *Alpha mask* MP4 mode
- Undo / redo for every edit, and shareable links that carry the whole look
- An agent interface (`?agent=1` → `window.RibbonStudio`) so an AI agent can drive the tool, e.g. from Figma

## Run it

No build step. It's plain HTML, CSS and JavaScript.

- **Locally:** open `index.html` in Chrome, or serve the folder (`python3 -m http.server`) and open the address.
- **Hosted:** any static host. On Netlify: connect this repository, leave the build command empty and set the publish directory to the repository root (`/`). Every push to `main` then redeploys.

Libraries (three.js r128, JSZip 3.10.1) and the DM Sans font load from CDNs, so the page needs an internet connection.

## Project layout

```
index.html        Page markup; loads css/ and js/ in order
css/styles.css    All styling
js/               The app, split by concern (plain scripts sharing one global scope — order matters)
docs/             Architecture notes, agent guide
tests/            Playwright test suites (see tests/README.md)
CHANGELOG.md      What changed in each version
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for what each file does and the rules that must hold when changing things.

## Versioning

[Semantic versioning](https://semver.org): `MAJOR.MINOR.PATCH`.

| Change | Bump | Example |
| --- | --- | --- |
| Small tweak or fix | patch | `2.0.0` → `2.0.1` |
| New feature | minor | `2.0.1` → `2.1.0` |
| Big revamp | major | `2.1.0` → `3.0.0` |

The version lives in one place: `APP_INFO` in `js/config.js`. Add a matching entry to `CHANGELOG.md` with every change.

## Agent interface

Open the page at a web address with `?agent=1`, then use `window.RibbonStudio` (`schema()`, `get()`, `set({...})`, `setView({...})`, `export({...})`, …).
`RibbonStudio.schema()` lists every setting with its range and default and is the source of truth. `docs/AGENT-GUIDE.md` is the original walkthrough (written for v1.4.0).

## Third-party

three.js r128 (MIT), JSZip 3.10.1 (MIT / GPLv3), DM Sans (SIL OFL) — all loaded from public CDNs.
