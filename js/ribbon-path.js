// ============================================================
// Ribbon path: the centerline of the ribbon and its frames
// ============================================================
// buildRibbonPath() turns the current settings into N points along the ribbon
// plus, at each point, the tangent and the "right" (width) and "up" (thickness)
// directions that rebuildRibbon() sweeps the stripe geometry along.
//
// The ribbon has three styles, and exactly one is active (state.shape):
//
//   waves  A straight band pushed around by layered waves. The animation is the
//          waves travelling along it (the original look).
//   twist  A gently curved, still band that twists about its own length in an
//          organic, non-repeating way. The animation spins the ribbon about its
//          length while the amount of twist breathes in and out.
//   loops  A flat, straight band with 1-3 loop-de-loops, like a Hot Wheels track:
//          the width never rolls or flips and the strands never touch (each loop
//          steps sideways by more than a ribbon width). The animation bounces the
//          loops: they squash down and spring back.
//
// Both faces of the ribbon are shaded identically (see scene.js).
// Everything here is periodic over one loop of timePhase (0..2π), so recorded
// videos repeat seamlessly.

var TWIST_MAX = 5.0;            // radians of roll at Twist = 100% (before the organic envelope)
var TWIST_BREATH = 0.3;         // how much the twist amount swells and relaxes while animating (±30%)
var TWIST_BASE_WAVINESS = 0.3;  // the fixed, still curve a twisted ribbon rides on

var LOOP_FWD = 1.6;             // how far the ribbon travels forward through one loop, in loop radii
var LOOP_SOFT = 0.1;            // fraction of a loop's span over which the curl eases in / out
var LOOP_R_MAX = 1.5;           // largest loop radius (one loop, Size = 100)
var LOOP_FIT = 2.4;             // radius cap for n loops is LOOP_FIT / n, so they all fit along the ribbon
var LOOP_SIZE_MIN = 0.35;       // Size = 0 gives this fraction of the largest radius
var LOOP_GAP = 1.5;             // sideways step of a loop, in ribbon widths (must stay above ~1.4 so the strands clear each other)
var LOOP_SQUASH = 0.3;          // how far a bouncing loop squashes down (30%)
var LOOP_EDGE = 0.04;           // loops keep this far (in u) from either end of the ribbon

var SIDE_AXIS = new THREE.Vector3(0, 0, 1);
function smooth01(t){ t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }

// The shape the ribbon is currently drawn in. Flatten fill is only available with waves.
function activeShape(){ return state.flatten ? 'waves' : state.shape; }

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
    comps.push({ f: baseF[k] * (0.85 + rng() * 0.4), w: weights[k], phase: rng() * Math.PI * 2 });
    norm += weights[k];
  }
  var env = { f: 0.7 + rng() * 0.6, phase: rng() * Math.PI * 2 };
  var params = { comps: comps, norm: norm, env: env };
  twistParamsCache.seed = currentSeed;
  twistParamsCache.params = params;
  return params;
}
// Organic twist profile at u, in radians for a twist amount of 1.
function twistProfileAt(u){
  var P = getTwistParams(), TAU = Math.PI * 2, s = 0;
  for (var k = 0; k < P.comps.length; k++){
    var c = P.comps[k];
    s += c.w * Math.sin(TAU * c.f * u + c.phase);
  }
  s /= P.norm;
  var e = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(TAU * P.env.f * u + P.env.phase));
  return TWIST_MAX * e * s;
}

// ---- Loops ---------------------------------------------------------------
// Each loop is a circle in the vertical plane along the ribbon (forward + up),
// so the band's width stays across the loop and never rolls. Going round, the
// ribbon also drifts sideways by LOOP_GAP ribbon widths (like the coil of a
// spring), so the strand that comes back round passes beside the strand it
// crosses, not through it. Successive loops drift in opposite directions, so the
// ribbon zig-zags and never wanders far off its line; the whole track is centered.
function loopLayout(ribbonWidth){
  var count = state.loopCount;
  var rCap = Math.min(LOOP_R_MAX, LOOP_FIT / count);
  var R = rCap * (LOOP_SIZE_MIN + (1 - LOOP_SIZE_MIN) * state.loopSize / 100);
  var dU = LOOP_FWD * R / LENGTH;                    // span of one loop along the ribbon, in u
  // Loops sit in equal slots along the ribbon. Position slides them all together
  // between the two extremes that keep every loop (and its run-out) on the ribbon.
  var shiftMin = LOOP_EDGE + dU / 2 - 0.5 / count;
  var shiftMax = (1 - LOOP_EDGE) - dU / 2 - (count - 0.5) / count;
  var shift = shiftMin > shiftMax ? (shiftMin + shiftMax) / 2 : lerp(shiftMin, shiftMax, state.loopPosition / 100);
  var centers = [];
  for (var i = 0; i < count; i++) centers.push((i + 0.5) / count + shift);
  return { count: count, R: R, centers: centers, step: LOOP_GAP * ribbonWidth + 0.05 };
}
// Bounce: a loop squashes down and springs back. |cos| has a sharp low point,
// like a ball hitting the floor. Loops alternate between one and two bounces per
// half-turn so they don't all move in lockstep; both repeat exactly each cycle.
function loopBounce(index, timePhase){
  var rate = (index % 2) ? 2 : 1;
  return 1 - LOOP_SQUASH * (1 - Math.abs(Math.cos(rate * timePhase)));
}

// ---- The path ------------------------------------------------------------
function buildRibbonPath(timePhase, ribbonWidth){
  var shape = activeShape();
  var TAU = Math.PI * 2;

  // Waves: layered, travelling. Twist: a still, gentle curve. Loops: dead flat.
  var waviness = shape === 'waves' ? state.wavinessPercent / 100 : (shape === 'twist' ? TWIST_BASE_WAVINESS : 0);
  var wavePhase = shape === 'waves' ? timePhase : 0;

  var twistAmt = shape === 'twist' ? state.twist / 100 : 0;
  // Spin the ribbon about its length (one turn per loop) while the twist swells and relaxes.
  var spin = shape === 'twist' ? timePhase : 0;
  var breathe = 1 + TWIST_BREATH * Math.sin(timePhase);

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
      y += amp * Math.sin(u * TAU * wp.freq + wp.phase + wavePhase * wp.speed);
    }
    pts[i] = new THREE.Vector3(x, y, z);
    roll[i] = shape === 'twist' ? twistAmt * breathe * twistProfileAt(u) + spin : 0;
  }

  if (shape === 'loops'){
    var L = loopLayout(ribbonWidth);
    // Sideways drift: loop j adds +step or -step (alternating); start half-way back so the track is centered.
    var net = (L.count % 2) ? L.step : 0;
    for (var i6 = 0; i6 < N; i6++) pts[i6].z -= net / 2;
    for (var j = 0; j < L.count; j++){
      var Rj = L.R * loopBounce(j, timePhase);
      var dUj = LOOP_FWD * Rj / LENGTH;
      var u0 = L.centers[j] - dUj / 2, u1 = u0 + dUj;
      var stepJ = (j % 2 ? -1 : 1) * L.step;
      for (var i2 = 0; i2 < N; i2++){
        var uu = i2 / (N - 1), p = pts[i2];
        if (uu < u0) continue;
        if (uu > u1){ p.z += stepJ; continue; }               // after the loop: the drift is done
        var sg = (uu - u0) / dUj;                              // 0..1 through the loop
        var phi = sg * TAU;
        var win = smooth01(sg / LOOP_SOFT) * smooth01((1 - sg) / LOOP_SOFT);
        p.x += Rj * win * Math.sin(phi);                       // along the ribbon
        p.y += Rj * win * (1 - Math.cos(phi));                 // up and round
        p.z += stepJ * smooth01(sg);                           // drifting sideways as it goes round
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
    var right;
    if (shape === 'loops'){
      // Hot Wheels track: the width always runs exactly sideways (z), so the band stays
      // level however it climbs and curls — it never rolls or tilts.
      right = SIDE_AXIS.clone();
    } else {
      right = new THREE.Vector3().crossVectors(t, upRef);
      if (right.lengthSq() < 1e-8) right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(1, 0, 0));
      right.normalize();
    }
    var up = new THREE.Vector3().crossVectors(right, t).normalize();
    rights[i4] = right;
    ups[i4] = up;
    upRef = up;     // transport the UNROLLED frame so the roll never accumulates
  }

  // Twist: rotate right/up about the tangent.
  if (shape === 'twist'){
    for (var i5 = 0; i5 < N; i5++){
      var th = roll[i5];
      var co = Math.cos(th), si = Math.sin(th);
      var r0 = rights[i5], u0v = ups[i5];
      rights[i5] = new THREE.Vector3(r0.x * co + u0v.x * si, r0.y * co + u0v.y * si, r0.z * co + u0v.z * si);
      ups[i5]    = new THREE.Vector3(u0v.x * co - r0.x * si, u0v.y * co - r0.y * si, u0v.z * co - r0.z * si);
    }
  }

  return { pts: pts, tangents: tangents, rights: rights, ups: ups };
}
