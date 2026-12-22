// ============================================================
// Render loop
// ============================================================
var isRecording = false;
var isCapturingSequence = false;
var exportStarting = false; // a video export is waiting for its background clip to seek

function frame(now){
  if (startupErrorShown) return; // a startup failure is on screen; stop the loop
  requestAnimationFrame(frame);
  if (framesRun === 1) appReady = true; // the first frame rendered without throwing
  framesRun++;
  // Errors raised inside the (cross-origin) three.js script reach the
  // global error handler stripped of detail, so the first frame is guarded
  // directly. After one clean frame this behaves exactly as it always did.
  try { historyTick(now); frameBody(now); }
  catch (err){
    if (appReady) throw err;
    console.error(err);
    showStartupError(err);
  }
}

function frameBody(now){
  if (isCapturingSequence || isRecording) return; // these drive their own render calls

  if (bgMedia.el) updateBgLive();

  if (lastFrameTime === null) lastFrameTime = now;
  var dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (state.animate){
    elapsed += dt * state.speed * SPEED_SCALE;
    var timePhase = computeTimePhase(elapsed / LOOP_DURATION);
    rebuildRibbon(timePhase);
  } else if (needsRebuild){
    rebuildRibbon(0);
    needsRebuild = false;
  }

  if (state.flatten){
    renderer.render(scene, orthoCamera);
    return;
  }

  if (!dragMode && !isResetting && (Math.abs(velTheta) > 0.00005 || Math.abs(velPhi) > 0.00005)){
    camState.theta += velTheta;
    camState.phi += velPhi;
    velTheta *= 0.90; velPhi *= 0.90;
  }

  updateCameraPosition();
  renderer.render(scene, camera);
}
