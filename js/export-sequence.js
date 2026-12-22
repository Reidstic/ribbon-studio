// ============================================================
// Export: PNG Sequence (true transparent animation, zipped)
// ============================================================
var jsZipReady = typeof JSZip !== 'undefined';

function exportPNGSequence(){
  if (isRecording || isCapturingSequence || !jsZipReady) return;
  isCapturingSequence = true;
  var wasAnimating = state.animate;
  state.animate = true;
  updatePlayPauseUI();

  var exportBtn = document.getElementById('exportBtn');
  var formatSelect = document.getElementById('exportFormat');
  var speedSliderEl = document.getElementById('speedSlider');
  var copyBtn = document.getElementById('copyBtn');
  exportBtn.disabled = true; formatSelect.disabled = true; speedSliderEl.disabled = true; copyBtn.disabled = true;
  var label = document.getElementById('exportBtnLabel');
  showExportOverlay('Rendering\u2026');

  var dims = exportDimsLong(2048);
  var FPS = 24;
  var frameCount = FPS * LOOP_DURATION; // one full seamless loop

  var guide = computeGuideRect();
  var vs_ = viewSize(), liveW = vs_.w, liveH = vs_.h;
  var renderScale = dims.w / guide.w;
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
  scene.background = null;
  renderer.setClearColor(0x000000, 0);

  if (!cropCanvas) cropCanvas = document.createElement('canvas');
  cropCanvas.width = dims.w;
  cropCanvas.height = dims.h;
  var ctx = cropCanvas.getContext('2d');

  var zip = new JSZip();
  var frameIndex = 0;

  function restore(){
    scene.background = sceneBackground();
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
    isCapturingSequence = false;
    exportBtn.disabled = false; formatSelect.disabled = false; speedSliderEl.disabled = false; copyBtn.disabled = false;
    updatePlayPauseUI();
    updateExportUI();
  }

  function renderNextFrame(){
    if (frameIndex >= frameCount){
      label.textContent = 'Zipping\u2026';
      updateExportOverlayText('Zipping\u2026');
      zip.generateAsync({ type:'blob' }).then(function(blob){
        deliverBlob(blob, 'perfectgift-ribbon-frames.zip');
        restore();
        showToast('Saved perfectgift-ribbon-frames.zip \u2014 ' + frameCount + ' transparent frames');
      }).catch(function(){
        restore();
        showToast('Couldn\u2019t build the zip \u2014 try again');
      });
      return;
    }
    var timePhase = computeTimePhase(frameIndex / frameCount);
    rebuildRibbon(timePhase);
    renderer.render(scene, camera);

    ctx.clearRect(0, 0, dims.w, dims.h);
    ctx.drawImage(
      renderer.domElement,
      guide.left * renderScale, guide.top * renderScale, dims.w, dims.h,
      0, 0, dims.w, dims.h
    );

    cropCanvas.toBlob(function(blob){
      var num = String(frameIndex + 1);
      while (num.length < 3) num = '0' + num;
      zip.file('perfectgift-ribbon-frame-' + num + '.png', blob);
      frameIndex++;
      label.textContent = 'Rendering ' + frameIndex + '/' + frameCount + '\u2026';
      updateExportOverlayText('Rendering ' + frameIndex + '/' + frameCount + '\u2026');
      requestAnimationFrame(renderNextFrame);
    }, 'image/png');
  }

  renderNextFrame();
}
