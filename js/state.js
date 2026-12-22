// ============================================================
// App state
// ============================================================
var state = {
  widthPercent: 45,
  wavinessPercent: 55,
  easing: 'linear',
  ribbonColor: ribbonHex('Violet'), // Violet — also always stripe 1's color
  stripeCount: 1,
  stripeGapPercent: 0,
  stripe2Color: ribbonHex('Indigo'),
  stripe3Color: ribbonHex('Lilac'),
  bgColor: '#F8E9DF', // Manila — explicit since it's no longer BG_COLORS[0] after reordering to match the ribbon palette
  alphaMask: false,
  lightAzimuth: 40,
  lightElevation: 42,
  animate: false,
  speed: 1,
  direction: 1,
  shading: true,
  glossiness: 65,
  thickness: 40,
  shape: 'waves',    // the ribbon's style, one at a time: 'waves' | 'twist' | 'loops'
  twist: 50,         // Twist style: how much the ribbon twists (0-100)
  loopCount: 1,      // Loops style: 1-3 loop-de-loops
  loopSize: 50,
  loopPosition: 50,
  flatten: false,
  perspective: 100
};

// Alpha mask mode overrides the user's color and shine choices WITHOUT
// overwriting them: everything that renders or exports reads these
// "effective" values, while state.ribbonColor / bgColor / shading keep
// holding what the user actually picked. Turning the mode off therefore
// restores exactly what they had, and share links carry both.
var RIBBON_SHAPES = ['waves', 'twist', 'loops'];
// Twist and Loops reshape the ribbon into something stripes and Flatten fill can't
// follow, so those controls lock unless the style is Waves (see applyShapeStyleUI).
function ribbonIsShaped(){ return state.shape !== 'waves'; }

function effectiveRibbonColors(){
  return state.alphaMask ? ['#FFFFFF', '#FFFFFF', '#FFFFFF'] : [state.ribbonColor, state.stripe2Color, state.stripe3Color];
}
function effectiveBgColor(){ return state.alphaMask ? '#000000' : state.bgColor; }
function effectiveShading(){ return state.alphaMask ? false : state.shading; }

var currentSeed = Math.floor(Math.random() * 1e9);
var waveParams = generateWaveParams(currentSeed);

// ============================================================
// Share link: pack the current settings into the URL hash so a link can
// be copied and opened by someone else to reproduce the exact same look.
// Hash (not a query param) so this works identically whether the file is
// opened locally or hosted, and nothing gets sent to a server.
// ============================================================
function encodeSharePayload(obj){
  var json = JSON.stringify(obj);
  var b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeSharePayload(str){
  var b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  var json = decodeURIComponent(escape(atob(b64)));
  return JSON.parse(json);
}

function buildShareURL(){
  var payload = {
    w: state.widthPercent,
    v: state.wavinessPercent,
    ez: state.easing,
    rc: state.ribbonColor,
    sc: state.stripeCount,
    sg: state.stripeGapPercent,
    rc2: state.stripe2Color,
    rc3: state.stripe3Color,
    bc: state.bgColor,
    sh: state.shading ? 1 : 0,
    gl: state.glossiness,
    tk: state.thickness,
    md: state.shape,
    tw: state.twist,
    lc: state.loopCount,
    ls: state.loopSize,
    lp: state.loopPosition,
    la: state.lightAzimuth,
    le: state.lightElevation,
    sp: state.speed,
    dir: state.direction,
    seed: currentSeed,
    th: camState.theta,
    ph: camState.phi,
    ra: camState.radius,
    tx: camState.target.x,
    ty: camState.target.y,
    tz: camState.target.z,
    fl: state.flatten ? 1 : 0,
    pv: state.perspective,
    er: exportRatio
  };
  var base = window.location.href.split('#')[0];
  return base + '#s=' + encodeSharePayload(payload);
}

var sharedStateApplied = false;
// Camera fields can't be applied immediately — camState doesn't exist yet
// at this point in the script — so they're parsed here and stashed for
// applyPendingSharedCamera() to pick up once camState is set up below.
var pendingSharedCamera = null;
function tryApplySharedStateFromURL(){
  var hash = window.location.hash || '';
  var match = hash.match(/[#&]s=([^&]+)/);
  if (!match) return;
  try {
    var p = decodeSharePayload(match[1]);
    if (typeof p.w === 'number') state.widthPercent = clamp(p.w, 0, 100);
    if (typeof p.v === 'number') state.wavinessPercent = clamp(p.v, 0, 100);
    if (typeof p.ez === 'string' && EASING_FUNCTIONS.hasOwnProperty(p.ez)) state.easing = p.ez;
    if (typeof p.rc === 'string') state.ribbonColor = p.rc;
    if (typeof p.sc === 'number') state.stripeCount = clamp(Math.round(p.sc), 1, 3);
    if (typeof p.sg === 'number') state.stripeGapPercent = clamp(p.sg, 0, 100);
    if (typeof p.rc2 === 'string') state.stripe2Color = p.rc2;
    if (typeof p.rc3 === 'string') state.stripe3Color = p.rc3;
    if (typeof p.bc === 'string') state.bgColor = p.bc;
    if (typeof p.sh === 'number') state.shading = !!p.sh;
    if (typeof p.gl === 'number') state.glossiness = clamp(p.gl, 0, 100);
    if (typeof p.tk === 'number') state.thickness = clamp(p.tk, 0, 100);
    if (typeof p.tw === 'number') state.twist = clamp(Math.round(p.tw), 0, 100);
    if (typeof p.lc === 'number') state.loopCount = clamp(Math.round(p.lc), 1, 3);
    if (typeof p.ls === 'number') state.loopSize = clamp(Math.round(p.ls), 0, 100);
    if (typeof p.lp === 'number') state.loopPosition = clamp(Math.round(p.lp), 0, 100);
    if (typeof p.md === 'string' && RIBBON_SHAPES.indexOf(p.md) >= 0) state.shape = p.md;
    else if (typeof p.lc === 'number' && p.lc > 0) state.shape = 'loops';        // links made by 2.0.0 had no style key
    else if (typeof p.tw === 'number' && p.tw > 0) state.shape = 'twist';
    if (typeof p.la === 'number') state.lightAzimuth = ((p.la % 360) + 360) % 360;
    if (typeof p.le === 'number') state.lightElevation = clamp(p.le, 5, 85);
    if (typeof p.sp === 'number') state.speed = clamp(p.sp, 0.3, 2);
    if (typeof p.dir === 'number') state.direction = (p.dir === -1) ? -1 : 1;
    if (typeof p.fl === 'number') state.flatten = !!p.fl;
    if (typeof p.pv === 'number') state.perspective = clamp(p.pv, 0, 150);
    // A shaped ribbon is always a single, non-flattened ribbon.
    if (ribbonIsShaped()){ state.stripeCount = 1; state.flatten = false; }
    if (typeof p.er === 'string' && EXPORT_RATIOS.hasOwnProperty(p.er)) exportRatio = p.er;
    if (typeof p.seed === 'number'){
      currentSeed = p.seed;
      waveParams = generateWaveParams(currentSeed);
    }
    if (typeof p.th === 'number' && typeof p.ph === 'number' && typeof p.ra === 'number'){
      pendingSharedCamera = {
        theta: p.th,
        phi: p.ph,
        radius: p.ra,
        tx: (typeof p.tx === 'number') ? p.tx : 0,
        ty: (typeof p.ty === 'number') ? p.ty : 0,
        tz: (typeof p.tz === 'number') ? p.tz : 0
      };
    }
    sharedStateApplied = true;
  } catch (err){
    // Malformed or unrecognized link data — fall back to defaults quietly.
  }
}
tryApplySharedStateFromURL();
