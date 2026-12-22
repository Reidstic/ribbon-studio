// ============================================================
// Export: Flatten mode (PNG / SVG / MP4 / WebM — no PNG Sequence)
// Simpler than the perspective exports above — the orthographic camera's
// frustum already IS the exact intended export, edge to edge, so there's
// no cropping step needed at all, just a render at the matching aspect.
// ============================================================
var FLATTEN_LONG_EDGE = 2048;

// Output stays proportioned to whatever the current window shape is, with
// the longer edge capped at `longEdge` — this way "full viewport" is
// literal without producing an oversized file on a huge monitor.
function computeFlattenExportDims(longEdge){
  var vsF_ = viewSize(), aspect = vsF_.w / vsF_.h;
  var w, h;
  if (aspect >= 1){ w = longEdge; h = Math.max(1, Math.round(longEdge / aspect)); }
  else { h = longEdge; w = Math.max(1, Math.round(longEdge * aspect)); }
  return { w: w, h: h, aspect: w / h };
}

function renderFlattenFrame(longEdge, transparent){
  var dims = computeFlattenExportDims(longEdge);
  var prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  var prevPixelRatio = renderer.getPixelRatio();
  var prevLeft = orthoCamera.left, prevRight = orthoCamera.right,
      prevTop = orthoCamera.top, prevBottom = orthoCamera.bottom;

  updateOrthoFrustum(dims.aspect);

  renderer.setPixelRatio(1);
  renderer.setSize(dims.w, dims.h, false);
  if (transparent){
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
  }
  renderer.render(scene, orthoCamera);

  return {
    canvas: renderer.domElement,
    restore: function(){
      if (transparent) scene.background = sceneBackground();
      orthoCamera.left = prevLeft; orthoCamera.right = prevRight;
      orthoCamera.top = prevTop; orthoCamera.bottom = prevBottom;
      orthoCamera.updateProjectionMatrix();
      renderer.setPixelRatio(prevPixelRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      renderer.render(scene, orthoCamera);
    }
  };
}

function exportFlattenPNG(){
  var result = renderFlattenFrame(FLATTEN_LONG_EDGE, pngTransparent());
  var dataURL = result.canvas.toDataURL('image/png');
  result.restore();
  deliverURL(dataURL, 'perfectgift-ribbon-flat.png');
  showToast('Saved perfectgift-ribbon-flat.png');
}

function copyFlattenPNG(){
  if (!clipboardImageSupported) return;
  var result = renderFlattenFrame(FLATTEN_LONG_EDGE, pngTransparent());
  var blobPromise = new Promise(function(resolve, reject){
    result.canvas.toBlob(function(blob){
      result.restore();
      if (blob) resolve(blob); else reject(new Error('toBlob returned null'));
    }, 'image/png');
  });
  navigator.clipboard.write([ new ClipboardItem({ 'image/png': blobPromise }) ]).then(function(){
    showToast('Copied PNG to clipboard');
  }).catch(function(){
    showToast('Couldn\u2019t copy \u2014 try Save PNG instead');
  });
}

function projectToFlattenPixel(v3, w, h){
  var p = v3.clone().project(orthoCamera);
  return { x: (p.x * 0.5 + 0.5) * w, y: (1 - (p.y * 0.5 + 0.5)) * h };
}

function buildFlattenSVGMarkup(){
  var dims = computeFlattenExportDims(FLATTEN_LONG_EDGE);
  var prevLeft = orthoCamera.left, prevRight = orthoCamera.right,
      prevTop = orthoCamera.top, prevBottom = orthoCamera.bottom;
  updateOrthoFrustum(dims.aspect);
  orthoCamera.updateMatrixWorld();

  var lightDir = getLightDirVector().normalize();
  var stripeColors = effectiveRibbonColors();

  var tris = [];
  for (var s = 0; s < state.stripeCount; s++){
    var positions = stripeGeo[s].attributes.position;
    var normals = stripeGeo[s].attributes.normal;
    var index = stripeGeo[s].index.array;
    var baseColor = new THREE.Color(stripeColors[s]);

    for (var i = 0; i < index.length; i += 3){
      var ia = index[i], ib = index[i+1], ic = index[i+2];
      var pa = new THREE.Vector3().fromBufferAttribute(positions, ia);
      var pb = new THREE.Vector3().fromBufferAttribute(positions, ib);
      var pc = new THREE.Vector3().fromBufferAttribute(positions, ic);
      var na = new THREE.Vector3().fromBufferAttribute(normals, ia);
      var nb = new THREE.Vector3().fromBufferAttribute(normals, ib);
      var nc = new THREE.Vector3().fromBufferAttribute(normals, ic);
      var faceNormal = na.clone().add(nb).add(nc).normalize();

      var center = pa.clone().add(pb).add(pc).multiplyScalar(1/3);
      var viewSpace = center.clone().applyMatrix4(orthoCamera.matrixWorldInverse);

      var sa = projectToFlattenPixel(pa, dims.w, dims.h);
      var sb = projectToFlattenPixel(pb, dims.w, dims.h);
      var sc = projectToFlattenPixel(pc, dims.w, dims.h);

      var brightness = 1;
      if (effectiveShading()){
        var d = clamp(faceNormal.dot(lightDir), 0, 1);
        var g = state.glossiness / 100;
        var ambientFloor = lerp(0.55, 0.35, g);
        var diffuseSpread = lerp(0.45, 0.85, g);
        brightness = ambientFloor + d * diffuseSpread;
      }
      var col = baseColor.clone().multiplyScalar(brightness);
      col.r = Math.min(col.r, 1); col.g = Math.min(col.g, 1); col.b = Math.min(col.b, 1);

      tris.push({ a:sa, b:sb, c:sc, z: viewSpace.z, color: '#' + col.getHexString() });
    }
  }

  tris.sort(function(a, b){ return a.z - b.z; });

  var parts = new Array(tris.length);
  for (var k = 0; k < tris.length; k++){
    var tr = tris[k];
    var pts = tr.a.x.toFixed(1) + ',' + tr.a.y.toFixed(1) + ' ' +
              tr.b.x.toFixed(1) + ',' + tr.b.y.toFixed(1) + ' ' +
              tr.c.x.toFixed(1) + ',' + tr.c.y.toFixed(1);
    parts[k] = '<polygon points="' + pts + '" fill="' + tr.color + '" stroke="' + tr.color + '" stroke-width="0.75"/>';
  }

  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + dims.w + '" height="' + dims.h +
             '" viewBox="0 0 ' + dims.w + ' ' + dims.h + '">' + parts.join('') + '</svg>';

  orthoCamera.left = prevLeft; orthoCamera.right = prevRight;
  orthoCamera.top = prevTop; orthoCamera.bottom = prevBottom;
  orthoCamera.updateProjectionMatrix();

  return svg;
}

function exportFlattenSVG(){
  var svg = buildFlattenSVGMarkup();
  deliverBlob(new Blob([svg], { type:'image/svg+xml' }), 'perfectgift-ribbon-flat.svg');
  showToast('Saved perfectgift-ribbon-flat.svg');
}

function copyFlattenSVGMarkup(){
  if (!clipboardTextSupported) return;
  var svg = buildFlattenSVGMarkup();
  navigator.clipboard.writeText(svg).then(function(){
    showToast('Copied SVG markup to clipboard');
  }).catch(function(){
    showToast('Couldn\u2019t copy \u2014 try Save SVG instead');
  });
}

var VIDEO_SIZE_STANDARD = 1080;
var VIDEO_SIZE_HIGH = 2048; // matches the still-image export size, per user request
var videoCropCanvas = null;

function getVideoSize(){
  var toggle = document.getElementById('highResToggle');
  return (toggle && toggle.checked) ? VIDEO_SIZE_HIGH : VIDEO_SIZE_STANDARD;
}
// ---- Transparent WebM (experimental, Chromium only) ----
// Chrome's MediaRecorder can encode an alpha channel for VP8/VP9 WebM when
// the frames it's fed have transparency — the same transparent render the
// PNG exports already use (no scene background, clear alpha 0, cropped
// through a 2D canvas that keeps alpha). Other browsers record the frames
// but drop the alpha, so the control is only offered where it can work.
var isChromium = /Chrome\//.test(navigator.userAgent) && !!window.chrome;
function wantsTransparentWebm(format){
  var t = document.getElementById('transparentWebmToggle');
  return format === 'webm' && isChromium && !!(t && t.checked);
}
function beginTransparentCapture(){
  scene.background = null;
  renderer.setClearColor(0x000000, 0);
}
function endTransparentCapture(){
  scene.background = sceneBackground();
}
// Best-effort check that the finished file really carries alpha: libwebm
// writes a Matroska "AlphaMode = 1" element (bytes 53 C0 81 01) into the
// track header when frames have transparency.
function webmHasAlpha(blob){
  return blob.slice(0, 16384).arrayBuffer().then(function(buf){
    var b = new Uint8Array(buf);
    for (var i = 0; i < b.length - 3; i++){
      if (b[i] === 0x53 && b[i+1] === 0xC0 && b[i+2] === 0x81 && b[i+3] === 0x01) return true;
    }
    return false;
  });
}
function reportTransparentWebm(blob, name){
  webmHasAlpha(blob).then(function(has){
    if (has) showToast('Saved ' + name + ' \u2014 transparency detected', 3200);
    else showToast('Saved ' + name + ' \u2014 transparency wasn\u2019t detected; try PNG Sequence instead', 6500);
  }).catch(function(){ showToast('Saved ' + name); });
}

// Perspective-mode video dimensions: standard pins the short edge to 1080
// (1080x1080, 1920x1080, 1080x1920); high-res pins the long edge to 2048.
function getVideoDims(){
  var toggle = document.getElementById('highResToggle');
  return (toggle && toggle.checked) ? exportDimsLong(VIDEO_SIZE_HIGH) : exportDimsShort(VIDEO_SIZE_STANDARD);
}
// Scales bitrate with total pixel count rather than using a fixed value —
// otherwise a higher-resolution export would spread the same compression
// budget over ~3.6x more detail (2048² vs 1080²) and could end up looking
// softer despite being "higher res." ~6.5 bits/pixel/frame is a common
// target for good-quality, low-motion-artifact H.264/VP9 output.
function computeVideoBitrate(pixelCount){
  return Math.round(pixelCount * 6.5);
}

function exportVideo(format){
  if (isRecording) return;
  isRecording = true;
  var wasAnimating = state.animate;

  var exportBtn = document.getElementById('exportBtn');
  var formatSelect = document.getElementById('exportFormat');
  var speedSliderEl = document.getElementById('speedSlider');
  var copyBtn = document.getElementById('copyBtn');
  exportBtn.disabled = true; formatSelect.disabled = true; speedSliderEl.disabled = true; copyBtn.disabled = true; document.getElementById('highResToggle').disabled = true;
  document.getElementById('exportBtnLabel').textContent = 'Recording…';
  showExportOverlay('Recording…');

  // Record from a dedicated, correctly-cropped offscreen canvas (the same
  // render-larger-then-crop approach the still exports use) rather than
  // capturing the raw WebGL canvas directly — otherwise the recording
  // shows the full browser window instead of the guide's rectangle.
  var guide = computeGuideRect();
  var vs_ = viewSize(), liveW = vs_.w, liveH = vs_.h;
  var vdims = getVideoDims();
  var renderScale = vdims.w / guide.w;
  var renderW = Math.max(1, Math.round(liveW * renderScale));
  var renderH = Math.max(1, Math.round(liveH * renderScale));

  var prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  var prevAspect = camera.aspect;
  var prevPixelRatio = renderer.getPixelRatio();

  renderer.setPixelRatio(1);
  renderer.setSize(renderW, renderH, false);
  camera.aspect = renderW / renderH;
  camera.updateProjectionMatrix();
  applyViewOffsetShift(renderW, renderH, computeShiftFracTarget());

  if (!videoCropCanvas) videoCropCanvas = document.createElement('canvas');
  videoCropCanvas.width = vdims.w;
  videoCropCanvas.height = vdims.h;
  var ctx = videoCropCanvas.getContext('2d');

  var transparentWebm = wantsTransparentWebm(format);
  if (transparentWebm) beginTransparentCapture();
  // A background image/video sits behind the ribbon in every opaque
  // recording; the transparent WebM stays transparent.
  var useBg = !transparentWebm && bgMediaActive();
  var bgVideo = (useBg && bgMedia.kind === 'video') ? bgMedia.el : null;

  function drawVideoFrame(){
    ctx.clearRect(0, 0, vdims.w, vdims.h);
    if (useBg) paintBackdropAndMedia(ctx, vdims.w, vdims.h);
    ctx.drawImage(
      renderer.domElement,
      guide.left * renderScale, guide.top * renderScale, vdims.w, vdims.h,
      0, 0, vdims.w, vdims.h
    );
  }

  // Draw the real first frame BEFORE opening the capture stream — a freshly
  // resized canvas starts out blank, and capturing before anything's been
  // drawn to it lets the recorder grab that blank moment as a frame, which
  // encodes as solid black at the very start of the video.
  rebuildRibbon(0);
  renderer.render(scene, camera);
  drawVideoFrame();

  var stream = videoCropCanvas.captureStream(30);
  var mimeType, ext;
  if (format === 'mp4'){
    mimeType = 'video/mp4;codecs=avc1'; ext = 'mp4';
  } else {
    if (transparentWebm) mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    else mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    ext = 'webm';
  }
  var videoBitsPerSecond = computeVideoBitrate(vdims.w * vdims.h);

  var recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mimeType, videoBitsPerSecond: videoBitsPerSecond });
  } catch (err){
    recorder = new MediaRecorder(stream, { videoBitsPerSecond: videoBitsPerSecond });
    mimeType = recorder.mimeType || 'video/webm';
    ext = mimeType.indexOf('mp4') > -1 ? 'mp4' : 'webm';
  }

  function restore(){
    if (transparentWebm) endTransparentCapture();
    if (bgVideo){ bgVideo.pause(); bgVideo.currentTime = bgMedia.start; }
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    needsRebuild = true;
    lastFrameTime = null;
    updateCameraPosition(); // reapplies the live shift-lens offset before this render
    renderer.render(scene, camera);
    hideExportOverlay();

    state.animate = wasAnimating;
    isRecording = false;
    exportBtn.disabled = false; formatSelect.disabled = false; speedSliderEl.disabled = false; copyBtn.disabled = false; document.getElementById('highResToggle').disabled = false;
    updatePlayPauseUI();
    updateExportUI();
  }

  var chunks = [];
  recorder.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onstop = function(){
    var blob = new Blob(chunks, { type: mimeType });
    restore();
    // Some browsers report a codec as supported but fail to actually
    // produce usable output (this is a known MediaRecorder/MP4 quirk in
    // particular) — check for that rather than handing over a broken file.
    if (!blob || blob.size < 1000){
      showToast('Recording didn\u2019t work in this browser \u2014 try ' + (ext === 'mp4' ? 'WebM' : 'MP4') + ' instead');
      exportFailed('Recording produced no usable file in this browser (' + ext + ')');
      return;
    }
    deliverBlob(blob, 'perfectgift-ribbon.' + ext);
    if (transparentWebm) reportTransparentWebm(blob, 'perfectgift-ribbon.' + ext);
    else showToast('Saved perfectgift-ribbon.' + ext);
  };

  state.animate = true;
  updatePlayPauseUI();

  var durationSec = LOOP_DURATION / (state.speed * SPEED_SCALE);
  var recordStartTime = null;
  recorder.start();
  if (bgVideo){ var bgp = bgVideo.play(); if (bgp && bgp.catch) bgp.catch(function(){}); }

  function recordFrame(now){
    if (!isRecording) return;
    if (recordStartTime === null) recordStartTime = now;
    var t = (now - recordStartTime) / 1000;
    if (t >= durationSec){
      recorder.stop();
      return;
    }
    var virtualElapsed = t * state.speed * SPEED_SCALE;
    var timePhase = computeTimePhase(virtualElapsed / LOOP_DURATION);
    rebuildRibbon(timePhase);
    renderer.render(scene, camera);
    drawVideoFrame();

    requestAnimationFrame(recordFrame);
  }
  requestAnimationFrame(recordFrame);
}

function exportFlattenVideo(format){
  if (isRecording) return;
  isRecording = true;
  var wasAnimating = state.animate;

  var exportBtn = document.getElementById('exportBtn');
  var formatSelect = document.getElementById('exportFormat');
  var speedSliderEl = document.getElementById('speedSlider');
  var copyBtn = document.getElementById('copyBtn');
  exportBtn.disabled = true; formatSelect.disabled = true; speedSliderEl.disabled = true; copyBtn.disabled = true; document.getElementById('highResToggle').disabled = true;
  document.getElementById('exportBtnLabel').textContent = 'Recording…';
  showExportOverlay('Recording…');

  // No cropping needed here (unlike the perspective recorder above) — the
  // ortho frustum already matches the target aspect exactly, so we can
  // capture the WebGL canvas directly at the resized dimensions.
  var dims = computeFlattenExportDims(getVideoSize());
  var prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  var prevPixelRatio = renderer.getPixelRatio();
  var prevLeft = orthoCamera.left, prevRight = orthoCamera.right,
      prevTop = orthoCamera.top, prevBottom = orthoCamera.bottom;

  updateOrthoFrustum(dims.aspect);
  renderer.setPixelRatio(1);
  renderer.setSize(dims.w, dims.h, false);

  var transparentWebm = wantsTransparentWebm(format);
  if (transparentWebm) beginTransparentCapture();

  // Draw the real first frame before opening the capture stream — see the
  // note in exportVideo() above; same fix, same reason.
  rebuildRibbon(0);
  renderer.render(scene, orthoCamera);

  var stream = renderer.domElement.captureStream(30);
  var mimeType, ext;
  if (format === 'mp4'){
    mimeType = 'video/mp4;codecs=avc1'; ext = 'mp4';
  } else {
    if (transparentWebm) mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    else mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    ext = 'webm';
  }
  var videoBitsPerSecond = computeVideoBitrate(dims.w * dims.h);

  var recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mimeType, videoBitsPerSecond: videoBitsPerSecond });
  } catch (err){
    recorder = new MediaRecorder(stream, { videoBitsPerSecond: videoBitsPerSecond });
    mimeType = recorder.mimeType || 'video/webm';
    ext = mimeType.indexOf('mp4') > -1 ? 'mp4' : 'webm';
  }

  function restore(){
    if (transparentWebm) endTransparentCapture();
    orthoCamera.left = prevLeft; orthoCamera.right = prevRight;
    orthoCamera.top = prevTop; orthoCamera.bottom = prevBottom;
    orthoCamera.updateProjectionMatrix();
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    needsRebuild = true;
    lastFrameTime = null;
    renderer.render(scene, orthoCamera);
    hideExportOverlay();

    state.animate = wasAnimating;
    isRecording = false;
    exportBtn.disabled = false; formatSelect.disabled = false; speedSliderEl.disabled = false; copyBtn.disabled = false; document.getElementById('highResToggle').disabled = false;
    updatePlayPauseUI();
    updateExportUI();
  }

  var chunks = [];
  recorder.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onstop = function(){
    var blob = new Blob(chunks, { type: mimeType });
    restore();
    if (!blob || blob.size < 1000){
      showToast('Recording didn\u2019t work in this browser \u2014 try ' + (ext === 'mp4' ? 'WebM' : 'MP4') + ' instead');
      exportFailed('Recording produced no usable file in this browser (' + ext + ')');
      return;
    }
    deliverBlob(blob, 'perfectgift-ribbon-flat.' + ext);
    if (transparentWebm) reportTransparentWebm(blob, 'perfectgift-ribbon-flat.' + ext);
    else showToast('Saved perfectgift-ribbon-flat.' + ext);
  };

  state.animate = true;
  updatePlayPauseUI();

  var durationSec = LOOP_DURATION / (state.speed * SPEED_SCALE);
  var recordStartTime = null;
  recorder.start();

  function recordFrame(now){
    if (!isRecording) return;
    if (recordStartTime === null) recordStartTime = now;
    var t = (now - recordStartTime) / 1000;
    if (t >= durationSec){
      recorder.stop();
      return;
    }
    var virtualElapsed = t * state.speed * SPEED_SCALE;
    var timePhase = computeTimePhase(virtualElapsed / LOOP_DURATION);
    rebuildRibbon(timePhase);
    renderer.render(scene, orthoCamera);
    requestAnimationFrame(recordFrame);
  }
  requestAnimationFrame(recordFrame);
}
