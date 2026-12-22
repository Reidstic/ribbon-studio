import sys, base64, json
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev, new_page


# Stub tweaks: a real Scene object, and a renderer that leaves transparency
# wherever scene.background is null (a small opaque "ribbon" block remains).
H.STUB = H.STUB.replace("if (k==='DoubleSide') return 2;", """if (k==='DoubleSide') return 2;
    if (k==='Scene') return function(){ this.background=null; this.add=function(){}; };""").replace(
"""      ctx.fillStyle='#8613BF'; ctx.fillRect(0,0,c.width,c.height);""",
"""      ctx.clearRect(0,0,c.width,c.height);
      ctx.fillStyle='#8613BF';
      if (scene && scene.background === null) ctx.fillRect(c.width*0.4,c.height*0.4,c.width*0.2,c.height*0.2);
      else ctx.fillRect(0,0,c.width,c.height);""")

VIDEO_B64 = base64.b64encode(open(os.path.join(HERE, 'fixtures', 'clip.webm'),'rb').read()).decode()

IMG_JS = """(function(){
  var c=document.createElement('canvas'); c.width=400; c.height=200; var x=c.getContext('2d');
  ['#ff0000','#00ff00','#0000ff','#ffff00'].forEach(function(col,i){ x.fillStyle=col; x.fillRect(i*100,0,100,200); });
  return c.toDataURL('image/png'); })()"""

PIX_JS = """async (a)=>{ var b=a.b64, m=a.mime, pts=a.pts;
  var img=new Image(); img.src='data:'+m+';base64,'+b; await img.decode();
  var c=document.createElement('canvas'); c.width=img.naturalWidth; c.height=img.naturalHeight; var x=c.getContext('2d'); x.drawImage(img,0,0);
  return pts.map(function(p){ return Array.prototype.slice.call(x.getImageData(p[0],p[1],1,1).data); }); }"""

def png_pixels(pg, opts, pts):
    out = ev(pg, "window.RibbonStudio.export(%s)" % json.dumps(opts))
    rd = ev(pg, "window.RibbonStudio.readExport({offset:0,length:30000000})")
    # readExport may chunk; accumulate
    b64 = rd['base64']; off = rd['length']
    while not rd['done']:
        rd = ev(pg, "window.RibbonStudio.readExport({offset:%d,length:30000000})" % off)
        b64 += rd['base64']; off += rd['length']
    return out, pg.evaluate(PIX_JS, {'b64': b64, 'mime': out['mime'], 'pts': pts})

def near(px, rgb, tol=40):
    return all(abs(px[i] - rgb[i]) <= tol for i in range(3)) and px[3] > 200


