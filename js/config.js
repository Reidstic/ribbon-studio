// ============================================================
// Constants
// ============================================================
// Version info — the ONE place to update when handing over a new build.
// Shown in the panel footer, logged to the console on startup, and
// included in the startup-error details (so a support request carries it).
var APP_INFO = {
  name: 'PerfectGift Ribbon Studio',
  version: '1.6.2',
  build: '2026.12.15',
  credit: 'Created by Matchstic with Claude'
};
function appVersionLine(){ return 'v' + APP_INFO.version + ' \u00b7 build ' + APP_INFO.build; }

// ---- Agent mode ----
// Opened with ?agent=1 (or #agent=1), or switched on via window.RibbonStudio.
// Hides every control and pins the export framing to a fixed virtual
// viewport, so identical settings produce identical output no matter how
// big the browser window happens to be. Everything that decides export
// framing asks viewSize() for the window size instead of reading
// window.innerWidth/innerHeight directly; the live on-screen view still
// follows the real window.
var AGENT_VIEW_W = 1280, AGENT_VIEW_H = 800;
var agentMode = /[?&#]agent=(1|true)(&|$)/.test(window.location.search + '&' + window.location.hash.replace(/^#/, ''));
function viewSize(){
  return agentMode ? { w: AGENT_VIEW_W, h: AGENT_VIEW_H } : { w: window.innerWidth, h: window.innerHeight };
}

var LENGTH = 6.2;
var SEGMENTS = 200;
var N = SEGMENTS + 1;
var WIDTH_MIN = 0.15, WIDTH_MAX = 2.8;
var STRIPE_GAP_MAX = 1.2; // world units of additional push per stripe-step at 100% gap
function stripeGapFromPercent(p){ return (p / 100) * STRIPE_GAP_MAX; }
var LOOP_DURATION = 4; // seconds — animation period & recorded video length
// The Speed slider shows a friendly 0.3–2.0× label, but actual motion is
// scaled down from that so the displayed "1.00×" now runs at what used to
// be 0.5× — and the slider's max no longer exceeds the old 1.0× speed.
var SPEED_SCALE = 0.5;

// Export aspect ratio. Declared here, NOT next to the guide math, because a
// shared link is decoded at module load (see tryApplySharedStateFromURL) —
// anything the link can restore must already exist, and a later `var x = ...`
// initializer would silently overwrite the restored value.
var EXPORT_RATIOS = { '1:1': { w:1, h:1 }, '16:9': { w:16, h:9 }, '9:16': { w:9, h:16 } };
var exportRatio = '1:1';

// Standard ease-in-out curves (easings.net formulas). All four have zero
// velocity at both t=0 and t=1, which is exactly what makes them loop
// seamlessly here — the animation wraps from t=1 back to t=0 every cycle,
// and matching endpoint velocities means that wrap has no visible "pop"
// in speed, only the curve's shape in between changes.
var EASING_FUNCTIONS = {
  linear: function(t){ return t; },
  sine:   function(t){ return -(Math.cos(Math.PI * t) - 1) / 2; },
  cubic:  function(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; },
  quart:  function(t){ return t < 0.5 ? 8*t*t*t*t : 1 - Math.pow(-2*t + 2, 4) / 2; }
};
// rawFraction: 0..1 raw progress through the loop (before easing/direction).
// Used by the live render loop and every export path identically, so a
// recorded video/PNG-sequence always matches what was playing live.
function computeTimePhase(rawFraction){
  var t = ((rawFraction % 1) + 1) % 1;
  var ease = EASING_FUNCTIONS[state.easing] || EASING_FUNCTIONS.linear;
  return ease(t) * Math.PI * 2 * state.direction;
}
var LIGHT_DIST = 9; // only direction matters for a directional light; distance just sizes the gizmo math
var CROP_PADDING = 24; // px kept clear above/below the export crop
var CROP_PADDING_X = 64; // px kept clear left/right of it on desktop (beside the viewport edge and the panel)
var ROUGHNESS_GLOSSY = 0.15, ROUGHNESS_SATIN = 0.75;
var DEFAULT_RADIUS = 9.5, MIN_R = 1.8, MAX_R = 20;
// The camera's true FOV blends between these based on the Perspective
// slider: BASE_FOV is the normal view; ISO_FOV is a deliberately narrow
// "telephoto" angle that, combined with pulling the camera back to
// compensate, reads as a near-isometric/flat look — a perspective camera
// can't become truly orthographic, but this is the standard trick for
// getting arbitrarily close to it.
var BASE_FOV = 42, ISO_FOV = 4;
// The Perspective slider itself stays a plain 0–100 range in the UI, but
// internally represents an effective 0–150%: dragging it to its own max
// reaches 1.5x BASE_FOV's blend position (extrapolated past the "normal"
// 100% point), unlocking a noticeably wider angle without the slider
// track itself needing to show anything above 100.
var PERSPECTIVE_SCALE = 1.5;
var DEFAULT_THETA = Math.PI / 4, DEFAULT_PHI = 1.15;
// The ribbon's centerline always runs along world-X. At phi=0 (straight
// overhead), the camera's screen-vertical axis lines up exactly with
// world-X when theta = 90° — so Top view snaps here rather than wherever
// theta happened to be, giving a consistent "ribbon standing upright"
// result every time instead of depending on prior rotation.
var TOP_VIEW_THETA = Math.PI / 2;
var ROTATE_SPEED = 0.0058;

// Brand palette: hex values and names match the PerfectGift guidelines ("Color",
// Primary Palette). A subset on purpose: Allium, Bluebell, Lavender and Cobalt
// are brand colors that this tool doesn't offer.
// Primary palette (guidelines §3.4, grays left out), laid out in two rows:
// the purples (+ Manila) first, then the blues. Order only affects the
// swatch layout — defaults and the agent API look colors up by name.
var RIBBON_COLORS = [
  { hex:'#2B0040', name:'Violet' },
  { hex:'#64158C', name:'Lavender' },
  { hex:'#9F2BD9', name:'Allium' },
  { hex:'#DFD9FF', name:'Lilac' },
  { hex:'#F8E9DF', name:'Manila', breakAfter:true },
  { hex:'#1C1540', name:'Indigo' },
  { hex:'#35238C', name:'Cobalt' },
  { hex:'#8066FF', name:'Bluebell' },
  { hex:'#D9ECFF', name:'Periwinkle' }
];
function ribbonHex(name){
  for (var i = 0; i < RIBBON_COLORS.length; i++) if (RIBBON_COLORS[i].name === name) return RIBBON_COLORS[i].hex;
  return RIBBON_COLORS[0].hex;
}
// Secondary ribbon colors — shown as a second row under the primary swatches.
// Hex values and names match the PerfectGift guidelines, "Secondary Palette"
// (each color's darkest, 300 shade). Names are also what the agent API accepts.
var RIBBON_COLORS_SECONDARY = [
  { hex:'#403500', name:'Yellow 300' },
  { hex:'#4D2600', name:'Orange 300' },
  { hex:'#4D0000', name:'Red 300' },
  { hex:'#4D0033', name:'Pink 300' },
  { hex:'#002626', name:'Teal 300' },
  { hex:'#0D2600', name:'Green 300' }
];
var BG_COLORS = [
  { hex:'#2B0040', name:'Violet' },
  { hex:'#1C1540', name:'Indigo' },
  { hex:'#DFD9FF', name:'Lilac' },
  { hex:'#D9ECFF', name:'Periwinkle' },
  { hex:'#F8E9DF', name:'Manila' }
];

var prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
