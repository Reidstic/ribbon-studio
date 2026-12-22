// ============================================================
// Init
// ============================================================
function init(){
  panelEl = document.getElementById('panel');
  if (agentMode) document.body.classList.add('agent-mode');
  initScene();
  setupControls(renderer.domElement);
  setupKeyboardControls();
  updateCameraPosition();
  initUI();
  updateCropGuidePosition();
  setCropGuideVisible(false);
  window.addEventListener('resize', onResize);
  setupHistory();
  requestAnimationFrame(frame);
  if (agentMode) whenReady(20000).then(function(r){ if (r.ok) refreshAgentView(); });
  if (graphicsFallbackLevel > 0) showToast('Running in reduced graphics mode \u2014 your browser limited some WebGL features.', 6500);
}
