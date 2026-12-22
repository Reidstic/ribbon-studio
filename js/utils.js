// ============================================================
// Utilities
// ============================================================
function clamp(v, min, max){ return Math.max(min, Math.min(max, v)); }
function lerp(a, b, t){ return a + (b - a) * t; }
function easeOutCubic(t){ return 1 - Math.pow(1 - t, 3); }

function mulberry32(seed){
  return function(){
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function widthFromPercent(p){ return lerp(WIDTH_MIN, WIDTH_MAX, p / 100); }

function downloadURL(href, filename){
  var a = document.createElement('a');
  a.href = href; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
}
function downloadBlob(blob, filename){
  var url = URL.createObjectURL(blob);
  downloadURL(url, filename);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
}

// Every export hands its finished file to deliverBlob/deliverURL. Normally
// that's an ordinary browser download; while window.RibbonStudio.export()
// is waiting on a result, exportCapture is set and the file goes to it
// instead (and no download happens).
var exportCapture = null;
function dataURLToBlob(u){
  var parts = u.split(','), mime = /data:([^;,]+)/.exec(parts[0])[1];
  var bin = atob(parts[1]), n = bin.length, arr = new Uint8Array(n);
  for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
function deliverBlob(blob, name){
  if (exportCapture){ var cb = exportCapture; exportCapture = null; cb(null, blob, name); }
  else downloadBlob(blob, name);
}
function deliverURL(url, name){
  if (exportCapture) deliverBlob(dataURLToBlob(url), name);
  else downloadURL(url, name);
}
function exportFailed(msg){
  if (exportCapture){ var cb = exportCapture; exportCapture = null; cb(new Error(msg)); }
}

var toastEl = document.getElementById('toast');
var toastTimer = null;
function showToast(msg, duration){
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toastEl.classList.remove('show'); }, duration || 2800);
}

function showExportOverlay(text){
  document.getElementById('exportOverlayText').textContent = text;
  document.getElementById('exportOverlay').classList.add('show');
}
function updateExportOverlayText(text){
  document.getElementById('exportOverlayText').textContent = text;
}
function hideExportOverlay(){
  document.getElementById('exportOverlay').classList.remove('show');
}


function generateWaveParams(seed){
  var rng = mulberry32(seed);
  var count = 6;
  var waves = [];
  for (var i = 0; i < count; i++){
    waves.push({
      freq: 0.6 + rng() * 2.2,
      phase: rng() * Math.PI * 2,
      ampBase: (0.35 + rng() * 0.95) * (LENGTH * 0.05),
      // integer cycles per loop guarantees the animation returns to its exact
      // starting phase at the loop boundary, so it repeats with no visible jump
      speed: Math.floor(1 + rng() * 3)
    });
  }
  return waves;
}
