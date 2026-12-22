// ============================================================
// Export: PNG
// ============================================================
// Renders the exact same composition currently on screen, just scaled up
// enough that the guide's rectangle — once cut out — fills the export size
// exactly, then does that cut with a plain 2D canvas crop. No re-aiming,
// no FOV changes: it reuses whatever orientation the live loop already
// has the camera in, so there's no way for this to disagree with what's
// shown live. The only cost is rendering some pixels beyond the guide
// that get discarded, which is minor since the guide is rarely much
// smaller than the full window.
var cropCanvas = null;
function renderCroppedFrame(transparent, longEdge){
  var dims = exportDimsLong(longEdge || 2048);
  var guide = computeGuideRect();
  var vs_ = viewSize(), liveW = vs_.w, liveH = vs_.h;
  var renderScale = dims.w / guide.w;
  var renderW = Math.max(1, Math.round(liveW * renderScale));
  var renderH = Math.max(1, Math.round(liveH * renderScale));

  var prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  var prevAspect = camera.aspect;
  var prevPixelRatio = renderer.getPixelRatio();

  // The renderer normally renders at devicePixelRatio (e.g. 2x on retina
  // displays) for crisp on-screen results, but our crop coordinates below
  // are computed in plain CSS pixels. Rendering at 1x here makes the
  // canvas's actual pixel buffer match those coordinates directly — we're
  // already targeting an exact output resolution via renderScale, so the
  // extra device pixel density would just be wasted anyway.
  renderer.setPixelRatio(1);
  renderer.setSize(renderW, renderH, false);
  camera.aspect = renderW / renderH;
  camera.updateProjectionMatrix();
  applyViewOffsetShift(renderW, renderH, computeShiftFracTarget());
  // With a background image/video behind the ribbon, the ribbon renders
  // on transparency and gets composited over the media below.
  var useMedia = !transparent && bgMediaActive();
  if (transparent || useMedia){
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
  }
  renderer.render(scene, camera);

  if (!cropCanvas) cropCanvas = document.createElement('canvas');
  cropCanvas.width = dims.w;
  cropCanvas.height = dims.h;
  var ctx = cropCanvas.getContext('2d');
  ctx.clearRect(0, 0, dims.w, dims.h);
  if (useMedia) paintBackdropAndMedia(ctx, dims.w, dims.h);
  ctx.drawImage(
    renderer.domElement,
    guide.left * renderScale, guide.top * renderScale, dims.w, dims.h,
    0, 0, dims.w, dims.h
  );

  return {
    canvas: cropCanvas,
    restore: function(){
      if (transparent || useMedia) scene.background = sceneBackground();
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(prevPixelRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      renderer.render(scene, camera);
    }
  };
}

// PNG exports and clipboard copies are transparent unless the user opts
// in to the backdrop color. Read live from the toggle, same as the video
// resolution choice, so there's no extra state to keep in sync.
function pngTransparent(){
  var t = document.getElementById('includeBgToggle');
  return !(t && t.checked);
}

function exportPNG(){
  var result = renderCroppedFrame(pngTransparent());
  var dataURL = result.canvas.toDataURL('image/png');
  result.restore();

  deliverURL(dataURL, 'perfectgift-ribbon.png');
  showToast('Saved perfectgift-ribbon.png');
}
