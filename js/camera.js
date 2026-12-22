// ============================================================
// Camera orbit controls
// ============================================================
var camState = {
  target: new THREE.Vector3(0,0,0),
  radius: DEFAULT_RADIUS,
  theta: DEFAULT_THETA,
  phi: DEFAULT_PHI
};
if (pendingSharedCamera){
  camState.theta = pendingSharedCamera.theta;
  camState.phi = pendingSharedCamera.phi;
  camState.radius = clamp(pendingSharedCamera.radius, MIN_R, MAX_R);
  camState.target.set(pendingSharedCamera.tx, pendingSharedCamera.ty, pendingSharedCamera.tz);
}
var velTheta = 0, velPhi = 0;
var pointers = new Map();
var dragMode = null;
var pinchStartDist = null, pinchStartRadius = null, lastPanMid = null;
var isResetting = false;

function updateCameraPosition(){
  var t = camState.target, th = camState.theta, ph = camState.phi;

  // Blend FOV toward ISO_FOV as the slider goes toward 0, and pull the
  // camera back proportionally (tan(fov/2) * distance held constant) so
  // the subject's apparent size on screen doesn't change as you drag it —
  // only how flat/isometric the view reads.
  var pT = state.perspective / 100;
  var fov = lerp(ISO_FOV, BASE_FOV, pT);
  var tanBase = Math.tan(BASE_FOV * Math.PI / 360);
  var tanNow = Math.tan(fov * Math.PI / 360);
  var effectiveRadius = camState.radius * (tanBase / tanNow);

  camera.fov = fov;
  camera.near = 0.3;
  camera.far = effectiveRadius + 25; // generous headroom beyond whatever distance this needs
  camera.updateProjectionMatrix();

  var sinPh = Math.sin(ph), cosPh = Math.cos(ph);
  var sinTh = Math.sin(th), cosTh = Math.cos(th);

  camera.position.set(
    t.x + effectiveRadius * sinPh * sinTh,
    t.y + effectiveRadius * cosPh,
    t.z + effectiveRadius * sinPh * cosTh
  );

  // camera.lookAt() orients the camera using a fixed "up" reference by default.
  // When the view direction swings past vertical (crossing a pole), that fixed
  // reference becomes degenerate and the camera's roll has to snap to compensate
  // — the jump. Using this continuously-varying up vector (the tangent of the
  // orbit sphere toward decreasing phi) removes the singularity entirely, so
  // rotation stays smooth all the way over the top and back down.
  camera.up.set(-cosPh * sinTh, sinPh, -cosPh * cosTh);
  camera.lookAt(t); // ALWAYS the true, unshifted target — see applyLiveViewShift below

  applyLiveViewShift();
  syncZoomUI();
}

// Zoom is expressed as a perceptually-even 0–100% rather than raw radius:
// apparent size scales roughly with 1/radius at a fixed FOV, so mapping
// through 1/radius (rather than radius itself) makes equal steps of the
// slider feel like equal steps of zoom, instead of bunching most of the
// visible change into one end of the range. 0% = fully zoomed out
// (MAX_R), 100% = fully zoomed in (MIN_R).
function radiusToZoomPercent(r){
  var invMin = 1 / MIN_R, invMax = 1 / MAX_R;
  return clamp((1 / r - invMax) / (invMin - invMax) * 100, 0, 100);
}
function zoomPercentToRadius(p){
  var invMin = 1 / MIN_R, invMax = 1 / MAX_R;
  return 1 / (invMax + (p / 100) * (invMin - invMax));
}
// Keeps the Zoom slider/readout showing whatever the camera's radius
// actually is, regardless of how it got there — wheel, pinch, Reset view,
// or a shared link — without needing a hook at every one of those sites.
// Skipped while the slider itself is being dragged so the two don't fight
// over rounding on every frame.
function syncZoomUI(){
  if (!zoomSlider || zoomSliderDragging) return;
  var pct = Math.round(radiusToZoomPercent(camState.radius));
  if (parseInt(zoomSlider.value, 10) !== pct){
    zoomSlider.value = pct;
    zoomVal.textContent = pct + '%';
  }
}

function isMobileLayout(){
  if (agentMode) return false;
  return !!(window.matchMedia && window.matchMedia('(max-width: 760px)').matches);
}

// (EXPORT_RATIOS and exportRatio are declared up in the Constants section —
// they have to exist before a shared link is decoded at startup.)
function exportRatioValue(){ var r = EXPORT_RATIOS[exportRatio]; return r.w / r.h; }
// Pixel dimensions for the current ratio. "Long" pins the longer side
// (stills, high-res video); "short" pins the shorter side (standard
// video: 1080 -> 1080x1080, 1920x1080, 1080x1920).
function exportDimsLong(longEdge){
  var r = exportRatioValue();
  return r >= 1 ? { w: longEdge, h: Math.round(longEdge / r) } : { w: Math.round(longEdge * r), h: longEdge };
}
function exportDimsShort(shortEdge){
  var r = exportRatioValue();
  return r >= 1 ? { w: Math.round(shortEdge * r), h: shortEdge } : { w: shortEdge, h: Math.round(shortEdge / r) };
}

// Single source of truth for where the export crop sits: the largest
// rectangle of the chosen aspect ratio that fits inside the space left
// after CROP_PADDING top/bottom and — on desktop — the floating panel,
// centered in that space. The live view, the crop guide overlay, and every
// export path all derive their framing from this one calculation, so they
// can never disagree with each other.
function computeGuideRect(){
  var vs_ = viewSize(), liveW = vs_.w, liveH = vs_.h;
  var availableH = Math.max(liveH - CROP_PADDING * 2, 40);
  var availableW = liveW;
  if (!isMobileLayout() && !agentMode && panelEl){
    var rect = panelEl.getBoundingClientRect();
    if (rect.left > 0 && rect.left < liveW) availableW = rect.left;
  }
  // Side padding keeps wide frames (16:9, or 1:1 in a narrow window) from
  // running into the viewport edge or the panel. It's applied equally to
  // both sides of the free space, so the frame's center — which the live
  // view's optical shift is keyed to — doesn't move.
  var padX = isMobileLayout() ? CROP_PADDING : CROP_PADDING_X;
  var fitW = Math.max(availableW - padX * 2, 40);
  var ratio = exportRatioValue();
  var w, h;
  if (fitW / availableH > ratio){ h = availableH; w = h * ratio; }
  else { w = fitW; h = w / ratio; }
  var left = (availableW - w) / 2;
  var top = CROP_PADDING + (availableH - h) / 2;
  return { w: w, h: h, left: left, top: top, centerX: left + w / 2, centerY: top + h / 2 };
}

// Where, as a fraction of the FULL live window's width, the guide box's
// own center sits. This is resolution-independent by design — the same
// fraction gets reapplied (scaled) by every export, so they can never
// disagree with the live view about where the subject should land.
function computeShiftFracTarget(){
  var guide = computeGuideRect();
  return guide.centerX / viewSize().w;
}

// Applies a real shift-lens shift (camera.setViewOffset) at ANY given
// output resolution (viewW × viewH) — the live view calls this with its
// own liveW/liveH; every export calls it with its own (larger) render
// dimensions, using the SAME fracTarget. Because the shift is expressed
// as a proportion rather than raw pixels, this produces the exact same
// effective composition regardless of resolution — critical, since an
// earlier version of this code cleared the shift entirely before
// rendering exports and relied on cropping alone, which only happens to
// land correctly when there's no panel narrowing the guide box (e.g. on
// mobile) — with the panel present, cropping from the *undistorted* view
// crops from the wrong place, which is what caused the shifted export bug.
function applyViewOffsetShift(viewW, viewH, fracTarget){
  var EPS = 0.001;
  if (Math.abs(fracTarget - 0.5) < EPS){
    camera.clearViewOffset();
    return;
  }
  var marginFactor, offsetX, fullWidth;
  if (fracTarget < 0.5){
    marginFactor = Math.min(1 - 2 * fracTarget, 1.5);
    fullWidth = viewW * (1 + marginFactor);
    offsetX = fullWidth - viewW;
  } else {
    marginFactor = Math.min(2 * fracTarget - 1, 1.5);
    fullWidth = viewW * (1 + marginFactor);
    offsetX = 0;
  }
  camera.setViewOffset(fullWidth, viewH, offsetX, 0, viewW, viewH);
}

// Shifts the LIVE view only, using a real shift-lens technique
// (camera.setViewOffset) rather than rotating the camera off the subject.
// The camera keeps looking exactly at the true target — this only changes
// which slice of that *undistorted* projection gets displayed — so unlike
// the earlier rotation-based approach, it introduces no keystone/trapezoid
// distortion, at the cost of a small, unavoidable zoom change (the same
// trade-off a real photographer's shift lens makes).
function applyLiveViewShift(){
  if (state.flatten) return; // Flatten mode's orthoCamera never uses this
  applyViewOffsetShift(window.innerWidth, window.innerHeight, computeShiftFracTarget());
}

function dist(a, b){ return Math.hypot(a.x-b.x, a.y-b.y); }
function midpoint(a, b){ return { x:(a.x+b.x)/2, y:(a.y+b.y)/2 }; }

function doPan(dx, dy, factor){
  factor = factor || 1;
  var panSpeed = camState.radius * 0.0016 * factor;
  var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  camState.target.addScaledVector(right, -dx * panSpeed);
  camState.target.addScaledVector(up, dy * panSpeed);
}

function setupControls(canvas){
  var bgDrag = null;
  canvas.addEventListener('pointerdown', function(e){
    if (state.flatten) return;
    if (bgMedia.adjust && bgMediaActive()){
      // Adjust mode: dragging moves the background instead of the camera.
      canvas.setPointerCapture(e.pointerId);
      bgDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x:e.clientX, y:e.clientY, button:e.button });
    velTheta = 0; velPhi = 0;
    isResetting = false;
    if (pointers.size === 1){
      dragMode = (e.button === 2) ? 'pan' : 'rotate';
    } else if (pointers.size === 2){
      dragMode = 'pinch';
      var pts = Array.from(pointers.values());
      pinchStartDist = dist(pts[0], pts[1]);
      pinchStartRadius = camState.radius;
      lastPanMid = midpoint(pts[0], pts[1]);
    }
  });

  canvas.addEventListener('pointermove', function(e){
    if (bgDrag && bgDrag.id === e.pointerId){
      nudgeBgMedia(e.clientX - bgDrag.x, e.clientY - bgDrag.y);
      bgDrag.x = e.clientX; bgDrag.y = e.clientY;
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    var prev = pointers.get(e.pointerId);
    var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x:e.clientX, y:e.clientY, button:prev.button });

    if (dragMode === 'rotate' && pointers.size === 1){
      camState.theta -= dx * ROTATE_SPEED;
      camState.phi -= dy * ROTATE_SPEED;
      velTheta = -dx * ROTATE_SPEED;
      velPhi = -dy * ROTATE_SPEED;
    } else if (dragMode === 'pan' && pointers.size === 1){
      doPan(dx, dy);
    } else if (dragMode === 'pinch' && pointers.size === 2){
      var pts = Array.from(pointers.values());
      var d = dist(pts[0], pts[1]);
      if (d > 0 && pinchStartDist){
        camState.radius = clamp(pinchStartRadius * (pinchStartDist / d), MIN_R, MAX_R);
      }
      var mid = midpoint(pts[0], pts[1]);
      doPan(mid.x - lastPanMid.x, mid.y - lastPanMid.y, 0.5);
      lastPanMid = mid;
    }
  });

  function onUp(e){
    if (bgDrag && bgDrag.id === e.pointerId){ bgDrag = null; return; }
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dragMode = null;
    else if (pointers.size === 1) dragMode = 'rotate';
  }
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  canvas.addEventListener('wheel', function(e){
    if (state.flatten) return;
    e.preventDefault();
    if (bgMedia.adjust && bgMediaActive()){ zoomBgMedia(Math.exp(-e.deltaY * 0.0015)); return; }
    camState.radius = clamp(camState.radius * (1 + e.deltaY * 0.0012), MIN_R, MAX_R);
  }, { passive:false });
}

// Arrow keys rotate the view by the same fixed step as the Rotate
// buttons; holding ⌘ (or Ctrl, for non-Mac keyboards) switches them to
// pan instead, matching the Pan buttons' step. Skipped whenever a
// slider/dropdown/text field has focus, so their own native arrow-key
// behavior (e.g. nudging a slider value) still works as expected.
function setupKeyboardControls(){
  window.addEventListener('keydown', function(e){
    if (state.flatten || isRecording || isCapturingSequence) return;
    var active = document.activeElement;
    if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
    var usePan = e.metaKey || e.ctrlKey;
    switch (e.key){
      case 'ArrowLeft':
        e.preventDefault();
        if (usePan) nudgePan(-VIEW_PAN_PX, 0); else nudgeYaw(VIEW_NUDGE_DEG);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (usePan) nudgePan(VIEW_PAN_PX, 0); else nudgeYaw(-VIEW_NUDGE_DEG);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (usePan) nudgePan(0, -VIEW_PAN_PX); else nudgePitch(-VIEW_NUDGE_DEG);
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (usePan) nudgePan(0, VIEW_PAN_PX); else nudgePitch(VIEW_NUDGE_DEG);
        break;
    }
  });
}

// Returns the angle equivalent to `current` (mod 2π) that lies closest to
// `target`, so an animated reset never spins through extra full turns.
function shortestEquivalent(current, target){
  var twoPi = Math.PI * 2;
  var diff = ((current - target) % twoPi + twoPi) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  return target + diff;
}

// Animates camState toward the given target over `duration` ms, always
// starting from wherever the camera currently is (even mid-animation),
// so repeated calls chain smoothly instead of jumping. Shared by Reset
// view, the rotation nudge buttons, and the Top view snap.
function animateCameraTo(targetTheta, targetPhi, targetRadius, targetVec, duration){
  velTheta = 0; velPhi = 0;
  var start = { theta: shortestEquivalent(camState.theta, targetTheta),
                phi: shortestEquivalent(camState.phi, targetPhi),
                radius: camState.radius,
                tx: camState.target.x, ty: camState.target.y, tz: camState.target.z };
  if (prefersReducedMotion){
    camState.theta = targetTheta; camState.phi = targetPhi; camState.radius = targetRadius;
    camState.target.set(targetVec.x, targetVec.y, targetVec.z);
    return;
  }
  isResetting = true;
  var dur = duration || 450, t0 = performance.now();
  function step(now){
    if (!isResetting) return;
    var t = Math.min(1, (now - t0) / dur);
    var e = easeOutCubic(t);
    camState.theta = lerp(start.theta, targetTheta, e);
    camState.phi = lerp(start.phi, targetPhi, e);
    camState.radius = lerp(start.radius, targetRadius, e);
    camState.target.set(lerp(start.tx, targetVec.x, e), lerp(start.ty, targetVec.y, e), lerp(start.tz, targetVec.z, e));
    if (t < 1) requestAnimationFrame(step);
    else isResetting = false;
  }
  requestAnimationFrame(step);
}

function resetView(){
  animateCameraTo(DEFAULT_THETA, DEFAULT_PHI, DEFAULT_RADIUS, new THREE.Vector3(0, 0, 0));
}

// Precise nudges for when mouse-drag isn't fine-grained enough — each tap
// rotates by a fixed, repeatable amount rather than however far a drag
// happened to travel.
var VIEW_NUDGE_DEG = 15;
function nudgeYaw(deltaDeg){
  var rad = deltaDeg * Math.PI / 180;
  animateCameraTo(camState.theta + rad, camState.phi, camState.radius, camState.target.clone(), 280);
}
function nudgePitch(deltaDeg){
  var rad = deltaDeg * Math.PI / 180;
  animateCameraTo(camState.theta, camState.phi + rad, camState.radius, camState.target.clone(), 280);
}
// Straight overhead (phi = 0) is fiddly to land exactly by hand — this
// snaps to it precisely, and also squares theta to TOP_VIEW_THETA so the
// ribbon reliably lands upright (screen-vertical) rather than at whatever
// diagonal angle was last dialed in.
function snapTopView(){
  animateCameraTo(TOP_VIEW_THETA, 0, camState.radius, camState.target.clone(), 450);
}

// Precise pan nudges to match the rotation nudges above — each tap moves
// the look-at target by a fixed, repeatable "as if you dragged this many
// pixels" amount, using the exact same right/up vectors and radius-scaled
// speed as the live right-drag pan (doPan), just animated instead of
// applied instantly, and through the same target set() -> lerp used by
// every other nudge/reset so it can never disagree with an in-flight
// rotation animation.
var VIEW_PAN_PX = 30;
function nudgePan(dxPx, dyPx){
  var panSpeed = camState.radius * 0.0016;
  var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  var newTarget = camState.target.clone()
    .addScaledVector(right, -dxPx * panSpeed)
    .addScaledVector(up, dyPx * panSpeed);
  animateCameraTo(camState.theta, camState.phi, camState.radius, newTarget, 280);
}
