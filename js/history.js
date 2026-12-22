// ============================================================
// Undo / redo
// ============================================================
// History is a list of snapshots of everything an edit can change: every
// setting the agent API knows (which already covers each control), the
// camera, the export format, and which background media is loaded (the
// media files themselves stay in memory while history can reach them).
// Edits are detected rather than reported: any interaction marks the state
// "possibly changed", and once things have been still for a moment (no
// pointer held, camera at rest) the state is compared with the last
// snapshot and a new step is recorded if it differs. A slider drag, a
// camera spin or a mouse-wheel zoom therefore becomes ONE step. Undo/redo
// restores through agentSet, i.e. through the real controls, so the panel
// always matches. Not recorded: play/pause, Guides, HUD, section open/closed.
var HIST_MAX = 100, HIST_QUIET_MS = 350;
var hist = { entries: [], idx: -1 };
var histPending = false, histLastActivity = 0, histHeld = false, histApplying = false, histCamRaw = '';
var HIST_SKIP = { animate: 1, highRes: 1, transparentWebm: 1 };
var HIST_LABELS = {
  shape: 'Ribbon style', twist: 'Twist', loops: 'Loops', loopSize: 'Loops', loopPosition: 'Loops', flatten: 'Flatten', alphaMask: 'Alpha mask', width: 'Ribbon width', waviness: 'Waviness', seed: 'Ribbon shape',
  stripes: 'Stripes', stripeGap: 'Stripe gap', ribbonColor: 'Ribbon color', stripe2Color: 'Stripe 2 color',
  stripe3Color: 'Stripe 3 color', backdropColor: 'Backdrop color', perspective: 'Perspective', shine: 'Shine', 
  glossiness: 'Glossiness', thickness: 'Thickness', lightAngle: 'Light', lightHeight: 'Light', speed: 'Speed', reverse: 'Direction',
  easing: 'Easing', ratio: 'Export ratio', includeBackground: 'Include backdrop',
  bgZoom: 'Background', bgX: 'Background', bgY: 'Background', bgStart: 'Background', bgShade: 'Background'
};

function historyActive(){ return !agentMode && !isRecording && !isCapturingSequence && !exportStarting; }
function historyActivity(){
  if (histApplying) return;
  histLastActivity = performance.now();
  histPending = true;
}

function takeSnapshot(){
  var g = agentGet();
  var settings = {};
  Object.keys(g.settings).forEach(function(k){ if (!HIST_SKIP[k]) settings[k] = g.settings[k]; });
  return {
    fmt: document.getElementById('exportFormat').value,
    settings: settings,
    view: g.view,
    media: bgMedia.item || null,
    auto: bgAutoBackdrop      // "Include backdrop" was switched on by adding the background
  };
}
function snapSig(sn){
  return JSON.stringify([sn.fmt, sn.settings, sn.view, sn.media ? sn.media.id : 0]);
}
// Short description of what differs between two snapshots, for the toast.
function describeChange(a, b){
  var labels = [];
  function add(l){ if (labels.indexOf(l) < 0) labels.push(l); }
  Object.keys(b.settings).forEach(function(k){
    if (JSON.stringify(a.settings[k]) !== JSON.stringify(b.settings[k])) add(HIST_LABELS[k] || k);
  });
  if ((a.media ? a.media.id : 0) !== (b.media ? b.media.id : 0)) add('Background');
  if (JSON.stringify(a.view) !== JSON.stringify(b.view)) add('Camera');
  if (a.fmt !== b.fmt) add('Export format');
  return labels.length === 0 ? 'Change' : labels.length === 1 ? labels[0] : labels.length + ' changes';
}

function updateHistoryUI(){
  var u = document.getElementById('undoBtn'), r = document.getElementById('redoBtn');
  if (!u || !r) return;
  u.disabled = !(hist.idx > 0);
  r.disabled = !(hist.idx >= 0 && hist.idx < hist.entries.length - 1);
}
function pushHistory(snap){
  hist.entries.length = hist.idx + 1;       // a new edit drops the redo tail
  hist.entries.push(snap);
  if (hist.entries.length > HIST_MAX) hist.entries.shift();
  hist.idx = hist.entries.length - 1;
  updateHistoryUI();
  pruneBgItems();
}
// Records the current state if it differs from the current step.
function commitHistory(){
  histPending = false;
  if (!hist.entries.length) return;
  var snap = takeSnapshot();
  if (snapSig(snap) !== snapSig(hist.entries[hist.idx])) pushHistory(snap);
}

function historyTick(now){
  if (!historyActive()) return;
  if (!hist.entries.length){
    if (framesRun > 3){ hist.entries.push(takeSnapshot()); hist.idx = 0; histCamRaw = camRaw(); updateHistoryUI(); }
    return;
  }
  var raw = camRaw();
  if (raw !== histCamRaw){ histCamRaw = raw; histLastActivity = now; histPending = true; }
  if (!histPending || histHeld) return;
  if (now - histLastActivity < HIST_QUIET_MS) return;
  commitHistory();
}
function camRaw(){
  var c = camState;
  return [c.theta, c.phi, c.radius, c.target.x, c.target.y, c.target.z].join('|');
}

function applySnapshot(snap){
  histApplying = true;
  try {
    var sel = document.getElementById('exportFormat');
    if (sel.value !== snap.fmt){
      sel.value = snap.fmt;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if ((bgMedia.item || null) !== (snap.media || null)) activateBgItem(snap.media || null);
    var input = {};
    Object.keys(snap.settings).forEach(function(k){ input[k] = snap.settings[k]; });
    input.view = { yaw: snap.view.yaw, pitch: snap.view.pitch, zoom: snap.view.zoom, target: snap.view.target };
    agentSet(input);
  } finally { histApplying = false; }
  bgAutoBackdrop = !!snap.auto;
  // Re-baseline on what actually landed (values round-trip through the
  // controls), so the restore itself can't register as a new edit.
  hist.entries[hist.idx] = takeSnapshot();
  histPending = false;
  histCamRaw = camRaw();
  updateBgMediaUI();
  updateHistoryUI();
}

function historyStep(dir){
  if (!historyActive()) return;
  if (histPending) commitHistory();          // undo right after an edit undoes that edit
  var target = hist.idx + dir;
  if (target < 0 || target >= hist.entries.length) return;
  var from = hist.entries[hist.idx];
  hist.idx = target;
  var to = hist.entries[target];
  applySnapshot(to);
  showToast((dir < 0 ? 'Undid · ' : 'Redid · ') + describeChange(dir < 0 ? to : from, dir < 0 ? from : to), 1800);
}

function setupHistory(){
  document.getElementById('undoBtn').addEventListener('click', function(){ historyStep(-1); });
  document.getElementById('redoBtn').addEventListener('click', function(){ historyStep(1); });
  ['input', 'change', 'click', 'keyup', 'wheel'].forEach(function(t){
    document.addEventListener(t, function(){ if (!agentMode) historyActivity(); }, true);
  });
  document.addEventListener('pointerdown', function(){ histHeld = true; }, true);
  document.addEventListener('pointerup', function(){ histHeld = false; historyActivity(); }, true);
  document.addEventListener('pointercancel', function(){ histHeld = false; }, true);
  window.addEventListener('blur', function(){ histHeld = false; });
  window.addEventListener('keydown', function(e){
    if (agentMode || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    var t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|number|search|email|url|password)$/i.test(t.type || 'text')))) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'z' && !e.shiftKey){ e.preventDefault(); historyStep(-1); }
    else if ((k === 'z' && e.shiftKey) || k === 'y'){ e.preventDefault(); historyStep(1); }
  });
}
