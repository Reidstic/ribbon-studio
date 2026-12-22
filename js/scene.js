// ============================================================
// Three.js setup
// ============================================================
var scene, camera, orthoCamera, renderer, keyLight;
var stripeGeo = [], stripePosAttr = [], stripeNormAttr = [], stripeMesh = [], stripeStandardMat = [], stripeBasicMat = [];
// Ribbon thickness: every stripe is a real, very thin slab — a top face, a
// bottom face, and walls along both long sides and both ends. EDGE_MAX_THICKNESS
// is the slab's total thickness (world units) at Thickness = 100%; the default
// of 40% is about 0.02, a couple of pixels in a typical frame. The walls get
// their own material, tinted a little lighter and glossier than the ribbon,
// so the edge catches the light.
var EDGE_MAX_THICKNESS = 0.05;
var EDGE_LIGHTEN = 0.5;
var edgeGeo = [], edgePosAttr = [], edgeNormAttr = [], edgeMesh = [], edgeStandardMat = [], edgeBasicMat = [];
var panelEl;
var zoomSlider, zoomVal, zoomSliderDragging = false;
var elapsed = 0;
var lastFrameTime = null;
var needsRebuild = true;

// Shared by the live key light and the SVG facet-shading export, so both
// always agree on where "the light" is coming from.
function getLightDirVector(){
  var azRad = state.lightAzimuth * Math.PI / 180;
  var elRad = state.lightElevation * Math.PI / 180;
  var horiz = Math.cos(elRad);
  return new THREE.Vector3(horiz * Math.sin(azRad), Math.sin(elRad), horiz * Math.cos(azRad));
}

function updateKeyLight(){
  var dir = getLightDirVector();
  keyLight.position.copy(dir.multiplyScalar(LIGHT_DIST));
}

// The ribbon's length (LENGTH) always exactly spans the frustum's full
// width, and the frustum's height is derived from the current aspect
// ratio — so it always exactly matches whatever shape the viewport (or,
// at export time, the output canvas) currently is, with no letterboxing.
function updateOrthoFrustum(aspect){
  aspect = aspect || (window.innerWidth / window.innerHeight);
  var halfW = LENGTH / 2;
  var halfH = halfW / aspect;
  orthoCamera.left = -halfW; orthoCamera.right = halfW;
  orthoCamera.top = halfH; orthoCamera.bottom = -halfH;
  orthoCamera.updateProjectionMatrix();
}

// Tries the full-quality WebGL context first, then steps down if the
// browser refuses the requested features (a known way for context creation
// to fail on some graphics setups) rather than leaving the page dead.
// graphicsFallbackLevel records how far it had to step down: 0 = full.
var graphicsFallbackLevel = 0;
function createRenderer(){
  var attempts = [
    { antialias:true,  alpha:true, preserveDrawingBuffer:true, logarithmicDepthBuffer:true },
    { antialias:false, alpha:true, preserveDrawingBuffer:true, logarithmicDepthBuffer:true },
    { antialias:false, alpha:true, preserveDrawingBuffer:true, logarithmicDepthBuffer:false }
  ];
  var lastErr = null;
  for (var i = 0; i < attempts.length; i++){
    try {
      var r = new THREE.WebGLRenderer(attempts[i]);
      graphicsFallbackLevel = i;
      return r;
    } catch (err){ lastErr = err; }
  }
  throw lastErr;
}

// The back of the ribbon should shade exactly like the front. three.js flips the
// normal on back-facing fragments of a double-sided material, which makes the
// back catch the light as if it were a different surface. This removes that flip
// from the fragment shader (and from the tangent-space helpers that use the same
// value), so a fragment's normal is the same whichever side you see it from.
// It is written defensively: if a future three.js changes the chunk and none of
// the patterns match, the shader is left untouched and the back simply shades the
// default way.
function makeBackFaceMatchFront(material){
  material.onBeforeCompile = function(shader){
    var chunk = THREE.ShaderChunk.normal_fragment_begin;
    if (typeof chunk !== 'string') return;
    var patched = chunk
      .replace(/float\s+faceDirection\s*=\s*gl_FrontFacing[^;]*;/, 'float faceDirection = 1.0;')
      .replace(/normal\s*=\s*normal\s*\*\s*\(\s*float\s*\(\s*gl_FrontFacing\s*\)[^;]*;/, '');
    if (patched !== chunk){
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', patched);
    }
  };
  material.customProgramCacheKey = function(){ return 'ribbon-back-matches-front'; };
}

function initScene(){
  scene = new THREE.Scene();
  scene.background = new THREE.Color(effectiveBgColor());
  updateBackdropContrast();

  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 40);

  // Flatten mode's dedicated camera: fixed straight overhead, orthographic
  // (zero perspective distortion by definition), never moves or rotates.
  orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 25);
  orthoCamera.position.set(0, 10, 0);
  orthoCamera.up.set(0, 0, -1);
  orthoCamera.lookAt(0, 0, 0);
  updateOrthoFrustum();

  renderer = createRenderer();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('canvas-container').appendChild(renderer.domElement);

  var ambient = new THREE.AmbientLight(0xffffff, 0.6);
  keyLight = new THREE.DirectionalLight(0xfff3e0, 1.0);
  updateKeyLight();
  var fill = new THREE.DirectionalLight(0xe4eeff, 0.32);
  fill.position.set(-6, -1, -4);
  var rim = new THREE.DirectionalLight(0xffffff, 0.45);
  rim.position.set(-4, 5, -7);
  scene.add(ambient, keyLight, fill, rim);

  buildGeometry();

  var stripeColorDefaults = effectiveRibbonColors();
  for (var si = 0; si < 3; si++){
    stripeStandardMat[si] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stripeColorDefaults[si]),
      side: THREE.DoubleSide,
      metalness: 0.25,
      roughness: lerp(ROUGHNESS_SATIN, ROUGHNESS_GLOSSY, state.glossiness / 100)
    });
    makeBackFaceMatchFront(stripeStandardMat[si]);
    stripeBasicMat[si] = new THREE.MeshBasicMaterial({
      color: new THREE.Color(stripeColorDefaults[si]),
      side: THREE.DoubleSide
    });
    stripeMesh[si] = new THREE.Mesh(stripeGeo[si], effectiveShading() ? stripeStandardMat[si] : stripeBasicMat[si]);
    scene.add(stripeMesh[si]);

    edgeStandardMat[si] = new THREE.MeshStandardMaterial({
      color: edgeColor(stripeColorDefaults[si]),
      side: THREE.DoubleSide,
      metalness: 0.0,
      roughness: edgeRoughness(),
      emissive: edgeColor(stripeColorDefaults[si]),
      emissiveIntensity: 0.22
    });
    edgeBasicMat[si] = new THREE.MeshBasicMaterial({
      color: new THREE.Color(stripeColorDefaults[si]),
      side: THREE.DoubleSide
    });
    edgeMesh[si] = new THREE.Mesh(edgeGeo[si], effectiveShading() ? edgeStandardMat[si] : edgeBasicMat[si]);
    scene.add(edgeMesh[si]);
  }

  rebuildRibbon(0);
}
