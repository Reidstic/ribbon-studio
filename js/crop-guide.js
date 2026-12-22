// ============================================================
// Crop guide
// ============================================================
var cropGuideVisible = false;

function updateCropGuidePosition(){
  var r = computeGuideRect();
  var guide = document.getElementById('cropGuide');
  guide.style.width = r.w + 'px';
  guide.style.height = r.h + 'px';
  document.getElementById('cropGuideLabelText').textContent = 'Export crop \u00b7 ' + exportRatio;
  guide.style.left = r.left + 'px';
  guide.style.top = r.top + 'px';
  layoutBgCanvas();
}

// Briefly shows the guide after a ratio change so the new framing is
// visible without having to know to turn Guides on. If the user already
// has Guides on it's left alone, and clicking the Guides button during
// the flash just toggles it like normal.
var guideAutoShown = false, guideFlashTimer = null;
function flashCropGuide(){
  if (state.flatten) return;
  if (cropGuideVisible && !guideAutoShown) return;
  setCropGuideVisible(true);
  guideAutoShown = true;
  clearTimeout(guideFlashTimer);
  guideFlashTimer = setTimeout(function(){
    if (guideAutoShown){ guideAutoShown = false; setCropGuideVisible(false); }
  }, 2200);
}

// Single entry point for changing the export ratio — used by the panel's
// Ratio buttons and the guide's own pill, so they can never get out of sync.
function updateRatioUI(){
  Array.prototype.forEach.call(document.querySelectorAll('#exportRatioGroup .segment-btn'), function(b){
    b.setAttribute('aria-pressed', String(b.getAttribute('data-ratio') === exportRatio));
  });
}

function setExportRatio(ratio){
  if (isRecording || isCapturingSequence || state.flatten) return;
  if (!EXPORT_RATIOS.hasOwnProperty(ratio)) return;
  exportRatio = ratio;
  updateRatioUI();
  updateCropGuidePosition();
  flashCropGuide();
  updateExportUI();
}

function setCropGuideVisible(visible){
  cropGuideVisible = visible;
  document.getElementById('cropGuide').classList.toggle('show', visible);
  document.getElementById('guidesToggleBtn').setAttribute('aria-pressed', String(visible));
}

function onResize(){
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  updateCropGuidePosition();
  updateOrthoFrustum();
  if (state.flatten) updateExportUI();
}
