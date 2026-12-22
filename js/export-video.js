// ============================================================
// Export: Video
// ============================================================
var canRecordAtAll = !!(window.MediaRecorder) && typeof HTMLCanvasElement.prototype.captureStream === 'function';
var mp4Supported = canRecordAtAll && MediaRecorder.isTypeSupported('video/mp4;codecs=avc1');
var webmSupported = canRecordAtAll && (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') || MediaRecorder.isTypeSupported('video/webm'));

// Only PNG (as real image data) and SVG (as copyable markup) can go on the
// system clipboard from a browser — video and zipped files have no
// supported clipboard MIME type in any current browser.
var clipboardImageSupported = !!(navigator.clipboard && window.ClipboardItem && navigator.clipboard.write);
var clipboardTextSupported = !!(navigator.clipboard && navigator.clipboard.writeText);

function copyCurrentPNG(){
  if (!clipboardImageSupported) return;
  var result = renderCroppedFrame(pngTransparent());

  var blobPromise = new Promise(function(resolve, reject){
    result.canvas.toBlob(function(blob){
      result.restore();
      if (blob) resolve(blob); else reject(new Error('toBlob returned null'));
    }, 'image/png');
  });

  navigator.clipboard.write([ new ClipboardItem({ 'image/png': blobPromise }) ]).then(function(){
    showToast('Copied PNG to clipboard');
  }).catch(function(){
    showToast('Couldn\u2019t copy \u2014 try Save PNG instead');
  });
}

function copySVGMarkup(){
  if (!clipboardTextSupported) return;
  var svg = buildSVGMarkup();
  navigator.clipboard.writeText(svg).then(function(){
    showToast('Copied SVG markup to clipboard');
  }).catch(function(){
    showToast('Couldn\u2019t copy \u2014 try Save SVG instead');
  });
}
