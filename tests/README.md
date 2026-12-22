# Tests

Headless-Chromium (Playwright, Python) suites that exercise the app through its
own UI and the `window.RibbonStudio` agent API.

```
pip install playwright && playwright install chromium
npm install jszip        # harness.py loads JSZip from node_modules; adjust JSZIP path if needed
./run_all.sh
```

**Important:** `harness.py` replaces three.js with a stub, so the suites verify
logic, state, undo/redo, exports plumbing and (where a test installs real
geometry classes, e.g. `thickness_test.py`) vertex data. They do **not** render
pixels. After any change to rendering, look at the result in Chrome.

| Suite | Covers |
| --- | --- |
| `agent_test.py` | Agent API, schema, UI sync, alpha mask, view, export plumbing |
| `bg_test.py` | Background image/video, crop, darken/lighten, backdrop auto-check |
| `hist_test.py` | Undo / redo |
| `colors_test.py` | Palette and swatches |
| `thickness_test.py` | Slab geometry, shine, thickness UI |
| `shape_test.py` | Ribbon styles (Waves/Twist/Loops): settings, locking, undo, share links, seamless animation, geometry sanity |
| `extra.py` | Misc. regression checks |
