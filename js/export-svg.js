// ============================================================
// Export: SVG (flattened vector snapshot of the current angle)
// ============================================================
function projectToLivePixel(v3){
  var p = v3.clone().project(camera);
  var vs_ = viewSize(), liveW = vs_.w, liveH = vs_.h;
  return { x: (p.x * 0.5 + 0.5) * liveW, y: (1 - (p.y * 0.5 + 0.5)) * liveH };
}

function buildSVGMarkup(){
  var dims = exportDimsLong(2048);
  var guide = computeGuideRect();
  var cropScale = dims.w / guide.w;

  // Project using the SAME shift the live view applies — projecting from
  // the undistorted (cleared) view would crop from the wrong reference
  // point, for the same reason the raster exports had this bug: the guide
  // box is centered on the space next to the panel, not on the full
  // window, so those two are only the same when there's no panel at all.
  var prevAspect = camera.aspect;
  var svgView_ = viewSize();
  camera.aspect = svgView_.w / svgView_.h;
  camera.updateProjectionMatrix();
  applyViewOffsetShift(svgView_.w, svgView_.h, computeShiftFracTarget());
  camera.updateMatrixWorld();

  var lightDir = getLightDirVector().normalize();
  var stripeColors = effectiveRibbonColors();

  var tris = [];
  for (var s = 0; s < state.stripeCount; s++){
    var positions = stripeGeo[s].attributes.position;
    var normals = stripeGeo[s].attributes.normal;
    var index = stripeGeo[s].index.array;
    var baseColor = new THREE.Color(stripeColors[s]);

    for (var i = 0; i < index.length; i += 3){
      var ia = index[i], ib = index[i+1], ic = index[i+2];
      var pa = new THREE.Vector3().fromBufferAttribute(positions, ia);
      var pb = new THREE.Vector3().fromBufferAttribute(positions, ib);
      var pc = new THREE.Vector3().fromBufferAttribute(positions, ic);
      var na = new THREE.Vector3().fromBufferAttribute(normals, ia);
      var nb = new THREE.Vector3().fromBufferAttribute(normals, ib);
      var nc = new THREE.Vector3().fromBufferAttribute(normals, ic);
      var faceNormal = na.clone().add(nb).add(nc).normalize();

      var center = pa.clone().add(pb).add(pc).multiplyScalar(1/3);
      var viewSpace = center.clone().applyMatrix4(camera.matrixWorldInverse);

      var la = projectToLivePixel(pa), lb = projectToLivePixel(pb), lc = projectToLivePixel(pc);
      var sa = { x: (la.x - guide.left) * cropScale, y: (la.y - guide.top) * cropScale };
      var sb = { x: (lb.x - guide.left) * cropScale, y: (lb.y - guide.top) * cropScale };
      var sc = { x: (lc.x - guide.left) * cropScale, y: (lc.y - guide.top) * cropScale };

      var brightness = 1;
      if (effectiveShading()){
        var d = clamp(faceNormal.dot(lightDir), 0, 1);
        var g = state.glossiness / 100;
        var ambientFloor = lerp(0.55, 0.35, g);
        var diffuseSpread = lerp(0.45, 0.85, g);
        brightness = ambientFloor + d * diffuseSpread;
      }
      var col = baseColor.clone().multiplyScalar(brightness);
      col.r = Math.min(col.r, 1); col.g = Math.min(col.g, 1); col.b = Math.min(col.b, 1);

      tris.push({ a:sa, b:sb, c:sc, z: viewSpace.z, color: '#' + col.getHexString() });
    }
  }

  tris.sort(function(a, b){ return a.z - b.z; });

  var parts = new Array(tris.length);
  for (var k = 0; k < tris.length; k++){
    var tr = tris[k];
    var pts = tr.a.x.toFixed(1) + ',' + tr.a.y.toFixed(1) + ' ' +
              tr.b.x.toFixed(1) + ',' + tr.b.y.toFixed(1) + ' ' +
              tr.c.x.toFixed(1) + ',' + tr.c.y.toFixed(1);
    parts[k] = '<polygon points="' + pts + '" fill="' + tr.color + '" stroke="' + tr.color + '" stroke-width="0.75"/>';
  }

  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + dims.w + '" height="' + dims.h +
             '" viewBox="0 0 ' + dims.w + ' ' + dims.h + '">' + parts.join('') + '</svg>';

  camera.aspect = prevAspect;
  camera.updateProjectionMatrix();

  return svg;
}

function exportSVG(){
  var svg = buildSVGMarkup();
  deliverBlob(new Blob([svg], { type:'image/svg+xml' }), 'perfectgift-ribbon.svg');
  showToast('Saved perfectgift-ribbon.svg');
}
