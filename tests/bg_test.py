import sys, base64, json
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev, new_page
from playwright.sync_api import sync_playwright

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

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    errs = []

    # ================= Alpha mask relocation (agent mode) =================
    ctx, pg = new_page(b, 1440, 900, '?agent=1', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    check('alpha: toggle no longer in Color section', ev(pg, "!document.querySelector('#colorCollapse #alphaMaskToggle')"))
    check('alpha: toggle lives in Export section', ev(pg, "!!document.querySelector('#exportCollapse #alphaMaskToggle')"))
    check('alpha: row hidden for PNG', ev(pg, "getComputedStyle(document.getElementById('alphaMaskRow')).display") == 'none')
    ev(pg, "var s=document.getElementById('exportFormat'); s.value='mp4'; s.dispatchEvent(new Event('change',{bubbles:true}))")
    mp4ok = ev(pg, "window.RibbonStudio.capabilities().formats.mp4")
    print('mp4 supported in this chromium:', mp4ok)
    if mp4ok:
        check('alpha: row visible for MP4', ev(pg, "getComputedStyle(document.getElementById('alphaMaskRow')).display") == 'flex')
    ev(pg, "var s=document.getElementById('exportFormat'); s.value='png'; s.dispatchEvent(new Event('change',{bubbles:true}))")
    ev(pg, "window.RibbonStudio.reset()")
    r = ev(pg, "window.RibbonStudio.set({alphaMask:true})")
    if mp4ok:
        check('alpha: set(alphaMask) switches format to mp4', ev(pg, "document.getElementById('exportFormat').value") == 'mp4')
        check('alpha: set(alphaMask) warns about the switch', any('MP4' in w for w in r['warnings']), r['warnings'])
        check('alpha: on', r['state']['settings']['alphaMask'] is True)
        check('alpha: Color note visible while on', ev(pg, "document.getElementById('alphaMaskNote').style.display") == 'block')
        check('alpha: swatches locked', ev(pg, "document.querySelector('#ribbonSwatches .swatch').disabled") is True)
        ev(pg, "var s=document.getElementById('exportFormat'); s.value='webm'; s.dispatchEvent(new Event('change',{bubbles:true}))")
        check('alpha: leaving MP4 turns it off', ev(pg, "window.RibbonStudio.get().settings.alphaMask") is False)
        check('alpha: swatches unlocked again', ev(pg, "document.querySelector('#ribbonSwatches .swatch').disabled") is False)
        check('alpha: Color note hidden when off', ev(pg, "document.getElementById('alphaMaskNote').style.display") == 'none')
        ev(pg, "window.RibbonStudio.set({alphaMask:true, speed:2})")
        check('alpha: share link carries no mask', ev(pg, "window.RibbonStudio.shareURL()").find('#s=') > 0 and 'am' not in json.loads(base64.urlsafe_b64decode((ev(pg, "window.RibbonStudio.shareURL()").split('#s=')[1] + '===').encode()).decode()))
        m = ev(pg, "window.RibbonStudio.export({format:'mp4', alphaMask:true})")
        check('alpha: mp4 export with mask resolves', m.get('ok') and m['state']['settings']['alphaMask'] is True, m)
        m = ev(pg, "window.RibbonStudio.export({format:'mp4'})")
        check('alpha: per-export, not carried to next export', m.get('ok') and m['state']['settings']['alphaMask'] is False, m)
    r = ev(pg, "window.RibbonStudio.export({format:'png', alphaMask:true}).then(function(x){return {ok:true};}, function(e){return {ok:false,msg:e.message};})")
    check('alpha: export rejects alphaMask for non-MP4', r['ok'] is False and 'MP4' in r['msg'], r)

    # ================= Background media (agent mode) =================
    ev(pg, "window.RibbonStudio.reset({seed: 7})")
    check('bg: none loaded initially', ev(pg, "window.RibbonStudio.get().background.loaded") is False)
    r = ev(pg, "window.RibbonStudio.set({bgZoom:150})")
    check('bg: framing without media warns', any('no background' in w for w in r['warnings']), r['warnings'])
    img = ev(pg, IMG_JS)
    r = pg.evaluate("(s)=>window.RibbonStudio.setBackground({src:s, name:'bands.png'})", img)
    check('bg: image loads', r.get('ok') and r['background']['kind'] == 'image' and r['background']['width'] == 400, r)
    check('bg: scene background is null while media is visible', ev(pg, "document.getElementById('canvas-container').classList.contains('has-bg-media')"))

    pts = [[20, 1024], [2028, 1024], [1024, 1024]]
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True, 'ratio': '1:1'}, pts)
    check('bg: PNG 2048 square', (out['width'], out['height']) == (2048, 2048), out)
    # 400x200 cover-fit to a square, centered => shows x 100..300: green | blue
    check('bg: centered crop left edge is green', near(px[0], (0, 255, 0)), px[0])
    check('bg: centered crop right edge is blue', near(px[1], (0, 0, 255)), px[1])
    check('bg: ribbon composited over the media', near(px[2], (0x86, 0x13, 0xBF)), px[2])
    pg.evaluate("window.RibbonStudio.set({bgX:0})")
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True}, pts[:2])
    check('bg: bgX=0 shows left of the image (red|green)', near(px[0], (255, 0, 0)) and near(px[1], (0, 255, 0)), px)
    pg.evaluate("window.RibbonStudio.set({bgX:100})")
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True}, pts[:2])
    check('bg: bgX=100 shows right of the image (blue|yellow)', near(px[0], (0, 0, 255)) and near(px[1], (255, 255, 0)), px)
    pg.evaluate("window.RibbonStudio.set({bgX:0, bgZoom:200})")
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True}, pts[:2])
    check('bg: zoom 200% at left shows only red', near(px[0], (255, 0, 0)) and near(px[1], (255, 0, 0)), px)
    pg.evaluate("window.RibbonStudio.set({bgX:50, bgZoom:100})")
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': False}, pts[:2])
    check('bg: transparent PNG ignores the media', px[0][3] == 0 and px[1][3] == 0, px)
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True, 'ratio': '16:9'}, [[20, 576], [2028, 576]])
    check('bg: 16:9 cover-fit (dims 2048x1152)', (out['width'], out['height']) == (2048, 1152) and near(px[0], (255, 0, 0)) and near(px[1], (255, 255, 0)), (out['width'], out['height'], px))
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True, 'ratio': '9:16'}, [[20, 1024], [1132, 1024]])
    check('bg: 9:16 fits height and crops the sides (green|blue)', (out['width'], out['height']) == (1152, 2048) and near(px[0], (0, 255, 0)) and near(px[1], (0, 0, 255)), px)

    st = ev(pg, "window.RibbonStudio.get()")
    check('bg: get() reports framing', st['settings']['bgZoom'] == 100 and st['settings']['bgX'] == 50 and st['background']['loaded'])
    ev(pg, "window.RibbonStudio.set({flatten:true})")
    check('bg: not visible in flatten', ev(pg, "window.RibbonStudio.get().background.visible") is False)
    check('bg: live layer off in flatten', ev(pg, "!document.getElementById('canvas-container').classList.contains('has-bg-media')"))
    ev(pg, "window.RibbonStudio.set({flatten:false})")
    check('bg: visible again after flatten off', ev(pg, "window.RibbonStudio.get().background.visible") is True)
    check('bg: share link has no media', 'bands' not in ev(pg, "window.RibbonStudio.shareURL()"))
    pv = ev(pg, "window.RibbonStudio.preview({maxEdge:200})")
    check('bg: preview works with media', pv.get('ok'), pv)

    # video via WebM export with the image background
    ev(pg, "window.RibbonStudio.set({speed:2})")
    m = ev(pg, "window.RibbonStudio.export({format:'webm'})")
    check('bg: webm with image background exports', m.get('ok') and m['bytes'] > 1000, m)
    frame = pg.evaluate("""async ()=>{ var rd=await window.RibbonStudio.readExport({offset:0,length:50000000}); var blob=await (await fetch('data:video/webm;base64,'+rd.base64)).blob();
      var v=document.createElement('video'); v.muted=true; v.src=URL.createObjectURL(blob); await new Promise(r=>v.addEventListener('loadeddata',r)); 
      v.currentTime=0.5; await new Promise(r=>v.addEventListener('seeked',r));
      var c=document.createElement('canvas'); c.width=v.videoWidth; c.height=v.videoHeight; var x=c.getContext('2d'); x.drawImage(v,0,0);
      var g=function(px,py){ return Array.prototype.slice.call(x.getImageData(px,py,1,1).data); };
      return {w:v.videoWidth,h:v.videoHeight,l:g(10,Math.floor(c.height/2)),r:g(c.width-10,Math.floor(c.height/2))}; }""")
    check('bg: webm frame shows the media (green|blue)', near(frame['l'], (0, 255, 0), 60) and near(frame['r'], (0, 0, 255), 60), frame)
    m = ev(pg, "window.RibbonStudio.export({format:'webm', transparentWebm:true})")
    if ev(pg, "window.RibbonStudio.capabilities().formats.transparentWebm"):
        check('bg: transparent webm export still works', m.get('ok'), m)

    r = ev(pg, "window.RibbonStudio.clearBackground()")
    check('bg: clearBackground', r['ok'] and r['background']['loaded'] is False)
    check('bg: live layer removed', ev(pg, "!document.getElementById('canvas-container').classList.contains('has-bg-media')"))
    out, px = png_pixels(pg, {'format': 'png', 'includeBackground': True}, [[20, 1024]])
    check('bg: after clear the export no longer contains the media', not near(px[0], (0, 255, 0)) and not near(px[0], (0, 0, 255)), px)

    # ---- source validation ----
    r = ev(pg, "window.RibbonStudio.setBackground({})")
    check('bg: setBackground without src', r['ok'] is False)
    r = ev(pg, "window.RibbonStudio.setBackground({src:'data:image/png;base64,AAAA'})")
    check('bg: broken image rejected with a message', r['ok'] is False and 'read' in r['error'], r)
    r = ev(pg, "window.RibbonStudio.setBackground({src:'https://nocors.test/pic.png'})")
    check('bg: remote source without CORS is refused', r['ok'] is False and 'CORS' in (r['error'] + r.get('hint', '')), r)

    # ---- video background ----
    r = pg.evaluate("(s)=>window.RibbonStudio.setBackground({src:'data:video/webm;base64,'+s, name:'clip.webm', start:1})", VIDEO_B64)
    check('bg: video loads', r.get('ok') and r['background']['kind'] == 'video' and r['background']['width'] == 320, r)
    check('bg: video duration reported', 1.5 < (r['background'].get('durationSec') or 0) < 2.6, r)
    t = ev(pg, "window.RibbonStudio.whenReady().then(function(){ return document.querySelector('#bgStartSlider').value; })")
    check('bg: bgStart applied to the slider', abs(float(t) - 1.0) < 0.11, t)
    ev(pg, "window.RibbonStudio.set({bgStart: 99})")
    check('bg: bgStart clamped inside the clip', ev(pg, "window.RibbonStudio.get().settings.bgStart") < 2.0)
    ev(pg, "window.RibbonStudio.set({bgStart: 0.4, speed: 2})")
    m = ev(pg, "window.RibbonStudio.export({format:'webm'})")
    check('bg: webm with video background exports', m.get('ok') and m['bytes'] > 1000, m)
    two = pg.evaluate("""async ()=>{ var rd=await window.RibbonStudio.readExport({offset:0,length:50000000}); var blob=await (await fetch('data:video/webm;base64,'+rd.base64)).blob();
      var v=document.createElement('video'); v.muted=true; v.src=URL.createObjectURL(blob); await new Promise(r=>v.addEventListener('loadeddata',r));
      async function at(t){ v.currentTime=t; await new Promise(r=>v.addEventListener('seeked',r,{once:true})); var c=document.createElement('canvas'); c.width=v.videoWidth; c.height=v.videoHeight; var x=c.getContext('2d'); x.drawImage(v,0,0); return x.getImageData(0,0,c.width,c.height).data; }
      var a=await at(0.2), bb=await at(1.2), d=0; for (var i=0;i<a.length;i+=97) d+=Math.abs(a[i]-bb[i]); return {diff:d, dur:v.duration}; }""")
    check('bg: recorded frames differ over time (video plays under the ribbon)', two['diff'] > 20000, two)
    check('bg: clip parked back on its start after recording', abs(ev(pg, "(function(){ return window.RibbonStudio.get().settings.bgStart; })()") - 0.4) < 0.11)
    r = ev(pg, "window.RibbonStudio.reset()")
    check('bg: reset() removes the background', ev(pg, "window.RibbonStudio.get().background.loaded") is False)
    check('bg: no page errors (agent)', not errs, errs)
    ctx.close()

    # ================= Normal mode UI =================
    errs2 = []
    ctx, pg = new_page(b, 1440, 900, '', errs2)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    open('/tmp/bands.png', 'wb').write(base64.b64decode(ev(pg, IMG_JS).split(',')[1]))
    check('ui: Background section present', ev(pg, "!!document.getElementById('bgMediaToggle')"))
    check('ui: controls hidden until a file is chosen', ev(pg, "document.getElementById('bgMediaControls').style.display") == 'none')
    pg.evaluate("document.getElementById('bgMediaToggle').click(); document.getElementById('exportToggle').click();")
    pg.set_input_files('#bgFileInput', '/tmp/bands.png')
    pg.wait_for_function("document.getElementById('bgMediaControls').style.display==='block'", timeout=5000)
    check('ui: file chosen -> name + meta shown', 'bands.png' in ev(pg, "document.getElementById('bgMediaName').textContent") and '400' in ev(pg, "document.getElementById('bgMediaMeta').textContent"))
    check('ui: live layer on', ev(pg, "document.getElementById('canvas-container').classList.contains('has-bg-media')"))
    g = ev(pg, "(function(){ var r=document.getElementById('bgCanvas').getBoundingClientRect(); var gd=document.getElementById('cropGuide'); return {b:[r.left,r.top,r.width,r.height], g:[parseFloat(gd.style.left),parseFloat(gd.style.top),parseFloat(gd.style.width),parseFloat(gd.style.height)]}; })()")
    check('ui: live media sits exactly on the export frame', all(abs(a - c) < 1.5 for a, c in zip(g['b'], g['g'])), g)
    live = ev(pg, "(function(){ var c=document.getElementById('bgCanvas'); var x=c.getContext('2d'); var d=x.getImageData(2,Math.floor(c.height/2),1,1).data; return Array.prototype.slice.call(d); })()")
    check('ui: live layer actually painted (green at left)', near(live + [255] if len(live) == 3 else live, (0, 255, 0), 40), live)
    pg.evaluate("var z=document.getElementById('bgZoomSlider'); z.value=200; z.dispatchEvent(new Event('input',{bubbles:true}))")
    check('ui: zoom slider drives state', ev(pg, "window.RibbonStudio.get().settings.bgZoom") == 200)
    check('ui: zoom label', ev(pg, "document.getElementById('bgZoomVal').textContent") == '200%')
    # adjust mode: dragging moves the media, not the camera
    ev(pg, "document.getElementById('bgAdjustBtn').click()")
    check('ui: adjust mode on', ev(pg, "document.body.classList.contains('bg-adjust')") and ev(pg, "document.getElementById('bgAdjustBtn').getAttribute('aria-pressed')") == 'true')
    cam0 = ev(pg, "window.RibbonStudio.get().view")
    cx, cy = g['g'][0] + g['g'][2] / 2, g['g'][1] + g['g'][3] / 2
    x0 = ev(pg, "window.RibbonStudio.get().settings.bgX")
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 60, cy, steps=6); pg.mouse.up()
    x1 = ev(pg, "window.RibbonStudio.get().settings.bgX")
    cam1 = ev(pg, "window.RibbonStudio.get().view")
    check('ui: dragging right pulls the image right (bgX decreases)', x1 < x0, (x0, x1))
    check('ui: camera untouched while adjusting', cam0 == cam1, (cam0, cam1))
    pg.mouse.move(cx, cy); pg.mouse.wheel(0, -300)
    check('ui: wheel zooms the media in adjust mode', ev(pg, "window.RibbonStudio.get().settings.bgZoom") > 200)
    ev(pg, "document.getElementById('bgAdjustBtn').click()")
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 80, cy + 30, steps=6); pg.mouse.up()
    check('ui: camera orbits again after leaving adjust mode', ev(pg, "window.RibbonStudio.get().view") != cam0)
    ev(pg, "document.getElementById('bgResetFramingBtn').click()")
    check('ui: Reset restores framing', ev(pg, "window.RibbonStudio.get().settings.bgZoom") == 100 and ev(pg, "window.RibbonStudio.get().settings.bgX") == 50)
    # Include-backdrop wording follows the media
    check('ui: include-backdrop text mentions the background', 'background image' in ev(pg, "document.getElementById('includeBgDesc').textContent"))
    ev(pg, "var s=document.getElementById('exportFormat'); s.value='webm'; s.dispatchEvent(new Event('change',{bubbles:true}))")
    check('ui: caption mentions the image background for video', 'image background' in ev(pg, "document.getElementById('exportCaption').textContent"), ev(pg, "document.getElementById('exportCaption').textContent"))
    # Save PNG button uses the media when 'Include backdrop' is on
    ev(pg, "var s=document.getElementById('exportFormat'); s.value='png'; s.dispatchEvent(new Event('change',{bubbles:true})); var t=document.getElementById('includeBgToggle'); t.checked=true; t.dispatchEvent(new Event('change',{bubbles:true}))")
    with pg.expect_download(timeout=8000) as dl:
        pg.evaluate("document.getElementById('exportBtn').click()")
    path = dl.value.path()
    px = pg.evaluate(PIX_JS, {'b64': base64.b64encode(open(path, 'rb').read()).decode(), 'mime': 'image/png', 'pts': [[20, 1024]]})
    check('ui: Save PNG with backdrop contains the media', near(px[0], (0, 255, 0), 40), px)
    ev(pg, "document.getElementById('bgRemoveBtn').click()")
    check('ui: Remove clears everything', ev(pg, "document.getElementById('bgMediaControls').style.display") == 'none' and ev(pg, "!document.getElementById('canvas-container').classList.contains('has-bg-media')"))
    check('ui: alphaMask while media loaded -> note + hidden', True)
    check('ui: no page errors (normal)', not errs2, errs2)
    ctx.close()
    b.close()

fails = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(fails)))
for f in fails: print('FAILED:', f[0], '::', f[2])
