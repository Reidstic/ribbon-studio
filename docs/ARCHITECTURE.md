# Architecture

Plain HTML/CSS/JS, **no build step and no modules**: `index.html` loads each file in `js/` as a classic
script, in the order below. They share one global scope (that's why order matters and why there's no
`import`). Style is ES5 `var` / `function`.

## File map (load order)

| File | What's in it |
| --- | --- |
| `js/config.js` | Version (`APP_INFO`), agent-mode detection, constants, color palettes, easing |
| `js/utils.js` | Math/color helpers, seeded RNG, `generateWaveParams` |
| `js/state.js` | The `state` object, "effective" getters (alpha mask overrides), share-link encode/decode |
| `js/scene.js` | three.js scene, renderer, lights, cameras, mesh/material creation |
| `js/ribbon-path.js` | The ribbon's centerline and frames (`buildRibbonPath`): waves, plus Twist and Loops |
| `js/ribbon.js` | Ribbon geometry (`rebuildRibbon`), stripe/edge meshes, colors, backdrop contrast |
| `js/background.js` | Background image/video layer, cropping, darken/lighten |
| `js/camera.js` | Orbit/zoom/pan controls, framing, `computeGuideRect()` |
| `js/render-loop.js` | The animation loop |
| `js/export-png.js` / `export-svg.js` / `export-video.js` / `export-flatten.js` / `export-sequence.js` | Export paths |
| `js/ui.js` | Controls wiring and swatches |
| `js/history.js` | Undo / redo (snapshots of everything an edit can change) |
| `js/crop-guide.js` | The on-screen crop guide |
| `js/init.js` | `init()` |
| `js/agent.js` | `window.RibbonStudio` (settings table, view, export, schema) |

Load-time code that runs while scripts are loading (share-link decode in `state.js`, the camera restore in
`camera.js`, the settings registration in `agent.js`) may only use things defined in files **above** it.
Everything else runs after `load`, when all files are present.

## Rules that must hold

1. `computeGuideRect()` is the single source of truth for the export frame.
2. The ribbon is centered in the free space with `camera.setViewOffset` (a fraction from
   `computeShiftFracTarget`). Exports re-apply that fraction at their own resolution, then crop.
   Never clear the view offset for exports.
3. Alpha mask mode is an override layer. Rendering and export code must read `effectiveRibbonColors()`,
   `effectiveBgColor()` and `effectiveShading()`, never `state.ribbonColor` / `state.bgColor` /
   `state.shading` directly.
4. Exports temporarily resize the shared WebGL renderer: always save and restore it.
5. Stripes are 3 meshes (plus 3 edge-wall meshes) that always exist; stripe count only toggles visibility.
6. A new setting needs: `state` entry + share-link encode/decode + UI control + sync on reset/restore +
   an entry in `AGENT_SETTINGS` (which also makes it undoable) + an "effective" getter if alpha mask
   should override it.
7. SVG icons using `stroke="currentColor"` are colored with the CSS `color` property, not `stroke`.
8. Never combine `width:100%` with opposing negative margins on a normal-flow block.
9. Do not upgrade three.js without re-checking every color (color management changed after r128).
10. `scene.background` must always be set through `sceneBackground()`.
11. Anything a share link can restore must be declared **before** `tryApplySharedStateFromURL()` runs
    (see `config.js` / `state.js`); a later `var x = ...` would overwrite the restored value.
12. Twist and Loops (`state.twist`, `state.loopCount`, …) reshape the centerline in `ribbon-path.js`.
    While `ribbonIsShaped()` is true the ribbon is forced to 1 stripe and Flatten fill is off; the UI locks
    those controls (`applyShapeStyleUI` in `ui.js`), the share-link decode enforces it, and `AGENT_APPLY_FIRST`
    applies the shape keys before `stripes`/`flatten` so undo and the agent API can unlock and set them in one go.
13. Every animated shape must repeat exactly after one loop (`timePhase` 0 == 2π): use integer
    frequencies or `sin`/`cos` of `timePhase` — `tests/shape_test.py` checks it for every shape.
14. The back of the ribbon shades like the front: the bottom face's normals are `+up` (not `-up`), and the
    ribbon's standard material removes three.js's back-face normal flip (`makeBackFaceMatchFront` in `scene.js`).
    Specular highlights can still differ slightly because the view vector differs.

## Verifying a change

```
for f in js/*.js; do node --check "$f"; done      # syntax
tests/run_all.sh                                   # logic/state (stub three.js — no pixels)
```
Then look at the result in Chrome: the tests cannot see the render.
