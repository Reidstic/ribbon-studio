// ============================================================
// Ribbon path: the centerline of the ribbon and its frames
// ============================================================
// buildRibbonPath() turns the current settings into N points along the ribbon
// plus, at each point, the tangent and the "right" (width) and "up" (thickness)
// directions that rebuildRibbon() sweeps the stripe geometry along.
//
//   1. Base path: a straight line along x with the layered waves pushing it in y.
//   2. Loops (optional): a loop is added by displacing that path so it curls
//      back on itself in a circle whose plane is tilted by "Tilt", with a sideways
//      coil so the two strands clear each other.
//   3. Frames: a parallel-transport frame along the path (no sudden flips).
//   4. Roll (optional): Twist and the loops' tilt rotate the frame about the
//      tangent. Both faces of the ribbon are shaded identically (scene.js).
//
// Animation: everything here is periodic over one loop (integer cycles), so
// recorded videos repeat seamlessly. Twist's waves run along the ribbon at
// integer speeds; loops sway back and forth along it (a sine).

var TWIST_MAX = 5.0;        // radians of roll at Twist = 100% (before the organic envelope)
var LOOP_FWD = 2.2;         // how far the ribbon travels forward through one loop, in loop radii
var LOOP_SOFT = 0.12;       // fraction of a loop's span over which the curl eases in / out
var LOOP_ROLL_SOFT = 0.25;  // fraction of a loop's span over which the tilt roll eases in / out

function smooth01(t){ t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }
function wrap01(v){ return v - Math.floor(v); }

// ---- Twist ---------------------------------------------------------------
// The roll angle along the ribbon is a sum of three slow waves at unrelated
// frequencies (so it never visibly repeats along the length), scaled by a
// slowly varying envelope (so there are calm stretches and busy ones). All of it
// comes from the shape seed, so "Reroll shape" gives a new twist too.
var twistParamsCache = { seed: null, params: null };
function getTwistParams(){
  if (twistParamsCache.seed === currentSeed && twistParamsCache.params) return twistParamsCache.params;
  var rng = mulberry32((currentSeed ^ 0x9e3779b1) >>> 0);
  var baseF = [0.55, 1.2, 2.1], weights = [1, 0.55, 0.3];
  var comps = [], norm = 0;
  for (var k = 0; k < 3; k++){
    comps.push({
      f: baseF[k] * (0.85 + rng() * 0.4),
      w: weights[k],
      phase: rng() * Math.PI * 2,
      speed: (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 2))   // integer: seamless loop
    });
    norm += weights[k];
  }
  var env = { f: 0.7 + rng() * 0.6, phase: rng() * Math.PI * 2, speed: rng() < 0.5 ? -1 : 1 };
  var params = { comps: comps, norm: norm, env: env };
  twistParamsCache.seed = currentSeed;
  twistParamsCache.params = params;
  return params;
}
// tf: signed animation progress, -1..1 (timePhase / 2π); 0 when not animating.
function twistRollAt(u, tf, amount){
  var P = getTwistParams(), TAU = Math.PI * 2, s = 0;
  for (var k = 0; k < P.comps.length; k++){
    var c = P.comps[k];
    s += c.w * Math.sin(TAU * (c.f * u + c.speed * tf) + c.phase);
  }
  s /= P.norm;
  var e = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(TAU * (P.env.f * u + P.env.speed * tf) + P.env.phase));
  return amount * TWIST_MAX * e * s;
}

// ---- Loops ---------------------------------------------------------------
// A loop is a vertical-style "loop-de-loop": the ribbon curls around a circle
// with its broad face turned outward (a band, like a roller-coaster track), and
// the strand that comes back around is shifted sideways by about one ribbon width
// so it clears the strand it crosses (a gentle coil). Size is the loop's radius,
// capped so all the loops fit along the length without overlapping.
var LOOP_R_MIN = 0.45, LOOP_R_MAX = 1.5;
var LOOP_NOD = 4;          // degrees the loop's tilt nods by while animating
var LOOP_TILT_MIN = 25;    // degrees at Tilt = 0 (a perfectly flat loop looks crumpled); 90° at Tilt = 100
function loopLayout(ribbonWidth, tf){
  var count = state.loopCount;
  var rMax = Math.min(LOOP_R_MAX, 0.85 * LENGTH / (LOOP_FWD * count));
  var R = LOOP_R_MIN + (rMax - LOOP_R_MIN) * (state.loopSize / 100);
  return {
    count: count,
    R: R,
    dU: LOOP_FWD * R / LENGTH,                     // span of one loop along the ribbon, in u
    // plane of the loop: leaning over ... standing upright (+ a small nod while animating)
    tilt: Math.min(Math.PI / 2, (LOOP_TILT_MIN + (90 - LOOP_TILT_MIN) * state.loopTilt / 100 + LOOP_NOD * Math.sin(4 * Math.PI * tf)) * Math.PI / 180),
    coil: 0.6 * ribbonWidth + 0.08                 // sideways shift that keeps the two strands apart
  };
}
// Loop centers in u. They are evenly spaced; Position slides them (wrapping).
// While animating, the loops sway back and forth along the ribbon (a sine, so it
// repeats seamlessly and the loops never leave the frame) and nod slightly.
var LOOP_POS_RANGE = 0.6;  // Position 0..100 slides the loops across this much of the ribbon (so they never slide into the faded ends)
var LOOP_SWAY = 0.3;       // sway distance, in ribbon-lengths divided by the loop count
function loopCenters(count, tf){
  var centers = [], sway = (LOOP_SWAY / count) * Math.sin(2 * Math.PI * tf);
  for (var i = 0; i < count; i++){
    centers.push(wrap01(0.5 + (i - (count - 1) / 2) / count + (state.loopPosition / 100 - 0.5) * LOOP_POS_RANGE / count + sway));
  }
  return centers;
}

// ---- The path ------------------------------------------------------------
function buildRibbonPath(timePhase, ribbonWidth){
  var waviness = state.wavinessPercent / 100;
  var tf = timePhase / (Math.PI * 2);
  var twistAmt = state.flatten ? 0 : state.twist / 100;
  var loopsOn = !state.flatten && state.loopCount > 0;

  var pts = new Array(N);
  var roll = new Array(N);
  for (var i = 0; i < N; i++){
    var u = i / (N - 1);
    var x = (u - 0.5) * LENGTH;
    var y = 0, z = 0;
    for (var w = 0; w < waveParams.length; w++){
      var wp = waveParams[w];
      var layerWeight = clamp(waviness * waveParams.length - w, 0, 1);
      var amp = wp.ampBase * layerWeight * 0.9;
      y += amp * Math.sin(u * Math.PI * 2 * wp.freq + wp.phase + timePhase * wp.speed);
    }
    pts[i] = new THREE.Vector3(x, y, z);
    roll[i] = twistAmt > 0 ? twistRollAt(u, tf, twistAmt) : 0;
  }

  if (loopsOn){
    var L = loopLayout(ribbonWidth, tf);
    var centers = loopCenters(L.count, tf);
    var sinT = Math.sin(L.tilt), cosT = Math.cos(L.tilt);
    for (var j = 0; j < centers.length; j++){
      var c = centers[j];
      // Loops shrink to nothing as they approach either end of the ribbon, so
      // a travelling loop grows in at one end and melts away at the other.
      var edge = Math.min(c, 1 - c);
      var f = smooth01(edge / (0.5 * L.dU + 0.03));
      if (f <= 0.001) continue;
      var Rj = L.R * f, dUj = L.dU * f, coilJ = L.coil * f;
      var u0 = c - dUj / 2;
      var iFrom = Math.max(0, Math.ceil(u0 * (N - 1))), iTo = Math.min(N - 1, Math.floor((u0 + dUj) * (N - 1)));
      for (var i2 = iFrom; i2 <= iTo; i2++){
        var sg = (i2 / (N - 1) - u0) / dUj;                  // 0..1 through this loop
        if (sg < 0 || sg > 1) continue;
        var phi = sg * Math.PI * 2;
        var win = smooth01(sg / LOOP_SOFT) * smooth01((1 - sg) / LOOP_SOFT);
        var dxL = Rj * win * Math.sin(phi);                  // along the ribbon
        var dsL = Rj * win * (1 - Math.cos(phi));            // around the circle, in the loop's plane
        var dnL = coilJ * win * Math.sin(phi);               // across the width: the coil
        var p = pts[i2];
        p.x += dxL;
        p.y += dsL * sinT + dnL * cosT;
        p.z += dsL * cosT - dnL * sinT;
        // Roll so the ribbon's width runs across the loop's plane (a band, not a washer).
        roll[i2] += (L.tilt - Math.PI / 2) * smooth01(sg / LOOP_ROLL_SOFT) * smooth01((1 - sg) / LOOP_ROLL_SOFT) * f;
      }
    }
  }

  var tangents = new Array(N);
  for (var i3 = 0; i3 < N; i3++){
    var prev = pts[Math.max(i3 - 1, 0)];
    var next = pts[Math.min(i3 + 1, N - 1)];
    tangents[i3] = next.clone().sub(prev).normalize();
  }

  var upRef = new THREE.Vector3(0, 1, 0);
  if (Math.abs(upRef.dot(tangents[0])) > 0.95) upRef.set(1, 0, 0);

  // The parallel-transport frame (right/up) only depends on the path — it's
  // identical regardless of how many stripes divide the width — so it's computed
  // once and reused for every active stripe.
  var rights = new Array(N), ups = new Array(N);
  for (var i4 = 0; i4 < N; i4++){
    var t = tangents[i4];
    var right = new THREE.Vector3().crossVectors(t, upRef);
    if (right.lengthSq() < 1e-8) right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(1, 0, 0));
    right.normalize();
    var up = new THREE.Vector3().crossVectors(right, t).normalize();
    rights[i4] = right;
    ups[i4] = up;
    upRef = up;     // transport the UNROLLED frame so the roll never accumulates
  }

  // Roll (Twist and loop tilt): rotate right/up about the tangent.
  for (var i5 = 0; i5 < N; i5++){
    var th = roll[i5];
    if (th === 0) continue;
    var co = Math.cos(th), si = Math.sin(th);
    var r0 = rights[i5], u0v = ups[i5];
    var nr = new THREE.Vector3(r0.x * co + u0v.x * si, r0.y * co + u0v.y * si, r0.z * co + u0v.z * si);
    var nu = new THREE.Vector3(u0v.x * co - r0.x * si, u0v.y * co - r0.y * si, u0v.z * co - r0.z * si);
    rights[i5] = nr;
    ups[i5] = nu;
  }

  return { pts: pts, tangents: tangents, rights: rights, ups: ups };
}
