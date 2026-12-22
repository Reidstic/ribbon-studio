// ============================================================
// Agent interface: window.RibbonStudio
// A scripting surface for AI agents (and anyone else driving the page from
// code). It never touches state directly where a control already exists —
// it moves the real on-screen controls and fires their real events — so a
// value set through here behaves exactly like one set by hand, and the
// panel (when visible) always agrees with what's rendering.
// ============================================================
var lastExport = null;      // { blob, name } from the most recent export()
var agentViewTimer = null;

function elById(id){ return document.getElementById(id); }
function setRange(id, v){
  var el = elById(id);
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function setCheck(id, on){
  var el = elById(id);
  if (el.checked === !!on) return;
  el.checked = !!on;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function resolveColor(v, palettes){
  if (typeof v !== 'string') return null;
  var t = v.trim();
  if (/^#?[0-9a-f]{6}$/i.test(t)) return '#' + t.replace('#', '').toUpperCase();
  var lower = t.toLowerCase();
  for (var i = 0; i < palettes.length; i++){
    for (var j = 0; j < palettes[i].length; j++){
      if (palettes[i][j].name.toLowerCase() === lower) return palettes[i][j].hex;
    }
  }
  return null;
}
// Keeps the swatch rows in the panel pointing at whatever color is
// actually in use, however it got set.
function syncSwatchUI(containerId, hex){
  var container = elById(containerId);
  if (!container) return;
  var matched = false, custom = null;
  Array.prototype.forEach.call(container.querySelectorAll('.swatch'), function(sw){
    if (sw.classList.contains('swatch-custom')){ custom = sw; return; }
    var is = (sw.getAttribute('data-hex') || '').toLowerCase() === hex.toLowerCase();
    sw.setAttribute('aria-pressed', String(is));
    if (is) matched = true;
  });
  if (custom){
    if (!matched){
      custom.style.background = hex;
      custom.classList.add('has-value');
      custom.classList.toggle('icon-on-light', hexLuminance(hex) >= 0.55);
    }
    custom.setAttribute('aria-pressed', String(!matched));
    var input = container.querySelector('input[type=color]');
    if (input) input.value = hex.toLowerCase();
  }
}
function setColorState(key, containerId, hex){
  state[key] = hex;
  if (key === 'bgColor') applyBackground(); else applyRibbonColor();
  syncSwatchUI(containerId, hex);
}

var AGENT_DEFAULTS_VIEW = { yaw: 45, pitch: 65.9, zoom: 11 };
var RADS = Math.PI / 180;
var AGENT_SETTINGS = [
  { key:'flatten', type:'boolean', def:false, group:'Mode',
    desc:'Flatten fill: orthographic, edge-to-edge 2D render of the ribbon. Camera is locked while on; width/perspective/ratio/view are ignored.',
    get:function(){ return state.flatten; }, set:function(v){ setCheck('flattenToggle', v); } },
  { key:'alphaMask', type:'boolean', def:false, group:'Export',
    desc:'MP4 only: alpha mask mode, white ribbon on a black backdrop with shine off, for making masks. Turning it on switches the export format to MP4; leaving MP4 turns it off. Your color/shine choices are kept and return when it is off. Per-export: export() treats it as false unless you pass it (with format "mp4").',
    get:function(){ return state.alphaMask; },
    set:function(v){
      if (v && elById('exportFormat').value !== 'mp4'){
        if (!mp4Supported) return;
        var sel = elById('exportFormat');
        sel.value = 'mp4';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      setCheck('alphaMaskToggle', v);
    } },
  { key:'width', type:'number', min:0, max:100, step:1, def:45, group:'Ribbon', unit:'%',
    desc:'Ribbon width.',
    get:function(){ return state.widthPercent; }, set:function(v){ setRange('widthSlider', v); } },
  { key:'waviness', type:'number', min:0, max:100, step:1, def:55, group:'Ribbon', unit:'%',
    desc:'How much the ribbon curves and folds. 0 is a nearly straight band.',
    get:function(){ return state.wavinessPercent; }, set:function(v){ setRange('wavinessSlider', v); } },
  { key:'seed', type:'integer', min:0, max:999999999, def:null, group:'Ribbon',
    desc:'Shape seed. Same seed + same settings = the same ribbon. Change it to get a different curve.',
    get:function(){ return currentSeed; },
    set:function(v){ currentSeed = v; waveParams = generateWaveParams(currentSeed); needsRebuild = true; } },
  { key:'shape', type:'enum', options:['waves','twist','loops'], def:'waves', group:'Ribbon',
    desc:'Ribbon style, one at a time. waves = ripples that travel along the ribbon (uses waviness and seed). twist = the ribbon twists about its length (uses twist and seed); animates by spinning. loops = a flat Hot Wheels-style track with 1-3 loop-de-loops (uses loops, loopSize, loopPosition); animates as a bounce. twist and loops force 1 stripe and turn flatten off.',
    get:function(){ return state.shape; },
    set:function(v){ var b = document.querySelector('#shapeGroup .segment-btn[data-shape="' + v + '"]'); if (b) b.click(); } },
  { key:'twist', type:'number', min:0, max:100, step:1, def:50, group:'Ribbon', unit:'%',
    desc:'Amount of twist. Only used when shape is twist.',
    get:function(){ return state.twist; }, set:function(v){ setRange('twistSlider', v); } },
  { key:'loops', type:'integer', min:1, max:3, step:1, def:1, group:'Ribbon',
    desc:'Number of loop-de-loops. Only used when shape is loops.',
    get:function(){ return state.loopCount; },
    set:function(v){ var b = document.querySelector('#loopCountGroup .segment-btn[data-count="' + v + '"]'); if (b) b.click(); } },
  { key:'loopSize', type:'number', min:0, max:100, step:1, def:50, group:'Ribbon', unit:'%',
    desc:'Size of each loop. Only used when shape is loops.',
    get:function(){ return state.loopSize; }, set:function(v){ setRange('loopSizeSlider', v); } },
  { key:'loopPosition', type:'number', min:0, max:100, step:1, def:50, group:'Ribbon', unit:'%',
    desc:'Where the loop(s) sit along the ribbon: 0 = toward one end, 50 = centered, 100 = toward the other. Only used when shape is loops.',
    get:function(){ return state.loopPosition; }, set:function(v){ setRange('loopPositionSlider', v); } },
  { key:'stripes', type:'integer', min:1, max:3, step:1, def:1, group:'Ribbon',
    desc:'Number of lengthwise stripes. Only for the waves shape (locked to 1 for twist and loops).',
    get:function(){ return state.stripeCount; },
    set:function(v){ var b = document.querySelector('#stripeCountGroup .segment-btn[data-count="' + v + '"]'); if (b) b.click(); } },
  { key:'stripeGap', type:'number', min:0, max:100, step:1, def:0, group:'Ribbon', unit:'%',
    desc:'Space between stripes (only visible with 2 or 3 stripes).',
    get:function(){ return state.stripeGapPercent; }, set:function(v){ setRange('stripeGapSlider', v); } },
  { key:'ribbonColor', type:'color', def:ribbonHex('Violet'), group:'Color', palette:'ribbon',
    desc:'Ribbon color (stripe 1). Palette name or #RRGGBB.',
    get:function(){ return state.ribbonColor; }, set:function(v){ setColorState('ribbonColor', 'ribbonSwatches', v); } },
  { key:'stripe2Color', type:'color', def:ribbonHex('Indigo'), group:'Color', palette:'ribbon',
    desc:'Color of stripe 2 (used when stripes >= 2).',
    get:function(){ return state.stripe2Color; }, set:function(v){ setColorState('stripe2Color', 'stripe2Swatches', v); } },
  { key:'stripe3Color', type:'color', def:ribbonHex('Lilac'), group:'Color', palette:'ribbon',
    desc:'Color of stripe 3 (used when stripes = 3).',
    get:function(){ return state.stripe3Color; }, set:function(v){ setColorState('stripe3Color', 'stripe3Swatches', v); } },
  { key:'backdropColor', type:'color', def:BG_COLORS[4].hex, group:'Color', palette:'backdrop',
    desc:'Backdrop color. Only appears in exports that include the backdrop (videos always; PNG when includeBackground is true).',
    get:function(){ return state.bgColor; }, set:function(v){ setColorState('bgColor', 'bgSwatches', v); } },
  { key:'perspective', type:'number', min:0, max:100, step:1, def:67, group:'Camera', unit:'%',
    desc:'Perspective amount. 0 is isometric (flat, no foreshortening); 100 is strong perspective.',
    get:function(){ return Math.round(state.perspective / PERSPECTIVE_SCALE); }, set:function(v){ setRange('perspectiveSlider', v); } },
  { key:'thickness', type:'number', min:0, max:100, step:1, def:40, group:'Ribbon', unit:'%',
    desc:'Real ribbon thickness: a very thin slab with light-catching edges (flat color when shine is off). 0 is paper-thin. Ignored in flatten mode.',
    get:function(){ return state.thickness; }, set:function(v){ setRange('thicknessSlider', v); } },
  { key:'shine', type:'boolean', def:true, group:'Surface',
    desc:'Shaded, glossy surface. Off gives flat, unlit color (a flat/graphic ribbon, edge included). Alpha mask forces it off.',
    get:function(){ return state.shading; }, set:function(v){ setCheck('shadingToggle', v); } },
  { key:'glossiness', type:'number', min:0, max:100, step:1, def:65, group:'Surface', unit:'%',
    desc:'Satin (0) to glossy (100). Needs shine on.',
    get:function(){ return state.glossiness; }, set:function(v){ setRange('glossSlider', v); } },
  { key:'lightAngle', type:'number', min:0, max:359, step:1, def:40, group:'Light', unit:'deg',
    desc:'Direction the light comes from, around the ribbon.',
    get:function(){ return state.lightAzimuth; }, set:function(v){ setRange('lightAzSlider', v); } },
  { key:'lightHeight', type:'number', min:5, max:85, step:1, def:42, group:'Light', unit:'deg',
    desc:'How high the light sits. 5 is nearly sideways, 85 is overhead.',
    get:function(){ return state.lightElevation; }, set:function(v){ setRange('lightElSlider', v); } },
  { key:'animate', type:'boolean', def:false, group:'Motion',
    desc:'Live animation. Leave false for stills (they render the ribbon at the start of its loop). Video exports always animate regardless.',
    get:function(){ return state.animate; },
    set:function(v){ state.animate = !!v; if (!v) needsRebuild = true; updatePlayPauseUI(); } },
  { key:'speed', type:'number', min:0.3, max:2, step:0.05, def:1, group:'Motion',
    desc:'Animation speed multiplier. Also sets video length: loop duration = 8 / speed seconds.',
    get:function(){ return state.speed; }, set:function(v){ setRange('speedSlider', v); } },
  { key:'reverse', type:'boolean', def:false, group:'Motion',
    desc:'Run the animation backwards.',
    get:function(){ return state.direction === -1; }, set:function(v){ setCheck('directionToggle', v); } },
  { key:'easing', type:'enum', options:['linear','sine','cubic','quart'], def:'linear', group:'Motion',
    desc:'Animation curve.',
    get:function(){ return state.easing; },
    set:function(v){ var el = elById('easingSelect'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); } },
  { key:'ratio', type:'enum', options:['1:1','16:9','9:16'], def:'1:1', group:'Export',
    desc:'Export frame shape. Ignored in flatten mode (that follows the viewport shape).',
    get:function(){ return exportRatio; }, set:function(v){ setExportRatio(v); } },
  { key:'includeBackground', type:'boolean', def:false, group:'Export',
    desc:'PNG only: include the backdrop color. False gives a transparent PNG. Per-export: export() treats it as false unless you pass it.',
    get:function(){ return elById('includeBgToggle').checked; }, set:function(v){ setCheck('includeBgToggle', v); } },
  { key:'highRes', type:'boolean', def:false, group:'Export',
    desc:'Video only: larger size. Standard is 1080 on the short edge; high-res is 2048 on the long edge. Per-export: export() treats it as false unless you pass it.',
    get:function(){ return elById('highResToggle').checked; }, set:function(v){ setCheck('highResToggle', v); } },
  { key:'transparentWebm', type:'boolean', def:false, group:'Export',
    desc:'WebM only, Chromium browsers only: transparent background. Per-export: export() treats it as false unless you pass it.',
    get:function(){ return elById('transparentWebmToggle').checked; }, set:function(v){ setCheck('transparentWebmToggle', v); } }
];
// Framing of the background image/video (see setBackground()). They only
// matter once a background is loaded.
AGENT_SETTINGS.push(
  { key:'bgZoom', type:'number', min:100, max:400, step:1, def:100, group:'Background', unit:'%',
    desc:'Background image/video zoom. 100 fills the frame (overflow cropped); higher crops tighter. Needs a background loaded with setBackground().',
    get:function(){ return Math.round(bgMedia.zoom * 100); }, set:function(v){ if (bgMedia.el) setRange('bgZoomSlider', v); } },
  { key:'bgX', type:'number', min:0, max:100, step:1, def:50, group:'Background', unit:'%',
    desc:'Background left/right position when it overflows the frame: 0 = left edge, 50 = centered, 100 = right edge.',
    get:function(){ return Math.round(bgMedia.x * 100); }, set:function(v){ if (bgMedia.el) setRange('bgXSlider', v); } },
  { key:'bgY', type:'number', min:0, max:100, step:1, def:50, group:'Background', unit:'%',
    desc:'Background up/down position when it overflows the frame: 0 = top edge, 50 = centered, 100 = bottom edge.',
    get:function(){ return Math.round(bgMedia.y * 100); }, set:function(v){ if (bgMedia.el) setRange('bgYSlider', v); } },
  { key:'bgShade', type:'number', min:-100, max:100, step:1, def:0, group:'Background', unit:'%',
    desc:'Darken (negative) or lighten (positive) the background image/video to help the ribbon stand out. 0 = untouched.',
    get:function(){ return Math.round(bgMedia.shade * 100); }, set:function(v){ if (bgMedia.el) setRange('bgShadeSlider', v); } },
  { key:'bgStart', type:'number', min:0, max:3600, step:0.1, def:0, group:'Background', unit:'s',
    desc:'Background VIDEO only: the time in the clip where playback starts (and where stills are taken from).',
    get:function(){ return Math.round(bgMedia.start * 10) / 10; },
    set:function(v){ if (bgMedia.el && bgMedia.kind === 'video') setRange('bgStartSlider', Math.min(v, Math.max(0, bgMedia.duration - 0.1))); } }
);
var AGENT_SETTING_BY_KEY = {};
AGENT_SETTINGS.forEach(function(d){ AGENT_SETTING_BY_KEY[d.key] = d; });
// 'shape' goes first so that its locks (stripes, flatten) are in the right state before those are applied.
var AGENT_APPLY_FIRST = ['shape', 'flatten', 'alphaMask'];

function paletteFor(name){
  return name === 'backdrop' ? [BG_COLORS] : [RIBBON_COLORS, RIBBON_COLORS_SECONDARY];
}
function coerceSetting(def, raw, warnings){
  var v = raw;
  if (def.type === 'boolean'){
    if (v === true || v === 1 || v === 'true' || v === '1') return true;
    if (v === false || v === 0 || v === 'false' || v === '0') return false;
    warnings.push(def.key + ': expected true or false, got ' + JSON.stringify(raw)); return undefined;
  }
  if (def.type === 'number' || def.type === 'integer'){
    if (typeof v === 'string' && v.trim() !== '') v = Number(v);
    if (typeof v !== 'number' || !isFinite(v)){ warnings.push(def.key + ': expected a number, got ' + JSON.stringify(raw)); return undefined; }
    if (def.type === 'integer') v = Math.round(v);
    var c = Math.min(def.max, Math.max(def.min, v));
    if (c !== v) warnings.push(def.key + ': ' + v + ' is outside ' + def.min + '–' + def.max + ', clamped to ' + c);
    return c;
  }
  if (def.type === 'enum'){
    if (def.options.indexOf(v) < 0){ warnings.push(def.key + ': must be one of ' + def.options.join(', ') + '; got ' + JSON.stringify(raw)); return undefined; }
    return v;
  }
  if (def.type === 'color'){
    var hex = resolveColor(v, paletteFor(def.palette));
    if (!hex){ warnings.push(def.key + ': not a #RRGGBB color or palette name: ' + JSON.stringify(raw)); return undefined; }
    return hex;
  }
  return undefined;
}

function currentView(){
  var yaw = camState.theta / RADS;
  yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
  return {
    yaw: Math.round(yaw * 100) / 100,
    pitch: Math.round(camState.phi / RADS * 100) / 100,
    zoom: Math.round(radiusToZoomPercent(camState.radius) * 100) / 100,
    target: { x: +camState.target.x.toFixed(4), y: +camState.target.y.toFixed(4), z: +camState.target.z.toFixed(4) }
  };
}
function num(v){ return typeof v === 'number' && isFinite(v); }
// Moves the camera instantly (no easing animation), so a render right
// afterwards sees the new view.
function applyView(v, warnings){
  if (!v || typeof v !== 'object'){ warnings.push('view: expected an object'); return; }
  isResetting = false; velTheta = 0; velPhi = 0;
  if (v.preset === 'default'){
    camState.theta = DEFAULT_THETA; camState.phi = DEFAULT_PHI; camState.radius = DEFAULT_RADIUS;
    camState.target.set(0, 0, 0);
  } else if (v.preset === 'top'){
    camState.theta = TOP_VIEW_THETA; camState.phi = 0;
  } else if (v.preset !== undefined){
    warnings.push('view.preset: must be "default" or "top"');
  }
  if (v.yaw !== undefined){ if (num(v.yaw)) camState.theta = v.yaw * RADS; else warnings.push('view.yaw: expected degrees'); }
  if (v.pitch !== undefined){
    if (num(v.pitch)){
      var p = Math.min(180, Math.max(0, v.pitch));
      if (p !== v.pitch) warnings.push('view.pitch: clamped to ' + p + ' (range 0–180)');
      camState.phi = p * RADS;
    } else warnings.push('view.pitch: expected degrees');
  }
  if (v.zoom !== undefined){
    if (num(v.zoom)){
      var z = Math.min(100, Math.max(0, v.zoom));
      if (z !== v.zoom) warnings.push('view.zoom: clamped to ' + z + ' (range 0–100)');
      camState.radius = zoomPercentToRadius(z);
    } else warnings.push('view.zoom: expected 0–100');
  }
  if (v.target !== undefined){
    var t = v.target || {};
    camState.target.set(num(t.x) ? t.x : camState.target.x, num(t.y) ? t.y : camState.target.y, num(t.z) ? t.z : camState.target.z);
  }
  if (v.panBy !== undefined){
    // Same units and direction as the on-screen pan buttons: 30 = one press.
    updateCameraPosition();
    var pb = v.panBy || {};
    var dx = num(pb.x) ? pb.x : 0, dy = num(pb.y) ? pb.y : 0;
    var speed = camState.radius * 0.0016;
    var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
    camState.target.addScaledVector(right, -dx * speed).addScaledVector(up, dy * speed);
  }
}

// Makes sure geometry and camera are current before anything is rendered
// from outside the normal frame loop.
function settle(){
  if (!state.animate && needsRebuild){ rebuildRibbon(0); needsRebuild = false; }
  if (!state.flatten) updateCameraPosition();
}

function agentGet(){
  var out = {};
  AGENT_SETTINGS.forEach(function(d){ out[d.key] = d.get(); });
  return { settings: out, view: currentView(), background: agentBackgroundInfo() };
}
function agentBackgroundInfo(){
  if (!bgMedia.el) return { loaded: false };
  return { loaded: true, kind: bgMedia.kind, name: bgMedia.name, width: bgMedia.w, height: bgMedia.h,
           durationSec: bgMedia.kind === 'video' ? Math.round(bgMedia.duration * 100) / 100 : undefined,
           visible: bgMediaActive() };
}

// Loads an image or video behind the ribbon. src is an http(s) URL whose
// server allows CORS, or a data: / blob: URL. Resolves (never throws) with
// { ok, background, warnings } or { ok:false, error, hint }.
function agentSetBackground(o){
  o = o || {};
  if (isRecording || isCapturingSequence) return Promise.resolve({ ok: false, error: 'An export is in progress.' });
  if (!o.src || typeof o.src !== 'string') return Promise.resolve({ ok: false, error: 'Pass { src: "<URL or data: URL>" } (optional: kind "image"|"video", name, zoom, x, y, start).' });
  return loadBgMedia(o.src, { kind: o.kind, name: o.name }).then(function(){
    var framing = {};
    if (o.zoom !== undefined) framing.bgZoom = o.zoom;
    if (o.x !== undefined) framing.bgX = o.x;
    if (o.y !== undefined) framing.bgY = o.y;
    if (o.start !== undefined) framing.bgStart = o.start;
    if (o.shade !== undefined) framing.bgShade = o.shade;
    var r = agentSet(framing);
    return bgSettled().then(function(){
      scheduleAgentView();
      return { ok: true, background: agentBackgroundInfo(), warnings: r.warnings };
    });
  }, function(err){
    return { ok: false, error: err.message, hint: 'http(s) sources must send CORS headers (Access-Control-Allow-Origin). A data: URL always works.' };
  });
}
function agentClearBackground(){
  clearBgMedia();
  scheduleAgentView();
  return { ok: true, background: agentBackgroundInfo() };
}

function agentSet(input){
  var warnings = [], applied = [];
  input = input || {};
  var fmtBefore = elById('exportFormat').value;
  var keys = Object.keys(input).filter(function(k){ return k !== 'view'; });
  keys.sort(function(a, b){
    var ia = AGENT_APPLY_FIRST.indexOf(a), ib = AGENT_APPLY_FIRST.indexOf(b);
    if (ia < 0) ia = 99; if (ib < 0) ib = 99;
    return ia - ib;
  });
  keys.forEach(function(k){
    var def = AGENT_SETTING_BY_KEY[k];
    if (!def){ warnings.push('Unknown setting "' + k + '" (ignored). See RibbonStudio.schema().'); return; }
    var v = coerceSetting(def, input[k], warnings);
    if (v === undefined) return;
    def.set(v);
    applied.push(k);
  });
  if (state.alphaMask && applied.indexOf('alphaMask') >= 0 && fmtBefore !== 'mp4') warnings.push('alphaMask: the export format was switched to MP4 (alpha mask is MP4-only).');
  if (input.view !== undefined) applyView(input.view, warnings);
  applied.forEach(function(k){
    if (k.indexOf('bg') !== 0) return;
    if (!bgMedia.el) warnings.push(k + ': no background is loaded (ignored). Call setBackground({ src }) first.');
    else if (k === 'bgStart' && bgMedia.kind !== 'video') warnings.push('bgStart: only applies to a video background (ignored).');
  });
  if (bgMedia.el && (state.flatten || state.alphaMask) && applied.some(function(k){ return k.indexOf('bg') === 0; })){
    warnings.push('The background is not shown while ' + (state.flatten ? 'flatten' : 'alphaMask') + ' is on.');
  }
  settle();
  scheduleAgentView();
  var snap = agentGet();
  if (state.flatten){
    var ignored = ['width', 'perspective', 'ratio'].filter(function(k){ return input[k] !== undefined; });
    if (ignored.length || input.view !== undefined) warnings.push('Flatten mode is on: ' + ignored.concat(input.view !== undefined ? ['view'] : []).join(', ') + ' have no effect until it is turned off.');
  }
  return { ok: true, applied: applied, warnings: warnings, state: snap };
}

function agentReset(opts){
  var o = {};
  clearBgMedia();
  AGENT_SETTINGS.forEach(function(d){ if (d.def !== null && d.group !== 'Background') o[d.key] = d.def; });
  bgMedia.shade = 0;
  if (opts && opts.seed !== undefined) o.seed = opts.seed;
  o.view = { preset: 'default' };
  return agentSet(o);
}

function agentSchema(){
  return {
    version: APP_INFO.version,
    settings: AGENT_SETTINGS.map(function(d){
      var o = { key: d.key, type: d.type, group: d.group, default: d.def, description: d.desc };
      if (d.min !== undefined){ o.min = d.min; o.max = d.max; }
      if (d.step !== undefined) o.step = d.step;
      if (d.unit) o.unit = d.unit;
      if (d.options) o.options = d.options;
      if (d.type === 'color') o.palette = d.palette;
      return o;
    }),
    view: {
      description: 'Camera. All fields optional; pass as set({view:{...}}) or setView({...}). Applied instantly.',
      fields: {
        yaw: 'Degrees around the ribbon. Default 45.',
        pitch: 'Degrees from straight overhead (0) toward the horizon (90). Default about 65.9.',
        zoom: '0 (far) to 100 (close). Default about 11.',
        target: '{x,y,z} world point the camera looks at. Default {0,0,0}.',
        panBy: '{x,y} screen-pixel pan relative to now; 30 = one press of a pan button.',
        preset: '"default" (the opening view) or "top" (straight overhead, ribbon upright). Applied before the other fields.'
      },
      default: AGENT_DEFAULTS_VIEW
    },
    palettes: {
      ribbon: RIBBON_COLORS.map(function(c){ return { name: c.name, hex: c.hex }; }),
      ribbonSecondary: RIBBON_COLORS_SECONDARY.map(function(c){ return { name: c.name, hex: c.hex }; }),
      backdrop: BG_COLORS.map(function(c){ return { name: c.name, hex: c.hex }; })
    },
    background: {
      description: 'Optional image or video that fills the export frame behind the ribbon. It replaces the backdrop color in PNG (with includeBackground), MP4 and opaque WebM exports; transparent exports, PNG sequences, flatten mode and alphaMask ignore it. Load with setBackground({src}); frame it with bgZoom/bgX/bgY (and bgStart for video). reset() removes it.',
      setBackground: '{ src: http(s) URL with CORS, or a data: URL; kind?: "image"|"video"; name?; zoom?; x?; y?; start?; shade? } -> Promise<{ok, background, warnings}>',
      clearBackground: '() -> { ok }',
      notes: 'Video backgrounds are muted, play from bgStart while a video records, and repeat if shorter than the 8/speed s loop (a cut shows). Not part of shareURL().'
    },
    exportFormats: {
      png: 'Still image, 2048 on the long edge. Transparent unless includeBackground.',
      mp4: 'Looping video (real time; takes one loop duration). Chrome/Edge only. Includes the background image/video if one is loaded. alphaMask is MP4-only.',
      webm: 'Looping video. Transparent with transparentWebm in Chromium.',
      svg: 'Vector snapshot of the current angle (rarely needed).',
      pngseq: 'Zip of transparent PNG frames.'
    },
    figmaNotes: 'Figma upload_assets accepts PNG, JPG, GIF, WebP and SVG up to 10 MB. It does not accept MP4/WebM/zip.'
  };
}

function agentCapabilities(){
  return {
    version: APP_INFO.version, build: APP_INFO.build, agentMode: agentMode,
    ready: appReady, startupFailed: startupErrorShown,
    backgroundMedia: true,
    formats: { png: true, svg: true, mp4: mp4Supported, webm: webmSupported, transparentWebm: !!(webmSupported && isChromium), pngseq: jsZipReady },
    framing: { virtualViewport: agentMode ? { w: AGENT_VIEW_W, h: AGENT_VIEW_H } : null, windowSize: { w: window.innerWidth, h: window.innerHeight } },
    tabVisible: document.visibilityState === 'visible'
  };
}

function whenReady(timeoutMs){
  return new Promise(function(resolve){
    var t0 = Date.now();
    (function poll(){
      if (startupErrorShown) return resolve({ ok: false, error: 'The studio failed to start (see the on-screen message).' });
      if (appReady) return bgSettled().then(function(){ resolve({ ok: true }); });
      if (Date.now() - t0 > (timeoutMs || 15000)) return resolve({ ok: false, error: 'Timed out waiting for the first frame. The tab must be visible and WebGL must be available.' });
      setTimeout(poll, 100);
    })();
  });
}

// Renders the exact framed composition an export would produce, small
// enough to look at. Same code path as the real export, just fewer pixels.
function agentPreview(o){
  o = o || {};
  if (isRecording || isCapturingSequence) return { ok: false, error: 'An export is in progress.' };
  settle();
  var edge = Math.min(1600, Math.max(64, Math.round(o.maxEdge || 640)));
  var transparent = !!o.transparent;
  var res = state.flatten ? renderFlattenFrame(edge, transparent) : renderCroppedFrame(transparent, edge);
  var useJpeg = !transparent && o.format !== 'png';
  var dataURL = res.canvas.toDataURL(useJpeg ? 'image/jpeg' : 'image/png', 0.85);
  var w = res.canvas.width, h = res.canvas.height;
  res.restore();
  return { ok: true, dataURL: dataURL, width: w, height: h, mime: useJpeg ? 'image/jpeg' : 'image/png', approxBytes: Math.round(dataURL.length * 0.75) };
}

// In agent mode the live canvas is hidden and replaced by the framed
// preview, so a screenshot of the page shows exactly what an export would
// contain (the live view otherwise follows the real window shape).
function ensureAgentView(){
  var el = elById('agentView');
  if (!el){
    el = document.createElement('div');
    el.id = 'agentView';
    el.innerHTML = '<img alt="Framed preview of the current export">';
    document.body.appendChild(el);
  }
  return el;
}
function refreshAgentView(){
  if (!agentMode || startupErrorShown || isRecording || isCapturingSequence) return;
  document.body.classList.toggle('agent-live', !!state.animate);
  if (state.animate) return;
  try {
    var p = agentPreview({ maxEdge: 1200 });
    if (p.ok) ensureAgentView().querySelector('img').src = p.dataURL;
  } catch (e){ /* the preview is a convenience; never let it break a call */ }
}
function scheduleAgentView(){
  if (!agentMode) return;
  clearTimeout(agentViewTimer);
  agentViewTimer = setTimeout(refreshAgentView, 120);
}

var EXPORT_ONLY_KEYS = { format: 1, filename: 1, uploadUrl: 1, download: 1 };
function outputDims(format){
  var isVideo = (format === 'mp4' || format === 'webm');
  if (state.flatten) return computeFlattenExportDims(isVideo ? getVideoSize() : FLATTEN_LONG_EDGE);
  return isVideo ? getVideoDims() : exportDimsLong(2048);
}
var MIME_BY_FORMAT = { png: 'image/png', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', pngseq: 'application/zip' };

function agentExport(opts){
  return new Promise(function(resolve, reject){
    opts = opts || {};
    if (isRecording || isCapturingSequence || exportStarting) return reject(new Error('Another export is still running.'));
    var format = opts.format || 'png';
    if (!MIME_BY_FORMAT[format]) return reject(new Error('Unknown format "' + format + '". Use png, mp4, webm, svg or pngseq.'));
    if (format === 'mp4' && !mp4Supported) return reject(new Error('MP4 recording is not supported in this browser. Use Chrome or Edge, or export webm.'));
    if (format === 'webm' && !webmSupported) return reject(new Error('WebM recording is not supported in this browser.'));
    if (format === 'pngseq' && (!jsZipReady || state.flatten)) return reject(new Error('PNG sequence is unavailable (zip library not loaded, or flatten mode is on).'));
    if (format !== 'png' && format !== 'svg' && document.visibilityState !== 'visible') return reject(new Error('Video and sequence exports need the tab to be visible (browsers pause animation in background tabs).'));

    // highRes / includeBackground / transparentWebm belong to a single
    // export: leaving one out means "off" for this call, so an earlier
    // export can't silently change what a later one produces.
    // includeBackground defaults to ON when a background image/video is
    // loaded (a PNG would otherwise ignore it); pass false to override.
    var setInput = { highRes: false, includeBackground: bgMediaActive(), transparentWebm: false, alphaMask: false };
    Object.keys(opts).forEach(function(k){ if (!EXPORT_ONLY_KEYS[k]) setInput[k] = opts[k]; });
    if ((setInput.alphaMask === true || setInput.alphaMask === 'true') && format !== 'mp4') return reject(new Error('alphaMask only applies to MP4 exports. Use format "mp4", or leave alphaMask out.'));
    // The format goes first: leaving MP4 switches alpha mask off, and the
    // settings below may need the format already in place.
    var sel = elById('exportFormat');
    sel.value = format;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    var setResult = agentSet(setInput);
    var btn = elById('exportBtn');
    if (btn.disabled) return reject(new Error('The export button is disabled right now.'));

    var loopSec = LOOP_DURATION / (state.speed * SPEED_SCALE);
    var isVideo = (format === 'mp4' || format === 'webm');
    var limitMs = (format === 'png' || format === 'svg') ? 20000 : (loopSec * (format === 'pngseq' ? 8 : 1) + 60) * 1000;
    var dims = outputDims(format);
    var timer = setTimeout(function(){
      if (exportCapture === capture){ exportCapture = null; reject(new Error('Export timed out after ' + Math.round(limitMs / 1000) + ' s.')); }
    }, limitMs);

    function capture(err, blob, name){
      clearTimeout(timer);
      if (err) return reject(err);
      var finalName = opts.filename ? String(opts.filename) : name;
      lastExport = { blob: blob, name: finalName };
      var meta = {
        ok: true, format: format, filename: finalName, mime: blob.type || MIME_BY_FORMAT[format], bytes: blob.size,
        width: dims.w, height: dims.h, seed: currentSeed, flatten: state.flatten,
        durationSec: isVideo ? Math.round(loopSec * 100) / 100 : undefined,
        warnings: setResult.warnings, state: agentGet()
      };
      if (opts.download) downloadBlob(blob, finalName);
      scheduleAgentView();
      if (opts.uploadUrl){
        agentUpload(opts.uploadUrl).then(function(u){ meta.upload = u; resolve(meta); });
      } else resolve(meta);
    }
    exportCapture = capture;
    try { btn.click(); }
    catch (err){ clearTimeout(timer); exportCapture = null; reject(err); }
  });
}

// POSTs the most recent export's raw bytes to a URL — the shape Figma's
// upload_assets expects (single-use URL, raw bytes, matching Content-Type).
// A browser enforces CORS on this; if the receiving server doesn't allow
// it the call fails here and the result says so, so the caller can fall
// back to download() or readExport().
function agentUpload(url, o){
  o = o || {};
  if (!lastExport) return Promise.resolve({ ok: false, error: 'Nothing to upload yet — run export() first.' });
  var blob = lastExport.blob;
  if (/^video\/|zip$/.test(blob.type)) return Promise.resolve({ ok: false, error: 'Figma upload_assets does not accept ' + blob.type + '. Use download() and place the file manually.' });
  if (blob.size > 10 * 1024 * 1024) return Promise.resolve({ ok: false, error: 'File is ' + (blob.size / 1048576).toFixed(1) + ' MB; Figma allows 10 MB. Try a smaller ratio or fewer details.' });
  return fetch(url, { method: 'POST', headers: { 'Content-Type': o.contentType || blob.type || 'application/octet-stream' }, body: blob })
    .then(function(r){
      return r.text().then(function(t){ return { ok: r.ok, status: r.status, response: t.slice(0, 500) }; });
    })
    .catch(function(e){
      return { ok: false, error: String(e && e.message || e), hint: 'Usually a CORS or network block on the receiving server. The export is still held: try download(), or readExport() to move the bytes another way.' };
    });
}

function agentReadExport(o){
  o = o || {};
  if (!lastExport) return Promise.resolve({ ok: false, error: 'Nothing exported yet.' });
  var total = lastExport.blob.size;
  var offset = Math.max(0, Math.floor(o.offset || 0));
  var length = Math.min(total - offset, Math.max(1, Math.floor(o.length || 150000)));
  return new Promise(function(resolve){
    var fr = new FileReader();
    fr.onload = function(){
      var s = String(fr.result);
      resolve({ ok: true, base64: s.slice(s.indexOf(',') + 1), offset: offset, length: length, total: total, done: offset + length >= total, mime: lastExport.blob.type, filename: lastExport.name });
    };
    fr.onerror = function(){ resolve({ ok: false, error: 'Could not read the export.' }); };
    fr.readAsDataURL(lastExport.blob.slice(offset, offset + length));
  });
}

function agentShareURL(){
  var u = buildShareURL();
  if (agentMode && !/[?&#]agent=/.test(u)) u += '&agent=1';
  return u;
}

function setAgentMode(on){
  agentMode = !!on;
  document.body.classList.toggle('agent-mode', agentMode);
  if (agentMode) scheduleAgentView();
  return { ok: true, agentMode: agentMode, virtualViewport: agentMode ? { w: AGENT_VIEW_W, h: AGENT_VIEW_H } : null };
}

var HELP_TEXT = [
  'PerfectGift Ribbon Studio — agent interface (window.RibbonStudio)',
  'whenReady() -> Promise  wait for the first frame before anything else',
  'schema()                every setting with range/default/options, palettes, view fields',
  'get() / set({...})      read / change settings (set returns applied, warnings, state)',
  'setView({yaw,pitch,zoom,target,panBy,preset})  camera, applied instantly',
  'reset({seed?})          back to defaults (also removes any background)',
  'setBackground({src, kind?, zoom?, x?, y?, start?, shade?}) -> Promise   image/video behind the ribbon (URL with CORS, or data: URL)',
  'clearBackground()       remove the background',
  'preview({maxEdge,format,transparent}) -> {dataURL,...}  small look at the exact framed result',
  'export({format, ...settings, uploadUrl?, download?, filename?}) -> Promise<{filename,bytes,width,height,...}>',
  'upload(url) / download() / readExport({offset,length})  hand off the last export',
  'shareURL()              link that reopens this exact look',
  'capabilities()          what this browser can export',
  'setAgentMode(true|false)  hide controls + fix framing (also: open with ?agent=1)'
].join('\n');

window.RibbonStudio = {
  version: APP_INFO.version,
  whenReady: whenReady,
  schema: agentSchema,
  get: agentGet,
  set: agentSet,
  setView: function(v){ return agentSet({ view: v }); },
  setBackground: agentSetBackground,
  clearBackground: agentClearBackground,
  reset: agentReset,
  preview: agentPreview,
  export: agentExport,
  upload: agentUpload,
  download: function(){
    if (!lastExport) return { ok: false, error: 'Nothing exported yet.' };
    downloadBlob(lastExport.blob, lastExport.name);
    return { ok: true, filename: lastExport.name };
  },
  readExport: agentReadExport,
  shareURL: agentShareURL,
  capabilities: agentCapabilities,
  setAgentMode: setAgentMode,
  help: function(){ return HELP_TEXT; }
};

// ---- Startup failure handling ----
// If anything throws while the app is starting (or during its first frame),
// the page would otherwise be left half-built — static HTML, no listeners,
// nothing visible — with no explanation. Show what happened instead.
var appReady = false, framesRun = 0, startupErrorShown = false;
function webglDiagnostics(){
  var lines = [];
  try {
    var gl2 = document.createElement('canvas').getContext('webgl2');
    var gl1 = document.createElement('canvas').getContext('webgl');
    lines.push('WebGL2: ' + (gl2 ? 'yes' : 'no') + ' \u00b7 WebGL1: ' + (gl1 ? 'yes' : 'no'));
    var gl = gl2 || gl1;
    if (gl){
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) lines.push('GPU: ' + gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    }
  } catch (e){ lines.push('WebGL probe failed: ' + e.message); }
  return lines;
}
function showStartupError(err){
  if (startupErrorShown) return;
  startupErrorShown = true;
  var msg = (err && err.message) ? err.message : String(err);
  var noGL = /creating WebGL context/i.test(msg);
  document.getElementById('fatalTitle').textContent = noGL ? 'Graphics aren\u2019t available' : 'The studio couldn\u2019t start';
  document.getElementById('fatalBody').textContent = noGL
    ? 'The 3D view needs WebGL, and this browser didn\u2019t provide it. In Chrome, make sure \u201cUse graphics acceleration when available\u201d is on (Settings \u2192 System), relaunch Chrome, and reload this page. chrome://gpu shows the current WebGL status.'
    : 'Something went wrong while starting up. Reloading may fix it \u2014 if it doesn\u2019t, send the details below along with what you were doing.';
  var d = document.getElementById('fatalDetail');
  d.textContent = [msg, APP_INFO.name + ' ' + appVersionLine()].concat(webglDiagnostics(), [navigator.userAgent]).join('\n');
  d.style.display = 'block';
  document.getElementById('fatalError').style.display = 'flex';
}
// Only real exceptions (e.error is set) count, and only until the first
// frame has rendered — benign browser notices and later non-fatal errors
// shouldn't take over the screen.
window.addEventListener('error', function(e){
  if (!appReady && e.error) showStartupError(e.error);
});

window.addEventListener('load', function(){
  console.info(APP_INFO.name + ' ' + appVersionLine());
  if (typeof THREE === 'undefined'){
    document.getElementById('fatalError').style.display = 'flex';
    return;
  }
  try { init(); }
  catch (err){ console.error(err); showStartupError(err); }
});
