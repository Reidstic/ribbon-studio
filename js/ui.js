// ============================================================
// UI wiring
// ============================================================
function buildSwatches(container, palette, key, secondary){
  function markSwatchSelected(activeBtn){
    Array.prototype.forEach.call(container.querySelectorAll('.swatch'), function(child){
      if (child.classList.contains('swatch')) child.setAttribute('aria-pressed', String(child === activeBtn));
    });
    if (key === 'bgColor') applyBackground();
    else applyRibbonColor();
  }

  function addPresetSwatch(c, parent){
    var b = document.createElement('button');
    b.className = 'swatch';
    b.type = 'button';
    b.style.background = c.hex;
    b.setAttribute('aria-label', c.name);
    b.setAttribute('data-hex', c.hex);
    b.setAttribute('aria-pressed', String(state[key] === c.hex));
    b.addEventListener('click', function(){
      state[key] = c.hex;
      colorInput.value = c.hex;
      markSwatchSelected(b);
    });
    parent.appendChild(b);
  }
  palette.forEach(function(c){
    addPresetSwatch(c, container);
    if (c.breakAfter){ var br = document.createElement('span'); br.className = 'swatch-break'; container.appendChild(br); }
  });

  // Custom color: a swatch that opens the browser's native color picker
  // for anything outside the preset palette. The actual <input type=color>
  // stays invisible and does the real picking; the swatch button is just
  // a styled proxy for it (and shows whatever custom color was last set).
  var customBtn = document.createElement('button');
  customBtn.className = 'swatch swatch-custom';
  customBtn.type = 'button';
  customBtn.setAttribute('aria-label', 'Custom color');
  customBtn.title = 'Pick a custom color';
  customBtn.setAttribute('aria-pressed', 'false');
  customBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  var colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.className = 'color-input-hidden';
  colorInput.value = state[key];
  colorInput.setAttribute('aria-hidden', 'true');
  colorInput.tabIndex = -1;

  // Keeps the "+" glyph visible and legible against whatever custom
  // color was picked — same luminance check used for the backdrop-
  // adaptive theming elsewhere, just applied to this one swatch.
  function updateCustomSwatchIcon(hex){
    customBtn.classList.toggle('icon-on-light', hexLuminance(hex) >= 0.55);
  }

  customBtn.addEventListener('click', function(){
    colorInput.click();
  });
  colorInput.addEventListener('input', function(){
    state[key] = colorInput.value;
    customBtn.style.background = colorInput.value;
    customBtn.classList.add('has-value');
    updateCustomSwatchIcon(colorInput.value);
    markSwatchSelected(customBtn);
  });

  container.appendChild(customBtn);
  container.appendChild(colorInput);

  // Optional second tier (e.g. the secondary ribbon colors), on its own
  // full-width row beneath the primary swatches + custom picker.
  if (secondary && secondary.length){
    var row2 = document.createElement('div');
    row2.className = 'swatch-row-secondary';
    secondary.forEach(function(c){ addPresetSwatch(c, row2); });
    container.appendChild(row2);
  }

  // If the starting color (e.g. from a shared link) isn't one of the
  // presets, show it as the active custom color immediately rather than
  // leaving every swatch unselected.
  var matchesPreset = palette.concat(secondary || []).some(function(c){ return c.hex.toLowerCase() === state[key].toLowerCase(); });
  if (!matchesPreset){
    customBtn.style.background = state[key];
    customBtn.classList.add('has-value');
    updateCustomSwatchIcon(state[key]);
    customBtn.setAttribute('aria-pressed', 'true');
    colorInput.value = state[key];
  }
}

function updatePlayPauseUI(){
  var playing = state.animate;
  document.getElementById('playIcon').style.display = playing ? 'none' : '';
  document.getElementById('pauseIcon').style.display = playing ? '' : 'none';
  document.getElementById('playPauseLabel').textContent = playing ? 'Pause' : 'Play';
  var btn = document.getElementById('playPauseBtn');
  btn.setAttribute('aria-pressed', String(playing));
  if (playing) btn.classList.add('primary'); else btn.classList.remove('primary');
}

var EXPORT_FORMAT_META = {
  png:    { label:'Save PNG',          caption:'Transparent · 2048 × 2048' },
  svg:    { label:'Save SVG',          caption:'Vector snapshot of the current angle' },
  mp4:    { label:'Save MP4',          caption:'Loops seamlessly · backdrop included' },
  webm:   { label:'Save WebM',         caption:'Loops seamlessly · backdrop included' },
  pngseq: { label:'Save PNG Sequence', caption:'Transparent · 24fps · one loop, zipped' }
};

// Keeps the Stripes segmented control, Gap slider, and Stripe 2/3 color
// rows all in sync with state.stripeCount — called on init, after a
// segment click, and after a shared link is applied.
function updateStripeUI(){
  var count = state.stripeCount;
  Array.prototype.forEach.call(document.querySelectorAll('#stripeCountGroup .segment-btn'), function(btn){
    btn.setAttribute('aria-pressed', String(parseInt(btn.getAttribute('data-count'), 10) === count));
  });
  document.getElementById('stripeGapBlock').style.display = count > 1 ? '' : 'none';
  document.getElementById('stripe2ColorBlock').style.display = count >= 2 ? '' : 'none';
  document.getElementById('stripe3ColorBlock').style.display = count >= 3 ? '' : 'none';
  document.getElementById('ribbonColorLabel').textContent = count > 1 ? 'Stripe 1' : 'Ribbon';
}

// Keeps every control that Alpha mask mode takes over in sync: the Shine
// switch shows OFF and locks, and the color swatches lock (their picks are
// preserved underneath and come back when the mode is turned off).
function updateAlphaMaskUI(){
  var on = state.alphaMask;
  document.getElementById('alphaMaskToggle').checked = on;
  document.getElementById('alphaMaskNote').style.display = on ? 'block' : 'none';
  var shade = document.getElementById('shadingToggle');
  shade.checked = on ? false : state.shading;
  shade.disabled = on;
  document.getElementById('shadingRow').classList.toggle('is-locked', on);
  Array.prototype.forEach.call(document.querySelectorAll('#ribbonSwatches .swatch, #stripe2Swatches .swatch, #stripe3Swatches .swatch, #bgSwatches .swatch'), function(b){
    b.disabled = on;
  });
}
function applyAlphaMask(){
  applyRibbonColor();
  applyBackground();
  applyShading();
  updateAlphaMaskUI();
  updateBgMediaUI();
}

function updateExportUI(){
  if (isRecording || isCapturingSequence) return;
  var format = document.getElementById('exportFormat').value;
  var meta = EXPORT_FORMAT_META[format];
  document.getElementById('exportBtnLabel').textContent = meta.label;

  var isVideo = (format === 'mp4' || format === 'webm');
  document.getElementById('highResRow').style.display = isVideo ? 'flex' : 'none';
  document.getElementById('includeBgRow').style.display = (format === 'png') ? 'flex' : 'none';
  document.getElementById('alphaMaskRow').style.display = (format === 'mp4') ? 'flex' : 'none';
  document.getElementById('transparentWebmRow').style.display = (format === 'webm' && isChromium) ? 'flex' : 'none';

  var copyBtn = document.getElementById('copyBtn');
  var caption = meta.caption;
  var sd = state.flatten ? computeFlattenExportDims(FLATTEN_LONG_EDGE) : exportDimsLong(2048);
  var hd = state.flatten ? computeFlattenExportDims(VIDEO_SIZE_HIGH) : exportDimsLong(VIDEO_SIZE_HIGH);
  document.getElementById('highResDesc').textContent = hd.w + ' × ' + hd.h + ' — larger file';
  var bgOn = bgMediaActive();
  document.getElementById('includeBgDesc').textContent = bgOn
    ? 'Fills the image with your background ' + bgMedia.kind + ' instead of transparency'
    : 'Fills the image with the backdrop color instead of transparency';
  if (isVideo && bgOn && !(format === 'webm' && wantsTransparentWebm('webm'))) caption = 'Loops seamlessly \u00b7 ' + bgMedia.kind + ' background';
  if (format === 'mp4' && state.alphaMask) caption = 'Loops seamlessly \u00b7 alpha mask (white on black)';
  if (format === 'webm' && wantsTransparentWebm('webm')) caption = 'Loops seamlessly · transparent background (experimental)';
  if (format === 'png'){
    caption = (pngTransparent() ? 'Transparent' : (bgOn ? 'Background ' + bgMedia.kind + ' included' : 'Backdrop included')) + ' · ' + sd.w + ' × ' + sd.h;
    copyBtn.disabled = !clipboardImageSupported;
    copyBtn.title = clipboardImageSupported ? 'Copy PNG to clipboard' : 'Clipboard copy isn\u2019t supported in this browser';
    if (!clipboardImageSupported) caption += ' · Can\u2019t copy in this browser';
  } else if (format === 'svg'){
    copyBtn.disabled = !clipboardTextSupported;
    copyBtn.title = clipboardTextSupported ? 'Copy SVG markup to clipboard' : 'Clipboard copy isn\u2019t supported in this browser';
    if (!clipboardTextSupported) caption += ' · Can\u2019t copy in this browser';
  } else {
    copyBtn.disabled = true;
    copyBtn.title = 'Video and zipped files can\u2019t be copied \u2014 use Save instead';
  }
  if (isVideo){
    var vd = state.flatten ? computeFlattenExportDims(getVideoSize()) : getVideoDims();
    caption += ' · ' + vd.w + ' × ' + vd.h;
  } else if (format === 'svg' || format === 'pngseq'){
    caption += ' · ' + sd.w + ' × ' + sd.h;
  }

  document.getElementById('exportCaption').textContent = caption;
}

function initUI(){
  document.getElementById('appName').textContent = APP_INFO.name;
  document.getElementById('appVersion').textContent = appVersionLine();
  document.getElementById('appCredit').textContent = APP_INFO.credit;
  var widthSlider = document.getElementById('widthSlider');
  var wavinessSlider = document.getElementById('wavinessSlider');
  var widthVal = document.getElementById('widthVal');
  var wavinessVal = document.getElementById('wavinessVal');
  var perspectiveSlider = document.getElementById('perspectiveSlider');
  var perspectiveVal = document.getElementById('perspectiveVal');

  widthSlider.addEventListener('input', function(){
    state.widthPercent = parseInt(widthSlider.value, 10);
    widthVal.textContent = state.widthPercent + '%';
    needsRebuild = true;
  });
  wavinessSlider.addEventListener('input', function(){
    state.wavinessPercent = parseInt(wavinessSlider.value, 10);
    wavinessVal.textContent = state.wavinessPercent + '%';
    needsRebuild = true;
  });
  Array.prototype.forEach.call(document.querySelectorAll('#stripeCountGroup .segment-btn'), function(btn){
    btn.addEventListener('click', function(){
      if (ribbonIsShaped()) return;
      state.stripeCount = parseInt(btn.getAttribute('data-count'), 10);
      updateStripeUI();
      needsRebuild = true;
    });
  });
  var stripeGapSlider = document.getElementById('stripeGapSlider');
  var stripeGapVal = document.getElementById('stripeGapVal');
  stripeGapSlider.addEventListener('input', function(){
    state.stripeGapPercent = parseInt(stripeGapSlider.value, 10);
    stripeGapVal.textContent = state.stripeGapPercent + '%';
    needsRebuild = true;
  });
  perspectiveSlider.addEventListener('input', function(){
    var raw = parseInt(perspectiveSlider.value, 10);
    state.perspective = Math.round(raw * PERSPECTIVE_SCALE);
    perspectiveVal.textContent = raw + '%';
  });

  document.getElementById('rerollBtn').addEventListener('click', function(){
    currentSeed = Math.floor(Math.random() * 1e9);
    waveParams = generateWaveParams(currentSeed);
    needsRebuild = true;
  });

  buildSwatches(document.getElementById('ribbonSwatches'), RIBBON_COLORS, 'ribbonColor', RIBBON_COLORS_SECONDARY);
  buildSwatches(document.getElementById('stripe2Swatches'), RIBBON_COLORS, 'stripe2Color', RIBBON_COLORS_SECONDARY);
  buildSwatches(document.getElementById('stripe3Swatches'), RIBBON_COLORS, 'stripe3Color', RIBBON_COLORS_SECONDARY);
  buildSwatches(document.getElementById('bgSwatches'), BG_COLORS, 'bgColor');

  document.getElementById('shadingToggle').addEventListener('change', function(e){
    state.shading = e.target.checked;
    applyShading();
  });
  // Background image / video
  var bgFileInput = document.getElementById('bgFileInput');
  document.getElementById('bgChooseBtn').addEventListener('click', function(){ bgFileInput.click(); });
  bgFileInput.addEventListener('change', function(){
    var f = bgFileInput.files && bgFileInput.files[0];
    bgFileInput.value = '';
    loadBgFile(f);
  });
  document.getElementById('bgRemoveBtn').addEventListener('click', function(){ clearBgMedia(); });
  function bgSlider(id, fn){
    document.getElementById(id).addEventListener('input', function(e){
      if (!bgMedia.el) return;
      fn(parseFloat(e.target.value));
      bgMedia.dirty = true;
      syncBgSliders();
    });
  }
  bgSlider('bgZoomSlider', function(v){ bgMedia.zoom = clamp(v / 100, 1, BG_ZOOM_MAX); });
  bgSlider('bgXSlider', function(v){ bgMedia.x = clamp(v / 100, 0, 1); });
  bgSlider('bgYSlider', function(v){ bgMedia.y = clamp(v / 100, 0, 1); });
  bgSlider('bgShadeSlider', function(v){ bgMedia.shade = clamp(v / 100, -1, 1); });
  bgSlider('bgStartSlider', function(v){
    bgMedia.start = clamp(v, 0, Math.max(0, bgMedia.duration - 0.1));
    if (bgMedia.kind === 'video') bgMedia.el.currentTime = bgMedia.start;
    updateBgMediaUI();
  });
  document.getElementById('bgResetFramingBtn').addEventListener('click', function(){
    bgMedia.zoom = 1; bgMedia.x = 0.5; bgMedia.y = 0.5; bgMedia.dirty = true;
    syncBgSliders();
  });
  document.getElementById('bgAdjustBtn').addEventListener('click', function(){
    if (!bgMediaActive()) return;
    bgMedia.adjust = !bgMedia.adjust;
    if (bgMedia.adjust){ guideAutoShown = false; setCropGuideVisible(true); }
    updateBgMediaUI();
  });
  document.getElementById('alphaMaskToggle').addEventListener('change', function(e){
    state.alphaMask = e.target.checked;
    applyAlphaMask();
  });

  var glossSlider = document.getElementById('glossSlider');
  var glossVal = document.getElementById('glossVal');
  glossSlider.addEventListener('input', function(){
    state.glossiness = parseInt(glossSlider.value, 10);
    glossVal.textContent = state.glossiness + '%';
    applyGlossiness();
  });

  var thicknessSlider = document.getElementById('thicknessSlider');
  var thicknessVal = document.getElementById('thicknessVal');
  thicknessSlider.addEventListener('input', function(){
    state.thickness = parseInt(thicknessSlider.value, 10);
    thicknessVal.textContent = state.thickness + '%';
    needsRebuild = true;
  });

  var lightAzSlider = document.getElementById('lightAzSlider');
  var lightAzVal = document.getElementById('lightAzVal');
  lightAzSlider.addEventListener('input', function(){
    state.lightAzimuth = parseInt(lightAzSlider.value, 10);
    lightAzVal.textContent = state.lightAzimuth + '\u00b0';
    updateKeyLight();
  });

  var lightElSlider = document.getElementById('lightElSlider');
  var lightElVal = document.getElementById('lightElVal');
  lightElSlider.addEventListener('input', function(){
    state.lightElevation = parseInt(lightElSlider.value, 10);
    lightElVal.textContent = state.lightElevation + '\u00b0';
    updateKeyLight();
  });

  var playPauseBtn = document.getElementById('playPauseBtn');
  playPauseBtn.addEventListener('click', function(){
    state.animate = !state.animate;
    updatePlayPauseUI();
  });

  document.getElementById('directionToggle').addEventListener('change', function(e){
    state.direction = e.target.checked ? -1 : 1;
  });

  function applyFlattenModeUI(isFlatten){
    state.flatten = isFlatten;
    widthSlider.disabled = isFlatten;
    perspectiveSlider.disabled = isFlatten;
    Array.prototype.forEach.call(document.querySelectorAll('#exportRatioGroup .segment-btn'), function(b){ b.disabled = isFlatten; });
    document.getElementById('exportRatioNote').style.display = isFlatten ? '' : 'none';

    ['resetViewBtn','yawLeftBtn','yawRightBtn','pitchUpBtn','pitchDownBtn','panLeftBtn','panRightBtn','panUpBtn','panDownBtn','topViewBtn','guidesToggleBtn','zoomSlider'].forEach(function(id){
      document.getElementById(id).disabled = isFlatten;
    });

    var hintEl = document.getElementById('rotateHint');
    if (isFlatten){
      setCropGuideVisible(false);
      hintEl.textContent = 'Flatten fill \u2014 camera is locked';
    } else {
      hintEl.textContent = 'Drag to rotate \u00b7 Scroll to zoom \u00b7 Right\u2011drag to pan';
    }

    var fmtSelect = document.getElementById('exportFormat');
    var oMp4 = fmtSelect.querySelector('option[value="mp4"]');
    var oWebm = fmtSelect.querySelector('option[value="webm"]');
    var oPngseq = fmtSelect.querySelector('option[value="pngseq"]');
    oMp4.disabled = !mp4Supported;
    oWebm.disabled = !webmSupported;
    oPngseq.disabled = isFlatten || !jsZipReady;
    if (isFlatten && fmtSelect.value === 'pngseq'){
      fmtSelect.value = 'png';
    }

    needsRebuild = true;
    applyBackground();
    updateBgMediaUI();
  }

  document.getElementById('flattenToggle').addEventListener('change', function(e){
    if (ribbonIsShaped()){ e.target.checked = false; return; }
    applyFlattenModeUI(e.target.checked);
  });

  // ---- Ribbon style: Waves, Twist or Loops (exactly one at a time) --------
  // Each style shows only its own controls. Twist and Loops are a single,
  // non-flattened ribbon, so Stripes, Gap and Flatten fill lock for them (and any
  // stripes or flatten that were on are switched off; going back to Waves doesn't
  // bring the old stripe count back).
  var SHAPE_CAPTIONS = {
    waves: 'Waves ripple along the ribbon',
    twist: 'A ribbon that twists about its length',
    loops: 'A flat track with loop-de-loops'
  };
  var twistSlider = document.getElementById('twistSlider');
  var twistVal = document.getElementById('twistVal');
  var loopSizeSlider = document.getElementById('loopSizeSlider');
  var loopSizeVal = document.getElementById('loopSizeVal');
  var loopPositionSlider = document.getElementById('loopPositionSlider');
  var loopPositionVal = document.getElementById('loopPositionVal');

  function updateShapeControlsUI(){
    Array.prototype.forEach.call(document.querySelectorAll('#shapeGroup .segment-btn'), function(btn){
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-shape') === state.shape));
    });
    document.getElementById('shapeCaption').textContent = SHAPE_CAPTIONS[state.shape];
    document.getElementById('wavesControls').style.display = state.shape === 'waves' ? '' : 'none';
    document.getElementById('twistControls').style.display = state.shape === 'twist' ? '' : 'none';
    document.getElementById('loopControls').style.display = state.shape === 'loops' ? '' : 'none';
    document.getElementById('rerollBtn').closest('.control-block').style.display = state.shape === 'loops' ? 'none' : '';
    twistSlider.value = state.twist;               twistVal.textContent = state.twist + '%';
    Array.prototype.forEach.call(document.querySelectorAll('#loopCountGroup .segment-btn'), function(btn){
      btn.setAttribute('aria-pressed', String(parseInt(btn.getAttribute('data-count'), 10) === state.loopCount));
    });
    loopSizeSlider.value = state.loopSize;         loopSizeVal.textContent = state.loopSize + '%';
    loopPositionSlider.value = state.loopPosition; loopPositionVal.textContent = state.loopPosition + '%';
  }

  function applyShapeStyleUI(){
    var shaped = ribbonIsShaped();
    if (shaped){
      if (state.flatten){
        document.getElementById('flattenToggle').checked = false;
        applyFlattenModeUI(false);
      }
      state.stripeCount = 1;
    }
    updateShapeControlsUI();
    updateStripeUI();
    Array.prototype.forEach.call(document.querySelectorAll('#stripeCountGroup .segment-btn'), function(b){ b.disabled = shaped; });
    document.getElementById('stripeCountBlock').classList.toggle('is-locked', shaped);
    document.getElementById('flattenToggle').disabled = shaped;
    document.getElementById('flattenToggle').closest('.toggle-row').classList.toggle('is-locked', shaped);
    document.getElementById('stripeGapBlock').style.display = (!shaped && state.stripeCount > 1) ? '' : 'none';
    document.getElementById('shapeNote').style.display = shaped ? '' : 'none';
    needsRebuild = true;
  }

  Array.prototype.forEach.call(document.querySelectorAll('#shapeGroup .segment-btn'), function(btn){
    btn.addEventListener('click', function(){
      state.shape = btn.getAttribute('data-shape');
      applyShapeStyleUI();
    });
  });
  twistSlider.addEventListener('input', function(){
    state.twist = parseInt(twistSlider.value, 10);
    twistVal.textContent = state.twist + '%'; needsRebuild = true;
  });
  Array.prototype.forEach.call(document.querySelectorAll('#loopCountGroup .segment-btn'), function(btn){
    btn.addEventListener('click', function(){
      state.loopCount = parseInt(btn.getAttribute('data-count'), 10);
      updateShapeControlsUI(); needsRebuild = true;
    });
  });
  loopSizeSlider.addEventListener('input', function(){
    state.loopSize = parseInt(loopSizeSlider.value, 10);
    loopSizeVal.textContent = state.loopSize + '%'; needsRebuild = true;
  });
  loopPositionSlider.addEventListener('input', function(){
    state.loopPosition = parseInt(loopPositionSlider.value, 10);
    loopPositionVal.textContent = state.loopPosition + '%'; needsRebuild = true;
  });

  var speedSlider = document.getElementById('speedSlider');
  var speedVal = document.getElementById('speedVal');
  speedSlider.addEventListener('input', function(){
    state.speed = parseFloat(speedSlider.value);
    speedVal.textContent = state.speed.toFixed(2) + '\u00d7';
  });

  var easingSelect = document.getElementById('easingSelect');
  easingSelect.addEventListener('change', function(){
    state.easing = easingSelect.value;
  });

  updatePlayPauseUI();

  document.getElementById('resetViewBtn').addEventListener('click', resetView);
  document.getElementById('yawLeftBtn').addEventListener('click', function(){ nudgeYaw(VIEW_NUDGE_DEG); });
  document.getElementById('yawRightBtn').addEventListener('click', function(){ nudgeYaw(-VIEW_NUDGE_DEG); });
  document.getElementById('pitchUpBtn').addEventListener('click', function(){ nudgePitch(-VIEW_NUDGE_DEG); });
  document.getElementById('pitchDownBtn').addEventListener('click', function(){ nudgePitch(VIEW_NUDGE_DEG); });
  document.getElementById('panLeftBtn').addEventListener('click', function(){ nudgePan(-VIEW_PAN_PX, 0); });
  document.getElementById('panRightBtn').addEventListener('click', function(){ nudgePan(VIEW_PAN_PX, 0); });
  document.getElementById('panUpBtn').addEventListener('click', function(){ nudgePan(0, -VIEW_PAN_PX); });
  document.getElementById('panDownBtn').addEventListener('click', function(){ nudgePan(0, VIEW_PAN_PX); });
  document.getElementById('topViewBtn').addEventListener('click', snapTopView);

  zoomSlider = document.getElementById('zoomSlider');
  zoomVal = document.getElementById('zoomVal');
  zoomSlider.addEventListener('pointerdown', function(){ zoomSliderDragging = true; });
  zoomSlider.addEventListener('pointerup', function(){ zoomSliderDragging = false; });
  zoomSlider.addEventListener('input', function(){
    if (state.flatten) return;
    var pct = parseInt(zoomSlider.value, 10);
    camState.radius = zoomPercentToRadius(pct);
    zoomVal.textContent = pct + '%';
  });
  document.getElementById('hideHudBtn').addEventListener('click', function(){
    document.body.classList.add('hud-hidden');
  });
  document.getElementById('showHudBtn').addEventListener('click', function(){
    document.body.classList.remove('hud-hidden');
  });
  document.getElementById('guidesToggleBtn').addEventListener('click', function(){
    guideAutoShown = false;
    setCropGuideVisible(!cropGuideVisible);
  });
  function setSectionExpanded(btn, expand){
    btn.setAttribute('aria-expanded', String(expand));
    var target = document.getElementById(btn.getAttribute('aria-controls'));
    if (target) target.classList.toggle('open', expand);
  }
  var allSectionToggles = document.querySelectorAll('.section-toggle');
  Array.prototype.forEach.call(allSectionToggles, function(btn){
    btn.addEventListener('click', function(){
      setSectionExpanded(btn, btn.getAttribute('aria-expanded') !== 'true');
    });
  });
  document.getElementById('expandAllBtn').addEventListener('click', function(){
    Array.prototype.forEach.call(allSectionToggles, function(btn){ setSectionExpanded(btn, true); });
  });
  document.getElementById('collapseAllBtn').addEventListener('click', function(){
    Array.prototype.forEach.call(allSectionToggles, function(btn){ setSectionExpanded(btn, false); });
  });

  var formatSelect = document.getElementById('exportFormat');
  var optMp4 = formatSelect.querySelector('option[value="mp4"]');
  var optWebm = formatSelect.querySelector('option[value="webm"]');
  var optPngseq = formatSelect.querySelector('option[value="pngseq"]');
  if (!mp4Supported){
    optMp4.disabled = true;
    optMp4.textContent += ' (not supported here)';
  }
  if (!webmSupported){
    optWebm.disabled = true;
    optWebm.textContent += ' (not supported here)';
  }
  if (!jsZipReady){
    optPngseq.disabled = true;
    optPngseq.textContent += ' (not supported here)';
  }
  if (formatSelect.value === 'mp4' && !mp4Supported){
    formatSelect.value = webmSupported ? 'webm' : 'png';
  }

  formatSelect.addEventListener('change', function(){
    // Alpha mask is an MP4-only option: leaving MP4 turns it off so the
    // live view and the next export can't be left in mask colors.
    if (formatSelect.value !== 'mp4' && state.alphaMask){
      state.alphaMask = false;
      applyAlphaMask();
    }
    updateExportUI();
  });
  document.getElementById('highResToggle').addEventListener('change', updateExportUI);
  Array.prototype.forEach.call(document.querySelectorAll('#exportRatioGroup .segment-btn'), function(btn){
    btn.addEventListener('click', function(){ setExportRatio(btn.getAttribute('data-ratio')); });
  });
  // The guide's pill cycles 1:1 -> 16:9 -> 9:16 -> 1:1.
  document.getElementById('cropGuideLabel').addEventListener('click', function(){
    var order = Object.keys(EXPORT_RATIOS);
    setExportRatio(order[(order.indexOf(exportRatio) + 1) % order.length]);
  });
  document.getElementById('includeBgToggle').addEventListener('change', function(){
    if (!bgAutoToggling) bgAutoBackdrop = false; // the user took over
    updateExportUI();
  });
  document.getElementById('transparentWebmToggle').addEventListener('change', updateExportUI);

  var exportBtn_ = document.getElementById('exportBtn');
  exportBtn_.addEventListener('click', function(){
    var format = formatSelect.value;
    if (state.flatten){
      if (format === 'svg') exportFlattenSVG();
      else if (format === 'mp4' || format === 'webm') exportFlattenVideo(format);
      else exportFlattenPNG();
      return;
    }
    if (format === 'png') bgSettled().then(exportPNG);
    else if (format === 'svg') exportSVG();
    else if (format === 'pngseq') exportPNGSequence();
    else {
      // A video background has to be parked on its start frame first.
      exportStarting = true;
      exportBtn_.disabled = true;
      prepareBgForRecording().then(function(){ exportStarting = false; exportBtn_.disabled = false; exportVideo(format); });
    }
  });

  document.getElementById('copyBtn').addEventListener('click', function(){
    var format = formatSelect.value;
    if (state.flatten){
      if (format === 'svg') copyFlattenSVGMarkup();
      else copyFlattenPNG();
      return;
    }
    if (format === 'png') bgSettled().then(copyCurrentPNG);
    else if (format === 'svg') copySVGMarkup();
  });

  document.getElementById('shareBtn').addEventListener('click', function(){
    var url = buildShareURL();
    if (clipboardTextSupported){
      navigator.clipboard.writeText(url).then(function(){
        showToast('Share link copied to clipboard');
      }).catch(function(){
        window.prompt('Copy this link:', url);
      });
    } else {
      window.prompt('Copy this link:', url);
    }
  });

  // If this page was opened via a share link, `state` was already
  // overridden before any UI was built — now push those values into the
  // controls themselves (sliders default from static HTML, not from
  // `state`, so they need to be told explicitly) so what's on screen
  // matches what's actually showing in the viewport.
  if (sharedStateApplied){
    widthSlider.value = state.widthPercent; widthVal.textContent = state.widthPercent + '%';
    wavinessSlider.value = state.wavinessPercent; wavinessVal.textContent = state.wavinessPercent + '%';
    document.getElementById('stripeGapSlider').value = state.stripeGapPercent;
    document.getElementById('stripeGapVal').textContent = state.stripeGapPercent + '%';
    applyRibbonColor();
    easingSelect.value = state.easing;
    document.getElementById('shadingToggle').checked = state.shading;
    applyShading();
    glossSlider.value = state.glossiness; glossVal.textContent = state.glossiness + '%';
    applyGlossiness();
    thicknessSlider.value = state.thickness; thicknessVal.textContent = state.thickness + '%';
    needsRebuild = true;
    lightAzSlider.value = state.lightAzimuth; lightAzVal.textContent = state.lightAzimuth + '\u00b0';
    lightElSlider.value = state.lightElevation; lightElVal.textContent = state.lightElevation + '\u00b0';
    updateKeyLight();
    speedSlider.value = state.speed; speedVal.textContent = state.speed.toFixed(2) + '\u00d7';
    document.getElementById('directionToggle').checked = (state.direction === -1);
    var perspRaw = Math.round(state.perspective / PERSPECTIVE_SCALE);
    perspectiveSlider.value = perspRaw; perspectiveVal.textContent = perspRaw + '%';
    document.getElementById('flattenToggle').checked = state.flatten;
    applyFlattenModeUI(state.flatten);
    needsRebuild = true;
    showToast('Loaded shared settings');
  }

  applyShapeStyleUI();
  updateStripeUI();
  updateAlphaMaskUI();
  updateRatioUI();
  updateExportUI();
}
