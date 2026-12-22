// ============================================================
// Background image / video
// ============================================================
// An optional picture or clip that fills the export frame behind the
// ribbon. It is a *replacement for the backdrop color* wherever the
// backdrop would show: the live view, PNG (with backdrop), copy, MP4 and
// opaque WebM. Transparent exports (PNG without backdrop, transparent
// WebM, PNG sequence) ignore it, and so do Flatten mode and Alpha mask.
// Framing is "cover" (fills the frame, overflow cropped) plus a zoom and a
// position, stored as fractions so they carry across 1:1, 16:9 and 9:16.
// The media is never part of a share link.
var bgMedia = {
  el: null, kind: null, name: '', url: '', ownsUrl: false,
  w: 0, h: 0, duration: 0,
  zoom: 1, x: 0.5, y: 0.5, start: 0, shade: 0,   // shade: -1 (darkest) .. +1 (lightest)
  item: null,
  adjust: false, dirty: true
};
// Every media file that has been loaded stays alive while the undo history
// can still point at it (see pruneBgItems), so undoing a removal brings it back.
var bgItems = [], bgItemSeq = 0;
var bgAutoBackdrop = false, bgAutoToggling = false;
var bgCanvasEl = null;
var BG_ZOOM_MAX = 4;

function bgMediaActive(){ return !!bgMedia.el && !state.flatten && !state.alphaMask; }
// What scene.background should be: nothing when the media sits behind the
// ribbon (the WebGL canvas is then transparent), otherwise the backdrop.
function sceneBackground(){ return bgMediaActive() ? null : new THREE.Color(effectiveBgColor()); }

function drawBgMedia(ctx, x, y, w, h){
  var el = bgMedia.el;
  if (!el || !bgMedia.w || !bgMedia.h) return false;
  if (bgMedia.kind === 'video' && el.readyState < 2) return false;
  var scale = Math.max(w / bgMedia.w, h / bgMedia.h) * bgMedia.zoom;
  var dw = bgMedia.w * scale, dh = bgMedia.h * scale;
  var ox = x - (dw - w) * bgMedia.x, oy = y - (dh - h) * bgMedia.y;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.drawImage(el, ox, oy, dw, dh);
  if (bgMedia.shade){
    ctx.globalAlpha = Math.abs(bgMedia.shade);
    ctx.fillStyle = bgMedia.shade < 0 ? '#000000' : '#FFFFFF';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  return true;
}

// Backdrop color first, then the media: if a video frame isn't ready yet
// the result is the backdrop, never a transparent hole.
function paintBackdropAndMedia(ctx, w, h){
  ctx.fillStyle = effectiveBgColor();
  ctx.fillRect(0, 0, w, h);
  drawBgMedia(ctx, 0, 0, w, h);
}

function layoutBgCanvas(){
  if (!bgCanvasEl) bgCanvasEl = document.getElementById('bgCanvas');
  if (!bgCanvasEl) return;
  var g = computeGuideRect();
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  bgCanvasEl.style.left = g.left + 'px';
  bgCanvasEl.style.top = g.top + 'px';
  bgCanvasEl.style.width = g.w + 'px';
  bgCanvasEl.style.height = g.h + 'px';
  bgCanvasEl.width = Math.max(1, Math.round(g.w * dpr));
  bgCanvasEl.height = Math.max(1, Math.round(g.h * dpr));
  bgMedia.dirty = true;
}

// Called every live frame. Repaints only when something changed, or while
// a video is playing.
function updateBgLive(){
  if (!bgCanvasEl) bgCanvasEl = document.getElementById('bgCanvas');
  var el = bgMedia.el;
  if (!el || !bgMediaActive()) return;
  syncBgVideo();
  var playing = bgMedia.kind === 'video' && !el.paused;
  if (!bgMedia.dirty && !playing) return;
  bgMedia.dirty = false;
  paintBackdropAndMedia(bgCanvasEl.getContext('2d'), bgCanvasEl.width, bgCanvasEl.height);
}

// Video policy for the live view: paused on the chosen start frame while the
// ribbon is still, playing while it animates. That keeps every still
// (PNG, copy, preview) identical to what is on screen.
function syncBgVideo(){
  var el = bgMedia.el;
  if (!el || bgMedia.kind !== 'video') return;
  if (!bgMediaActive()){ if (!el.paused) el.pause(); return; }
  if (state.animate){
    if (el.paused){ var pr = el.play(); if (pr && pr.catch) pr.catch(function(){}); }
  } else if (!el.paused){
    el.pause();
    el.currentTime = bgMedia.start;
  }
}

// Resolves once a pending seek has landed, so a still or a recording
// doesn't grab a stale frame.
function bgSettled(){
  var el = bgMedia.el;
  if (!el || bgMedia.kind !== 'video' || !el.seeking) return Promise.resolve();
  return new Promise(function(resolve){
    var done = false;
    function fin(){ if (done) return; done = true; el.removeEventListener('seeked', fin); resolve(); }
    el.addEventListener('seeked', fin);
    setTimeout(fin, 2000);
  });
}

// Before a recording: park the clip on its start frame, paused.
function prepareBgForRecording(){
  var el = bgMedia.el;
  if (!el || bgMedia.kind !== 'video' || !bgMediaActive()) return Promise.resolve();
  if (!el.paused) el.pause();
  if (Math.abs(el.currentTime - bgMedia.start) > 0.02) el.currentTime = bgMedia.start;
  return bgSettled();
}

function bgKindOf(src, hint, mime){
  if (hint === 'image' || hint === 'video') return hint;
  if (mime) return /^video\//i.test(mime) ? 'video' : 'image';
  var m = /^data:([^;,]+)/i.exec(src);
  if (m) return /^video\//i.test(m[1]) ? 'video' : 'image';
  return /\.(mp4|m4v|mov|webm|ogv)(\?|#|$)/i.test(src) ? 'video' : 'image';
}

// Loads a picture or clip and makes it the background. Rejects with an
// Error whose message is fit to show. http(s) sources must allow CORS,
// otherwise the canvas would be tainted and every export would fail.
function loadBgMedia(src, o){
  o = o || {};
  return new Promise(function(resolve, reject){
    var kind = bgKindOf(src, o.kind, o.mime);
    var local = /^(data|blob):/i.test(src);
    var el, settled = false;
    function fail(msg){
      if (settled) return; settled = true;
      if (o.ownsUrl) { try { URL.revokeObjectURL(src); } catch (e) {} }
      reject(new Error(msg));
    }
    function adopt(w, h, dur){
      if (settled) return;
      if (!w || !h) return fail('That file has no readable picture.');
      // A cross-origin source without CORS would silently poison the canvas.
      try {
        var probe = document.createElement('canvas'); probe.width = probe.height = 2;
        var pc = probe.getContext('2d'); pc.drawImage(el, 0, 0, 2, 2); pc.getImageData(0, 0, 1, 1);
      } catch (e){
        return fail('That source can’t be used because its server doesn’t allow cross-origin access (CORS). Use a file from your computer or a data: URL.');
      }
      settled = true;
      var item = {
        id: ++bgItemSeq, el: el, kind: kind, url: src, ownsUrl: !!o.ownsUrl,
        name: o.name || (local ? (kind === 'video' ? 'Video' : 'Image') : String(src).split('?')[0].split('/').pop() || 'Media'),
        w: w, h: h, duration: dur || 0
      };
      bgItems.push(item);
      if (kind === 'video'){
        el.addEventListener('seeked', function(){ if (bgMedia.el === el) bgMedia.dirty = true; });
        el.addEventListener('ended', function(){
          if (bgMedia.el !== el) return;
          el.currentTime = bgMedia.start;
          if (state.animate || isRecording){ var pr = el.play(); if (pr && pr.catch) pr.catch(function(){}); }
        });
      }
      var first = !bgMedia.el;
      bgMedia.zoom = 1; bgMedia.x = 0.5; bgMedia.y = 0.5; bgMedia.start = 0; bgMedia.shade = 0;
      activateBgItem(item);
      // A background only shows in a PNG when the backdrop is included, so
      // turn that on for the first one (and remember we did, so Remove can undo it).
      var bt = document.getElementById('includeBgToggle');
      if (first && bt && !bt.checked){
        bgAutoBackdrop = true; bgAutoToggling = true;
        bt.checked = true; bt.dispatchEvent(new Event('change', { bubbles: true }));
        bgAutoToggling = false;
      }
      resolve({ kind: kind, name: item.name, width: w, height: h, duration: dur || 0 });
    }
    if (kind === 'video'){
      el = document.createElement('video');
      el.muted = true; el.playsInline = true; el.preload = 'auto';
      if (!local) el.crossOrigin = 'anonymous';
      el.addEventListener('error', function(){ fail('Couldn’t read that video. Try an MP4 (H.264) or WebM.'); });
      el.addEventListener('loadeddata', function(){ adopt(el.videoWidth, el.videoHeight, el.duration); });
      el.src = src;
      el.load();
    } else {
      el = new Image();
      if (!local) el.crossOrigin = 'anonymous';
      el.onerror = function(){ fail('Couldn’t read that image. Try a PNG, JPG, WebP or GIF' + (local ? '.' : ', and make sure the server allows cross-origin access (CORS).')); };
      el.onload = function(){ adopt(el.naturalWidth, el.naturalHeight, 0); };
      el.src = src;
    }
  });
}

// Makes one loaded item (or nothing) the live background. Used by loading,
// removing, and undo/redo.
function activateBgItem(item){
  var cur = bgMedia.el;
  if (cur && (!item || item.el !== cur) && bgMedia.kind === 'video'){ try { cur.pause(); } catch (e) {} }
  bgMedia.item = item || null;
  bgMedia.el = item ? item.el : null;
  bgMedia.kind = item ? item.kind : null;
  bgMedia.url = item ? item.url : '';
  bgMedia.ownsUrl = item ? item.ownsUrl : false;
  bgMedia.name = item ? item.name : '';
  bgMedia.w = item ? item.w : 0; bgMedia.h = item ? item.h : 0;
  bgMedia.duration = item ? item.duration : 0;
  if (!item) bgMedia.adjust = false;
  bgMedia.dirty = true;
  applyBackground();
  layoutBgCanvas();
  updateBgMediaUI();
  historyActivity();
  pruneBgItems();
}

// Frees media nothing can come back to: not the live one, and not referenced
// by any undo/redo step.
function pruneBgItems(){
  var keep = {};
  if (bgMedia.item) keep[bgMedia.item.id] = 1;
  hist.entries.forEach(function(e){ if (e.media) keep[e.media.id] = 1; });
  bgItems = bgItems.filter(function(it){
    if (keep[it.id]) return true;
    if (it.kind === 'video'){ try { it.el.pause(); it.el.removeAttribute('src'); it.el.load(); } catch (e) {} }
    if (it.ownsUrl && it.url){ try { URL.revokeObjectURL(it.url); } catch (e) {} }
    return false;
  });
}

function clearBgMedia(){
  if (!bgMedia.el) return;
  bgMedia.zoom = 1; bgMedia.x = 0.5; bgMedia.y = 0.5; bgMedia.start = 0; bgMedia.shade = 0;
  activateBgItem(null);
  var bt = document.getElementById('includeBgToggle');
  if (bgAutoBackdrop && bt && bt.checked){
    bgAutoBackdrop = false; bgAutoToggling = true;
    bt.checked = false; bt.dispatchEvent(new Event('change', { bubbles: true }));
    bgAutoToggling = false;
  }
  bgAutoBackdrop = false;
}

function loadBgFile(file){
  if (!file) return Promise.resolve();
  var okType = /^(image|video)\//i.test(file.type || '');
  if (!okType){ showToast('Choose an image or a video file'); return Promise.resolve(); }
  var url = URL.createObjectURL(file);
  return loadBgMedia(url, { name: file.name, mime: file.type, ownsUrl: true }).then(function(){
    showToast('Background added — “Include backdrop” turned on for PNGs');
  }, function(err){ showToast(err.message, 5200); });
}

function nudgeBgMedia(dxPx, dyPx){
  if (!bgMedia.el) return;
  var g = computeGuideRect();
  var s = Math.max(g.w / bgMedia.w, g.h / bgMedia.h) * bgMedia.zoom;
  var ox = bgMedia.w * s - g.w, oy = bgMedia.h * s - g.h;
  if (ox > 0.5) bgMedia.x = clamp(bgMedia.x - dxPx / ox, 0, 1);
  if (oy > 0.5) bgMedia.y = clamp(bgMedia.y - dyPx / oy, 0, 1);
  bgMedia.dirty = true;
  syncBgSliders();
}
function zoomBgMedia(factor){
  bgMedia.zoom = clamp(bgMedia.zoom * factor, 1, BG_ZOOM_MAX);
  bgMedia.dirty = true;
  syncBgSliders();
}

function fmtSec(v){ return (Math.round(v * 10) / 10).toFixed(1) + ' s'; }
function syncBgSliders(){
  var z = document.getElementById('bgZoomSlider'), x = document.getElementById('bgXSlider'), y = document.getElementById('bgYSlider'), st = document.getElementById('bgStartSlider');
  z.value = Math.round(bgMedia.zoom * 100); document.getElementById('bgZoomVal').textContent = Math.round(bgMedia.zoom * 100) + '%';
  x.value = Math.round(bgMedia.x * 100); document.getElementById('bgXVal').textContent = Math.round(bgMedia.x * 100) + '%';
  y.value = Math.round(bgMedia.y * 100); document.getElementById('bgYVal').textContent = Math.round(bgMedia.y * 100) + '%';
  st.value = bgMedia.start; document.getElementById('bgStartVal').textContent = fmtSec(bgMedia.start);
  var sh = Math.round(bgMedia.shade * 100);
  document.getElementById('bgShadeSlider').value = sh;
  document.getElementById('bgShadeVal').textContent = (sh > 0 ? '+' : sh < 0 ? '\u2212' : '') + Math.abs(sh) + '%';
}

function updateBgMediaUI(){
  var has = !!bgMedia.el, isVideo = has && bgMedia.kind === 'video';
  document.getElementById('bgMediaControls').style.display = has ? 'block' : 'none';
  document.getElementById('bgChooseLabel').textContent = has ? 'Replace image or video' : 'Choose image or video';
  document.getElementById('bgStartBlock').style.display = isVideo ? 'block' : 'none';
  var adjOn = bgMedia.adjust && bgMediaActive();
  document.body.classList.toggle('bg-adjust', adjOn);
  var adj = document.getElementById('bgAdjustBtn');
  adj.setAttribute('aria-pressed', String(adjOn));
  adj.textContent = adjOn ? 'Done adjusting' : 'Drag to adjust';
  if (has){
    document.getElementById('bgMediaName').textContent = bgMedia.name;
    document.getElementById('bgMediaMeta').textContent = (isVideo ? 'Video' : 'Image') + ' · ' + bgMedia.w + ' × ' + bgMedia.h + (isVideo ? ' · ' + fmtSec(bgMedia.duration) : '');
    var st = document.getElementById('bgStartSlider');
    st.max = Math.max(0.1, Math.floor(Math.max(0, bgMedia.duration - 0.2) * 10) / 10);
    syncBgSliders();
  }
  var note = '';
  if (has){
    if (state.flatten) note = 'Flatten mode doesn’t use a background image or video. Turn it off to see it.';
    else if (state.alphaMask) note = 'Alpha mask mode ignores the background. Turn it off under Export.';
    else if (isVideo){
      var loopSec = LOOP_DURATION / (state.speed * SPEED_SCALE);
      note = 'The clip plays from the start point while the ribbon animates and is muted. ' +
        (bgMedia.duration - bgMedia.start < loopSec - 0.05 ? 'It’s shorter than the ' + fmtSec(loopSec) + ' export loop, so it repeats (a cut will show). ' : '') +
        'Transparent exports skip it.';
    } else note = 'Transparent exports skip the background. PNG needs “Include backdrop” on.';
  }
  document.getElementById('bgMediaNote').textContent = note;
  updateExportUI();
}

function applyBackground(){
  scene.background = sceneBackground();
  var active = bgMediaActive();
  var cc = document.getElementById('canvas-container');
  cc.classList.toggle('has-bg-media', active);
  // Outside the export frame the live view still shows the backdrop color.
  cc.style.background = active ? effectiveBgColor() : '';
  bgMedia.dirty = true;
  updateBackdropContrast();
}
function applyShading(){
  for (var i = 0; i < 3; i++){
    stripeMesh[i].material = effectiveShading() ? stripeStandardMat[i] : stripeBasicMat[i];
    edgeMesh[i].material = effectiveShading() ? edgeStandardMat[i] : edgeBasicMat[i];
  }
}
function applyGlossiness(){
  var r = lerp(ROUGHNESS_SATIN, ROUGHNESS_GLOSSY, state.glossiness / 100);
  for (var i = 0; i < 3; i++){ stripeStandardMat[i].roughness = r; edgeStandardMat[i].roughness = edgeRoughness(); }
}
