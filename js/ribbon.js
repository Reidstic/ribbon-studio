// ============================================================
// Ribbon geometry, colors and materials
// ============================================================
// The ribbon color nudged toward white (white stays white, so Alpha mask is
// unaffected).
function edgeColor(hex){
  var c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#FFFFFF'), EDGE_LIGHTEN);
  return c;
}
function edgeRoughness(){
  return Math.max(0.06, lerp(ROUGHNESS_SATIN, ROUGHNESS_GLOSSY, state.glossiness / 100) * 0.35);
}

// Builds one stripe's worth of geometry (a slab: top and bottom faces — a strip
// of N quads) and stores it at stripeGeo[index]/stripePosAttr[index]/
// stripeNormAttr[index]. Called 3 times up front: all 3 stripes always
// exist, and rebuildRibbon() below decides how many are actually visible.
function buildStripeGeometry(index){
  var g = new THREE.BufferGeometry();

  // 4 vertices per cross-section: 0 top-left, 1 top-right, 2 bottom-left,
  // 3 bottom-right. Top-face indices come first, then the bottom face, so a
  // draw range can show the top face alone when Thickness is 0.
  var positions = new Float32Array(N * 4 * 3);
  var normals = new Float32Array(N * 4 * 3);
  var uvs = new Float32Array(N * 4 * 2);
  for (var i = 0; i < N; i++){
    var u = i / (N - 1);
    for (var v = 0; v < 4; v++){
      uvs[(i*4+v)*2] = u; uvs[(i*4+v)*2+1] = v % 2;
    }
  }

  var indices = [];
  for (var s = 0; s < N - 1; s++){
    var a = s*4, b = s*4+1, c = (s+1)*4, d = (s+1)*4+1;
    indices.push(a, b, c,  b, d, c);
  }
  for (var s2 = 0; s2 < N - 1; s2++){
    var a2 = s2*4+2, b2 = s2*4+3, c2 = (s2+1)*4+2, d2 = (s2+1)*4+3;
    indices.push(a2, c2, b2,  b2, c2, d2);
  }

  var pa = new THREE.BufferAttribute(positions, 3);
  var na = new THREE.BufferAttribute(normals, 3);
  g.setAttribute('position', pa);
  g.setAttribute('normal', na);
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(indices);

  stripeGeo[index] = g;
  stripePosAttr[index] = pa;
  stripeNormAttr[index] = na;
}

// The slab's side walls and end caps for one stripe (they share the lighter,
// glossier edge material). Per cross-section: left-top, left-bottom,
// right-top, right-bottom; then 4 vertices for each end cap.
function buildEdgeGeometry(index){
  var g = new THREE.BufferGeometry();
  var positions = new Float32Array((N * 4 + 8) * 3);
  var normals = new Float32Array((N * 4 + 8) * 3);
  var indices = [];
  for (var s = 0; s < N - 1; s++){
    for (var side = 0; side < 2; side++){
      var a = s*4 + side*2, b = a + 1, c = a + 4, d = c + 1;
      indices.push(a, b, c,  b, d, c);
    }
  }
  for (var cap = 0; cap < 2; cap++){
    var B = N*4 + cap*4;
    indices.push(B, B+1, B+2,  B+1, B+3, B+2);
  }
  var pa = new THREE.BufferAttribute(positions, 3);
  var na = new THREE.BufferAttribute(normals, 3);
  g.setAttribute('position', pa);
  g.setAttribute('normal', na);
  g.setIndex(indices);
  edgeGeo[index] = g;
  edgePosAttr[index] = pa;
  edgeNormAttr[index] = na;
}

function buildGeometry(){
  for (var i = 0; i < 3; i++){ buildStripeGeometry(i); buildEdgeGeometry(i); }
}

var scratchTangents = null;
function rebuildRibbon(timePhase){
  // In Flatten mode the ribbon's width is forced to exactly fill the
  // frame (matching the fixed LENGTH×LENGTH crop) regardless of the
  // Width slider, which is disabled while this mode is active.
  var ribbonWidth = state.flatten ? (orthoCamera.top - orthoCamera.bottom) : widthFromPercent(state.widthPercent);
  var waviness = state.wavinessPercent / 100;

  var pts = new Array(N);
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
  }

  var tangents = new Array(N);
  for (var i2 = 0; i2 < N; i2++){
    var prev = pts[Math.max(i2 - 1, 0)];
    var next = pts[Math.min(i2 + 1, N - 1)];
    tangents[i2] = next.clone().sub(prev).normalize();
  }

  var upRef = new THREE.Vector3(0, 1, 0);
  if (Math.abs(upRef.dot(tangents[0])) > 0.95) upRef.set(1, 0, 0);

  // The parallel-transport frame (right/up) only depends on the overall
  // wave shape — it's identical geometry regardless of how many stripes
  // divide the width — so it's computed once here and reused for every
  // active stripe below, rather than recomputed per stripe.
  var rights = new Array(N), ups = new Array(N);
  for (var i3 = 0; i3 < N; i3++){
    var t = tangents[i3];
    var right = new THREE.Vector3().crossVectors(t, upRef);
    if (right.lengthSq() < 1e-8) right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(1,0,0));
    right.normalize();
    var up = new THREE.Vector3().crossVectors(right, t).normalize();
    rights[i3] = right;
    ups[i3] = up;
    upRef = up;
  }

  var count = state.stripeCount;
  var stripeWidth = ribbonWidth / count;
  var stripeHalfWidth = stripeWidth / 2;
  var gapWorld = stripeGapFromPercent(state.stripeGapPercent);

  for (var k = 0; k < 3; k++){
    if (k >= count){ stripeMesh[k].visible = false; edgeMesh[k].visible = false; continue; }
    stripeMesh[k].visible = true;

    // Stripes tile edge-to-edge with no gap (e.g. count=2: -0.5,+0.5 times
    // the stripe width — exactly touching); the gap term pushes each one
    // further out from center by the same proportion, so it grows
    // symmetrically as the slider increases.
    var centerSteps = k - (count - 1) / 2;
    var offset = centerSteps * stripeWidth + centerSteps * gapWorld;

    var positions = stripePosAttr[k].array;
    var normals = stripeNormAttr[k].array;

    // Total slab thickness. Flatten looks straight down through an
    // orthographic camera, so it stays a single paper-thin face.
    var thick = state.flatten ? 0 : (state.thickness / 100) * EDGE_MAX_THICKNESS;
    var h = thick * 0.5;

    for (var j = 0; j < N; j++){
      var p = pts[j], rt = rights[j], up2 = ups[j];
      var lx = p.x + rt.x*(offset-stripeHalfWidth), ly = p.y + rt.y*(offset-stripeHalfWidth), lz = p.z + rt.z*(offset-stripeHalfWidth);
      var rx = p.x + rt.x*(offset+stripeHalfWidth), ry = p.y + rt.y*(offset+stripeHalfWidth), rz = p.z + rt.z*(offset+stripeHalfWidth);
      var ux = up2.x*h, uy = up2.y*h, uz = up2.z*h;

      var base = j * 12;
      // top-left, top-right (raised by half the thickness)
      positions[base]   = lx + ux; positions[base+1] = ly + uy; positions[base+2] = lz + uz;
      positions[base+3] = rx + ux; positions[base+4] = ry + uy; positions[base+5] = rz + uz;
      // bottom-left, bottom-right (lowered)
      positions[base+6] = lx - ux; positions[base+7] = ly - uy; positions[base+8] = lz - uz;
      positions[base+9] = rx - ux; positions[base+10] = ry - uy; positions[base+11] = rz - uz;
      normals[base]   = up2.x; normals[base+1]  = up2.y; normals[base+2]  = up2.z;
      normals[base+3] = up2.x; normals[base+4]  = up2.y; normals[base+5]  = up2.z;
      normals[base+6] = -up2.x; normals[base+7]  = -up2.y; normals[base+8]  = -up2.z;
      normals[base+9] = -up2.x; normals[base+10] = -up2.y; normals[base+11] = -up2.z;
    }

    stripePosAttr[k].needsUpdate = true;
    stripeNormAttr[k].needsUpdate = true;
    // Paper-thin: draw only the top face (indices are top face first).
    stripeGeo[k].setDrawRange(0, thick > 0 ? (N - 1) * 12 : (N - 1) * 6);

    // Side walls + end caps.
    if (thick <= 0){ edgeMesh[k].visible = false; continue; }
    edgeMesh[k].visible = true;
    var ep = edgePosAttr[k].array, en = edgeNormAttr[k].array;
    for (var m = 0; m < N; m++){
      var q = pts[m], r2 = rights[m], u2 = ups[m];
      for (var sd = 0; sd < 2; sd++){
        var sg = sd === 0 ? -1 : 1;
        var wo = offset + sg*stripeHalfWidth;
        var ex = q.x + r2.x*wo, ey = q.y + r2.y*wo, ez = q.z + r2.z*wo;
        var vb = (m*4 + sd*2) * 3;
        ep[vb]   = ex + u2.x*h; ep[vb+1] = ey + u2.y*h; ep[vb+2] = ez + u2.z*h;
        ep[vb+3] = ex - u2.x*h; ep[vb+4] = ey - u2.y*h; ep[vb+5] = ez - u2.z*h;
        // Wall normals face outward, leaning slightly up (top) and down
        // (bottom) so the thin wall reads as softly rounded.
        var nx = r2.x*sg*0.7 + u2.x, ny = r2.y*sg*0.7 + u2.y, nz = r2.z*sg*0.7 + u2.z;
        var nl = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
        en[vb] = nx/nl; en[vb+1] = ny/nl; en[vb+2] = nz/nl;
        nx = r2.x*sg*0.7 - u2.x; ny = r2.y*sg*0.7 - u2.y; nz = r2.z*sg*0.7 - u2.z;
        nl = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
        en[vb+3] = nx/nl; en[vb+4] = ny/nl; en[vb+5] = nz/nl;
      }
    }
    // End caps (start of the ribbon faces backwards along the tangent, the
    // end forwards). The corners are copied from the stripe's own vertices.
    for (var cp = 0; cp < 2; cp++){
      var jj = cp === 0 ? 0 : N - 1, tg = tangents[jj], tsg = cp === 0 ? -1 : 1;
      var cb = (N*4 + cp*4) * 3, sb = jj * 12;
      // order: left-top, left-bottom, right-top, right-bottom
      var map = [0, 6, 3, 9];
      for (var cv = 0; cv < 4; cv++){
        var o = cb + cv*3, src = sb + map[cv];
        ep[o] = positions[src]; ep[o+1] = positions[src+1]; ep[o+2] = positions[src+2];
        en[o] = tg.x*tsg; en[o+1] = tg.y*tsg; en[o+2] = tg.z*tsg;
      }
    }
    edgePosAttr[k].needsUpdate = true;
    edgeNormAttr[k].needsUpdate = true;
    edgeGeo[k].computeBoundingSphere();
  }
}

function applyRibbonColor(){
  var colors = effectiveRibbonColors();
  for (var i = 0; i < 3; i++){
    var c = new THREE.Color(colors[i]);
    stripeStandardMat[i].color.copy(c);
    stripeBasicMat[i].color.copy(c);
    var ec = edgeColor(colors[i]);
    edgeStandardMat[i].color.copy(ec);
    edgeStandardMat[i].emissive.copy(ec);
    edgeBasicMat[i].color.copy(c);
  }
}
// Perceived brightness (quick luma approximation, not full WCAG relative
// luminance — accurate enough to pick the right token set, and much
// simpler than the gamma-correct version). Threshold sits slightly above
// the midpoint since the light-variant chip already has some inherent
// contrast from its own background, so it can hold up against
// medium-toned backdrops before the dark variant needs to take over.
function hexLuminance(hex){
  var h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(function(c){ return c + c; }).join('');
  var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function updateBackdropContrast(){
  document.body.classList.toggle('on-dark-bg', hexLuminance(effectiveBgColor()) < 0.55);
}
