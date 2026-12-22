# Changelog

Versions follow [semantic versioning](https://semver.org): patch = small tweak, minor = new feature,
major = big revamp. The version is `APP_INFO` in `js/config.js`.

## 2.1.0 — 2026-12-22

The three ribbon styles are now one-at-a-time, each with its own look and animation.

### Changed
- **Style selector (Ribbon section): Waves / Twist / Loops.** Exactly one is active, and the panel shows only that
  style's controls (Waves: Waviness · Twist: Twist · Loops: Loops, Size, Position). Stripes, Gap and Flatten fill
  work with Waves only and are locked (dimmed, with a note) for the other two.
- **Waves** animate as they always have.
- **Twist** is a still, gently curved ribbon that twists about its length. It animates by spinning about its
  length while the twist swells and relaxes. Twist 0 is a plain spinning band.
- **Loops** are now a flat, Hot Wheels-style track: the band never rolls or tilts, and the strands never touch
  (each loop drifts sideways by more than a ribbon width; successive loops zig-zag). They animate as a bounce:
  the loops squash down and spring back. Loops go from 1 to 3 (there is no "Off" — pick Waves instead).
- Loop **Tilt** was removed (loops are always upright and level). Reroll shape is hidden for Loops.
- Agent API: new `shape` setting (`waves` | `twist` | `loops`); `loops` is now 1–3; `twist` defaults to 50;
  `loopTilt` is gone.
- Share links carry the style (`md`). Links made by 2.0.0 still open: loops open as Loops, twist-only as Twist.

### Checked
- Strand clearance across 243 loop/size/position/width/phase combinations (closest approach 0.09 world units).

## 2.0.0 — 2026-12-22

A big revamp: new ribbon shapes, and the project moves from a single HTML file to a proper repository.

### Added
- **Twist** (Ribbon section): organic twisting of the ribbon along its length, built from several
  layered waves of different sizes so it never looks repetitive. Animates as a rolling twist.
- **Loops** (Ribbon section): 0–3 loop-de-loops, with **Size**, **Position** along the ribbon and **Tilt**
  (leaned over → upright) controls. Animates as a gentle sway along the ribbon with a slight nod.
- Twist and Loops can be combined, and both work with Thickness, Shine, colors, backdrop and every export.
- While either is on, **Stripes** and **Flatten fill** are locked (the ribbon is a single, non-flattened
  ribbon). Setting both back to Off unlocks them; the old stripe count is not restored.
- Agent settings `twist`, `loops`, `loopSize`, `loopPosition`, `loopTilt`; share links carry them (`tw`, `lc`,
  `ls`, `lp`, `lt`); every one is undoable.
- `tests/shape_test.py`.

### Changed
- **The back of the ribbon now shades identically to the front** (same diffuse light and color), including
  the thickness slab's underside.
- Project restructured: `index.html` + `css/` + `js/` (one file per concern), `docs/`, `tests/`,
  `README.md`. No behavior change from 1.6.2 in that step.

### Known limits
- Specular highlights on the back can differ slightly from the front, because they depend on the view angle.
- A loop at maximum size is large and can leave the frame at the default camera; zoom out or reduce Size.

## 1.6.2 — 2026-12-17
- Shine toggle restored (default on, top of Surface). With Shine off the ribbon and its edge render as flat color.

## 1.6.1
- Brighter, glossier edge (it follows the Glossiness setting).

## 1.6.0
- Real thickness: the ribbon is a slab with top and bottom faces, side walls and end caps. Thickness slider moved to Ribbon.

## 1.5.0
- Thin edge bead (superseded by 1.6.0).

## 1.4.0
- New ribbon colors: Lavender, Allium, Cobalt, Bluebell.

## 1.3.0
- Fixed the ribbon painting beneath a background image in the preview; "Include backdrop" auto-checks;
  Darken/lighten slider for the background; Undo / Redo.

## 1.2.0
- Alpha mask moved to Export (MP4 only); background image/video layer.

## 1.1.x
- Brand color corrections against the PerfectGift guidelines.

## 1.0.0
- First version with the agent interface (`window.RibbonStudio`).
