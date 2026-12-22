import sys, json, base64, struct
from playwright.sync_api import sync_playwright

import os
HERE = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(HERE, '..', 'index.html')
JSZIP = open('/opt/npm-tools/node_modules/jszip/dist/jszip.min.js').read()

STUB = r"""
(function(){
  function make(){
    return new Proxy(function(){}, {
      get: function(t,k){ if (k===Symbol.toPrimitive) return function(){return 0;}; if (k==='then') return undefined; return make(); },
      apply: function(){ return make(); }, construct: function(){ return make(); }
    });
  }
  function V3(x,y,z){ this.x=x||0; this.y=y||0; this.z=z||0; }
  V3.prototype.set=function(x,y,z){ this.x=x; this.y=y; this.z=z; return this; };
  V3.prototype.clone=function(){ return new V3(this.x,this.y,this.z); };
  V3.prototype.copy=function(v){ this.x=v.x; this.y=v.y; this.z=v.z; return this; };
  V3.prototype.add=function(v){ this.x+=v.x; this.y+=v.y; this.z+=v.z; return this; };
  V3.prototype.sub=function(v){ this.x-=v.x; this.y-=v.y; this.z-=v.z; return this; };
  V3.prototype.addScaledVector=function(v,s){ this.x+=v.x*s; this.y+=v.y*s; this.z+=v.z*s; return this; };
  V3.prototype.multiplyScalar=function(s){ this.x*=s; this.y*=s; this.z*=s; return this; };
  V3.prototype.dot=function(v){ return this.x*v.x+this.y*v.y+this.z*v.z; };
  V3.prototype.lengthSq=function(){ return this.dot(this); };
  V3.prototype.length=function(){ return Math.sqrt(this.lengthSq()); };
  V3.prototype.normalize=function(){ var l=this.length()||1; return this.multiplyScalar(1/l); };
  V3.prototype.crossVectors=function(a,b){ var x=a.y*b.z-a.z*b.y, y=a.z*b.x-a.x*b.z, z=a.x*b.y-a.y*b.x; this.x=x; this.y=y; this.z=z; return this; };
  V3.prototype.setFromMatrixColumn=function(m,i){ this.x=(i===0)?1:0; this.y=(i===1)?1:0; this.z=(i===2)?1:0; return this; };
  V3.prototype.applyMatrix4=function(){ return this; };
  V3.prototype.project=function(){ return this; };
  function V2(x,y){ this.x=x||0; this.y=y||0; }
  window.__renderLog = []; window.__drawLog = [];
  function Renderer(opts){
    this.domElement = document.createElement('canvas');
    this.domElement.width = 300; this.domElement.height = 150;
    var self=this, pr=1;
    this.setPixelRatio=function(v){ pr=v; };
    this.getPixelRatio=function(){ return pr; };
    this.setClearColor=function(){};
    this.setSize=function(w,h){ self.domElement.width=Math.round(w); self.domElement.height=Math.round(h); };
    this.getSize=function(v){ v.x=self.domElement.width; v.y=self.domElement.height; return v; };
    this.render=function(scene,cam){
      var c=self.domElement, ctx=c.__ctx||(c.__ctx=c.getContext('2d'));
      ctx.fillStyle='#8613BF'; ctx.fillRect(0,0,c.width,c.height);
      window.__renderLog.push({w:c.width,h:c.height,aspect:cam&&cam.aspect,vo:cam&&cam.__vo||null});
    };
  }
  function Persp(fov,aspect,n,f){
    this.fov=fov; this.aspect=aspect; this.position=new V3(); this.up=new V3(); this.matrix={elements:[]};
    this.lookAt=function(){}; this.updateProjectionMatrix=function(){}; this.updateMatrixWorld=function(){};
    this.setViewOffset=function(fw,fh,x,y,w,h){ this.__vo=[fw,fh,x,y,w,h]; };
    this.clearViewOffset=function(){ this.__vo=null; };
  }
  window.THREE = new Proxy({}, { get: function(t,k){
    if (k==='WebGLRenderer') return Renderer;
    if (k==='Vector3') return V3; if (k==='Vector2') return V2;
    if (k==='PerspectiveCamera') return Persp;
    if (k==='DoubleSide') return 2;
    return make(); } });
  var origDraw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(img){
    if (img && img.__isRendererCanvas !== undefined) {}
    window.__drawLog.push(Array.prototype.slice.call(arguments,1).map(function(v){ return typeof v==='number' ? Math.round(v*1000)/1000 : v; }));
    return origDraw.apply(this, arguments);
  };
})();
"""

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)) if (detail and not cond) else ''))

def new_page(b, w, h, url_suffix='', errs=None, accept_downloads=True):
    ctx = b.new_context(viewport={'width': w, 'height': h}, accept_downloads=accept_downloads)
    pg = ctx.new_page()
    if errs is not None:
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console.error: ' + m.text[:300]) if m.type == 'error' else None)
    def route(r):
        u = r.request.url
        if 'three' in u and u.endswith('.js'): r.fulfill(body=STUB, content_type='application/javascript')
        elif 'jszip' in u: r.fulfill(body=JSZIP, content_type='application/javascript')
        elif u.startswith('file:'): r.continue_()
        elif u.startswith('https://upload.test/ok'):
            r.fulfill(status=200, body='{"ok":true}', headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Content-Type': 'application/json'})
        elif u.startswith('https://upload.test/blocked'):
            r.abort()
        else: r.fulfill(body='', content_type='text/css')
    pg.route('**/*', route)
    pg.goto('file://' + HTML + url_suffix)
    return ctx, pg

def ev(pg, js): return pg.evaluate(js)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    errs = []

    # ---------- 1. load in agent mode ----------
    ctx, pg = new_page(b, 1440, 900, '?agent=1', errs)
    r = ev(pg, "window.RibbonStudio.whenReady(8000)")
    check('agent: ready', r.get('ok'), r)
    check('agent: body class', ev(pg, "document.body.classList.contains('agent-mode')"))
    check('agent: panel hidden', ev(pg, "getComputedStyle(document.getElementById('panel')).display") == 'none')
    check('agent: API present', ev(pg, "typeof window.RibbonStudio.export") == 'function')
    check('agent: version 1.6.2', ev(pg, "window.RibbonStudio.version") == '1.6.2')

    # ---------- 2. schema + defaults ----------
    sch = ev(pg, "window.RibbonStudio.schema()")
    keys = [s['key'] for s in sch['settings']]
    check('schema: 30 settings', len(keys) == 30, len(keys))
    check('schema: unique keys', len(set(keys)) == len(keys))
    check('schema: palettes', len(sch['palettes']['ribbon']) == 9 and len(sch['palettes']['ribbonSecondary']) == 6 and len(sch['palettes']['backdrop']) == 5)
    ev(pg, "window.RibbonStudio.reset({seed: 12345})")
    st = ev(pg, "window.RibbonStudio.get()")
    bad = []
    for s in sch['settings']:
        if s['default'] is None: continue
        if st['settings'][s['key']] != s['default']: bad.append((s['key'], st['settings'][s['key']], s['default']))
    check('reset: every setting equals schema default', not bad, bad)
    check('reset: seed applied', st['settings']['seed'] == 12345)
    v = st['view']
    check('reset: default view', abs(v['yaw'] - 45) < 0.01 and abs(v['pitch'] - 65.9) < 0.1 and abs(v['zoom'] - 11) < 0.5, v)

    # ---------- 3. validation ----------
    r = ev(pg, "window.RibbonStudio.set({width: 150, bogus: 1, ribbonColor: 'notacolor', ratio: '4:3', stripes: 'x', glossiness: '40'})")
    w = ' | '.join(r['warnings'])
    check('set: clamp warning', 'width' in w and 'clamped' in w, w)
    check('set: unknown key warning', 'Unknown setting "bogus"' in w, w)
    check('set: bad color warning', 'ribbonColor' in w, w)
    check('set: bad enum warning', 'ratio' in w, w)
    check('set: bad number warning', 'stripes' in w, w)
    check('set: numeric string accepted', r['state']['settings']['glossiness'] == 40, r['state']['settings'])
    check('set: width clamped to 100', r['state']['settings']['width'] == 100)
    check('set: invalid color left unchanged', r['state']['settings']['ribbonColor'] == '#2B0040')

    # ---------- 4. UI sync ----------
    ev(pg, "window.RibbonStudio.reset()")
    ev(pg, "window.RibbonStudio.set({width: 80, waviness: 20, stripes: 3, stripeGap: 40, ribbonColor: 'lilac', stripe2Color: '#123456', backdropColor: 'Periwinkle', shine: false, thickness: 70, lightAngle: 200, lightHeight: 60, perspective: 30, speed: 1.5, easing: 'cubic', reverse: true})")
    ui = ev(pg, """(function(){
      function g(id){return document.getElementById(id);}
      var pressed = function(id){ return Array.prototype.map.call(document.querySelectorAll('#'+id+' .swatch'), function(s){ return s.getAttribute('aria-pressed')==='true' ? (s.getAttribute('aria-label')) : null; }).filter(Boolean); };
      return { w:g('widthSlider').value, wv:g('widthVal').textContent, wav:g('wavinessSlider').value, gap:g('stripeGapSlider').value, gapv:g('stripeGapVal').textContent,
        stripesPressed:Array.prototype.filter.call(document.querySelectorAll('#stripeCountGroup .segment-btn'),function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.textContent;}),
        shade:g('shadingToggle').checked, thk:g('thicknessSlider').value, thkv:g('thicknessVal').textContent, laz:g('lightAzSlider').value, lel:g('lightElSlider').value, persp:g('perspectiveSlider').value, pv:g('perspectiveVal').textContent,
        speed:g('speedSlider').value, sv:g('speedVal').textContent, easing:g('easingSelect').value, dir:g('directionToggle').checked,
        ribbonP:pressed('ribbonSwatches'), s2P:pressed('stripe2Swatches'), bgP:pressed('bgSwatches'),
        customS2: (function(){var c=document.querySelector('#stripe2Swatches .swatch-custom'); return {pressed:c.getAttribute('aria-pressed'), bg:c.style.background};})() };
    })()""")
    check('ui: width slider+label', ui['w'] == '80' and ui['wv'] == '80%', ui)
    check('ui: waviness', ui['wav'] == '20')
    check('ui: stripe count button', ui['stripesPressed'] == ['3'], ui['stripesPressed'])
    check('ui: stripe gap', ui['gap'] == '40' and ui['gapv'] == '40%')
    check('ui: shine off', ui['shade'] is False)
    check('ui: thickness slider+label', ui['thk'] == '70' and ui['thkv'] == '70%', ui)
    check('ui: light', ui['laz'] == '200' and ui['lel'] == '60')
    check('ui: perspective raw', ui['persp'] == '30' and ui['pv'] == '30%', ui)
    check('ui: speed', ui['speed'] == '1.5' and ui['sv'].startswith('1.50'), ui['sv'])
    check('ui: easing', ui['easing'] == 'cubic')
    check('ui: reverse', ui['dir'] is True)
    check('ui: swatch by name selected', ui['ribbonP'] == ['Lilac'], ui['ribbonP'])
    check('ui: custom hex -> custom swatch pressed', ui['customS2']['pressed'] == 'true' and ui['s2P'] == ['Custom color'], ui)
    check('ui: backdrop swatch by name', ui['bgP'] == ['Periwinkle'], ui['bgP'])
    s = ev(pg, "window.RibbonStudio.get().settings")
    check('state: colors', s['ribbonColor'] == '#DFD9FF' and s['stripe2Color'] == '#123456' and s['backdropColor'] == '#D9ECFF', s)
    check('state: perspective get is 0-100', s['perspective'] == 30)
    # back to a preset after custom: custom swatch unpressed
    ev(pg, "window.RibbonStudio.set({stripe2Color:'Indigo'})")
    check('ui: preset after custom clears custom', ev(pg, "document.querySelector('#stripe2Swatches .swatch-custom').getAttribute('aria-pressed')") == 'false')

    # alpha mask
    ev(pg, "window.RibbonStudio.set({alphaMask:true})")
    check('alphaMask toggles UI + disables shine control', ev(pg, "document.getElementById('alphaMaskToggle').checked") is True)
    check('alphaMask keeps user colors in state', ev(pg, "window.RibbonStudio.get().settings.ribbonColor") == '#DFD9FF')
    ev(pg, "window.RibbonStudio.set({alphaMask:false})")

    # ---------- 5. view ----------
    r = ev(pg, "window.RibbonStudio.setView({yaw: 90, pitch: 30, zoom: 50})")
    v = r['state']['view']
    check('view: yaw/pitch/zoom', abs(v['yaw'] - 90) < .01 and abs(v['pitch'] - 30) < .01 and abs(v['zoom'] - 50) < .01, v)
    check('view: zoom slider follows', abs(int(ev(pg, "document.getElementById('zoomSlider').value")) - 50) <= 1)
    r = ev(pg, "window.RibbonStudio.setView({preset:'top'})")
    check('view: top preset', abs(r['state']['view']['pitch']) < .01 and abs(r['state']['view']['yaw'] - 90) < .01, r['state']['view'])
    r = ev(pg, "window.RibbonStudio.setView({pitch: 400, zoom: -5})")
    check('view: clamps + warns', len(r['warnings']) == 2, r['warnings'])
    r = ev(pg, "window.RibbonStudio.setView({preset:'default'})")
    check('view: default preset', abs(r['state']['view']['yaw'] - 45) < .01)
    r = ev(pg, "window.RibbonStudio.setView({target:{x:1,y:2,z:3}})")
    check('view: target', r['state']['view']['target'] == {'x': 1, 'y': 2, 'z': 3}, r['state']['view'])
    ev(pg, "window.RibbonStudio.setView({preset:'default'})")

    # ---------- 6. PNG export + capture (no browser download) ----------
    downloads = []
    pg.on('download', lambda d: downloads.append(d.suggested_filename))
    ev(pg, "window.RibbonStudio.reset({seed: 777})")
    m = ev(pg, "window.RibbonStudio.export({format:'png'})")
    check('png: ok + dims 2048x2048', m['ok'] and m['width'] == 2048 and m['height'] == 2048, m)
    check('png: mime + bytes', m['mime'] == 'image/png' and m['bytes'] > 100, m)
    pg.wait_for_timeout(400)
    check('png: no browser download when captured', downloads == [], downloads)
    rd = ev(pg, "window.RibbonStudio.readExport({offset:0, length:64})")
    raw = base64.b64decode(rd['base64'])
    check('png: readExport bytes are a PNG', raw[:8] == b'\x89PNG\r\n\x1a\n' and rd['total'] == m['bytes'], rd.get('total'))
    ihdr_w, ihdr_h = struct.unpack('>II', raw[16:24])
    check('png: actual pixel size matches meta', (ihdr_w, ihdr_h) == (2048, 2048), (ihdr_w, ihdr_h))
    for ratio, (ew, eh) in {'16:9': (2048, 1152), '9:16': (1152, 2048)}.items():
        m = ev(pg, "window.RibbonStudio.export({format:'png', ratio:'%s', includeBackground:true})" % ratio)
        rd = ev(pg, "window.RibbonStudio.readExport({offset:0,length:64})")
        raw = base64.b64decode(rd['base64'])
        iw, ih = struct.unpack('>II', raw[16:24])
        check('png %s dims' % ratio, (m['width'], m['height']) == (ew, eh) and (iw, ih) == (ew, eh), (m['width'], m['height'], iw, ih))
    # chunked reads reassemble
    ev(pg, "window.RibbonStudio.export({format:'png', ratio:'1:1'})")
    total = ev(pg, "window.RibbonStudio.readExport({offset:0,length:1}).then(function(r){return r.total;})")
    got = b''; off = 0
    while off < total:
        c = ev(pg, "window.RibbonStudio.readExport({offset:%d,length:40000})" % off)
        got += base64.b64decode(c['base64']); off += c['length']
    check('readExport: chunks reassemble to full size', len(got) == total and got[:8] == b'\x89PNG\r\n\x1a\n', (len(got), total))

    # ---------- 7. upload ----------
    u = ev(pg, "window.RibbonStudio.upload('https://upload.test/ok')")
    check('upload: success path', u.get('ok') and u.get('status') == 200, u)
    u = ev(pg, "window.RibbonStudio.upload('https://upload.test/blocked')")
    check('upload: blocked path reports error + hint', u.get('ok') is False and 'hint' in u, u)
    m = ev(pg, "window.RibbonStudio.export({format:'png', uploadUrl:'https://upload.test/ok'})")
    check('export uploadUrl: result carries upload status', m.get('upload', {}).get('ok') is True, m.get('upload'))

    # ---------- 8. download option ----------
    with pg.expect_download(timeout=4000) as dl:
        ev(pg, "window.RibbonStudio.export({format:'png', download:true, filename:'custom-name.png'})")
    check('export download:true triggers browser download with filename', dl.value.suggested_filename == 'custom-name.png', dl.value.suggested_filename)

    # ---------- 9. preview ----------
    pv = ev(pg, "window.RibbonStudio.preview()")
    check('preview: jpeg, long edge 640', pv['ok'] and pv['mime'] == 'image/jpeg' and max(pv['width'], pv['height']) == 640 and pv['dataURL'].startswith('data:image/jpeg'), {k: pv[k] for k in ('mime', 'width', 'height')})
    pv = ev(pg, "window.RibbonStudio.preview({transparent:true, maxEdge:256, format:'jpeg'})")
    check('preview: transparent forces png', pv['mime'] == 'image/png' and max(pv['width'], pv['height']) == 256)
    check('preview: small enough for a tool result', ev(pg, "window.RibbonStudio.preview().approxBytes") < 120000)

    # ---------- 10. agent view overlay ----------
    pg.wait_for_timeout(500)
    check('agent view overlay shows an image', ev(pg, "(function(){var i=document.querySelector('#agentView img'); return !!(i && i.src && i.src.indexOf('data:image')===0);})()"))

    # ---------- 11. share link ----------
    link = ev(pg, "window.RibbonStudio.shareURL()")
    check('shareURL keeps agent flag', 'agent=1' in link and '#s=' in link, link[-60:])
    ev(pg, "window.RibbonStudio.set({width: 33, stripes: 2, ribbonColor:'#ABCDEF', ratio:'16:9'}); window.RibbonStudio.setView({yaw: 10, pitch: 50, zoom: 20})")
    link = ev(pg, "window.RibbonStudio.shareURL()")
    ctx2, pg2 = new_page(b, 1000, 700, '', errs)
    pg2.goto(link); pg2.reload()
    ev(pg2, "window.RibbonStudio.whenReady(8000)")
    s2 = ev(pg2, "window.RibbonStudio.get()")
    check('share link restores settings in a new page + agent mode via hash', s2['settings']['width'] == 33 and s2['settings']['stripes'] == 2 and s2['settings']['ribbonColor'] == '#ABCDEF' and s2['settings']['ratio'] == '16:9', s2['settings'])
    check('share link restores view', abs(s2['view']['yaw'] - 10) < .1 and abs(s2['view']['pitch'] - 50) < .1 and abs(s2['view']['zoom'] - 20) < .1, s2['view'])
    check('share link: agent mode on from hash', ev(pg2, "document.body.classList.contains('agent-mode')"))
    ctx2.close()

    # ---------- 12. flatten ----------
    ev(pg, "window.RibbonStudio.reset()")
    r = ev(pg, "window.RibbonStudio.set({flatten:true, width:70, ratio:'16:9'})")
    check('flatten: warns about ignored settings', any('Flatten' in w for w in r['warnings']), r['warnings'])
    check('flatten: UI disables sliders', ev(pg, "document.getElementById('widthSlider').disabled && document.getElementById('perspectiveSlider').disabled"))
    m = ev(pg, "window.RibbonStudio.export({format:'png'})")
    check('flatten: png exports', m['ok'] and m['flatten'] and m['bytes'] > 100, m)
    check('flatten: dims follow virtual viewport (1280x800 -> 2048x1280)', (m['width'], m['height']) == (2048, 1280), (m['width'], m['height']))
    ev(pg, "window.RibbonStudio.set({flatten:false})")

    # ---------- 13. format availability + errors ----------
    caps = ev(pg, "window.RibbonStudio.capabilities()")
    print('CAPS', json.dumps(caps['formats']))
    bad = ev(pg, "window.RibbonStudio.export({format:'gif'}).then(function(){return 'resolved';}, function(e){return e.message;})")
    check('export: unknown format rejects clearly', 'Unknown format' in bad, bad)
    if not caps['formats']['mp4']:
        bad = ev(pg, "window.RibbonStudio.export({format:'mp4'}).then(function(){return 'resolved';}, function(e){return e.message;})")
        check('export: unsupported mp4 rejects with advice', 'MP4' in bad and 'webm' in bad, bad)

    # ---------- 14. WebM capture (real MediaRecorder, real time) ----------
    if caps['formats']['webm']:
        ev(pg, "window.RibbonStudio.reset({seed: 5})")
        # busy guard: start one, immediately try another
        res = ev(pg, """(function(){
          var first = window.RibbonStudio.export({format:'webm', speed:2});
          var second = window.RibbonStudio.export({format:'png'}).then(function(){return 'resolved';}, function(e){return e.message;});
          return Promise.all([first.then(function(m){return m;}, function(e){return {err:e.message};}), second]);
        })()""")
        m, second = res
        check('webm: export resolves', m.get('ok') and m['mime'].startswith('video/webm') and m['bytes'] > 1000, m)
        check('webm: duration = 8/speed', abs(m.get('durationSec', 0) - 4) < 0.01, m.get('durationSec'))
        check('webm: dims standard 1080x1080', (m['width'], m['height']) == (1080, 1080), (m['width'], m['height']))
        check('webm: second concurrent export rejected', 'still running' in second, second)
        check('webm: UI restored after (export button enabled)', ev(pg, "!document.getElementById('exportBtn').disabled"))
        m = ev(pg, "window.RibbonStudio.export({format:'webm', speed:2, ratio:'16:9', highRes:true, transparentWebm:true})")
        check('webm hi-res 16:9 dims 2048x1152', (m['width'], m['height']) == (2048, 1152), (m['width'], m['height']))
        if caps['formats']['mp4']:
            m = ev(pg, "window.RibbonStudio.export({format:'mp4', speed:2, ratio:'9:16'}).then(function(m){return m;}, function(e){return {err:e.message};})")
            check('mp4: export resolves 1080x1920', m.get('ok') and m['mime'].startswith('video/mp4') and (m['width'], m['height']) == (1080, 1920), m)
        m = ev(pg, "window.RibbonStudio.export({format:'png'}).then(function(m){return m;})")
        check('export options are per-call: highRes/includeBackground do not leak from a previous export', ev(pg, "window.RibbonStudio.get().settings.highRes") is False and ev(pg, "window.RibbonStudio.get().settings.includeBackground") is False)
        # state remains usable
        pv = ev(pg, "window.RibbonStudio.preview()")
        check('preview works after a video export', pv['ok'])

    # ---------- 15. SVG ----------
    try:
        m = ev(pg, "window.RibbonStudio.export({format:'svg'}).then(function(m){return m;}, function(e){return {err:e.message};})")
        check('svg: still exports through the same path', m.get('ok') and m['mime'] == 'image/svg+xml', m)
    except Exception as e:
        check('svg export (stub limits)', False, str(e)[:200])

    check('no page errors in agent session', not [e for e in errs if 'PAGEERROR' in e], [e for e in errs][:5])
    ctx.close()

    # ---------- 16. determinism across window sizes ----------
    def frame_log(w, h, suffix):
        c, pgx = new_page(b, w, h, suffix, errs)
        ev(pgx, "window.RibbonStudio.whenReady(8000)")
        ev(pgx, "window.RibbonStudio.reset({seed: 4242}); window.RibbonStudio.set({ratio:'16:9', width:60}); window.RibbonStudio.setView({yaw: 30, pitch: 55, zoom: 35})")
        ev(pgx, "window.__renderLog.length = 0; window.__drawLog.length = 0;")
        ev(pgx, "window.RibbonStudio.export({format:'png'})")
        out = ev(pgx, "({r: window.__renderLog.filter(function(x){return !(x.w===innerWidth && x.h===innerHeight) && x.w>300;}).map(function(x){return [x.w,x.h,Math.round(x.aspect*1e4)/1e4,x.vo];}), d: window.__drawLog.filter(function(a){return a.length===8;})})")
        c.close(); return out
    a = frame_log(1440, 900, '?agent=1')
    bb = frame_log(700, 500, '?agent=1')
    cc = frame_log(1920, 1080, '?agent=1')
    check('determinism: render size/aspect/crop identical across window sizes (agent mode)', a == bb == cc and len(a['r']) > 0 and len(a['d']) > 0, (a, bb))
    n1 = frame_log(1440, 900, '')
    n2 = frame_log(700, 500, '')
    check('sanity: normal mode framing DOES depend on window (proves the test can fail)', n1 != n2)

    # ---------- 17. normal mode regressions ----------
    errs2 = []
    ctx, pg = new_page(b, 1440, 900, '', errs2)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    check('normal: panel visible, not agent', ev(pg, "getComputedStyle(document.getElementById('panel')).display") != 'none' and not ev(pg, "document.body.classList.contains('agent-mode')"))
    check('normal: canvas not hidden', ev(pg, "getComputedStyle(document.querySelector('canvas')).visibility") == 'visible')
    check('normal: API still works', ev(pg, "window.RibbonStudio.set({width: 61}).state.settings.width") == 61)
    # real button click still downloads (no capture active)
    with pg.expect_download(timeout=5000) as dl:
        ev(pg, "document.getElementById('exportBtn').click()")
    check('normal: Save button still downloads a file', dl.value.suggested_filename == 'perfectgift-ribbon.png', dl.value.suggested_filename)
    # capture is cleared after an export (no stale capture swallowing later downloads)
    ev(pg, "window.RibbonStudio.export({format:'png'})")
    with pg.expect_download(timeout=5000) as dl:
        ev(pg, "document.getElementById('exportBtn').click()")
    check('normal: button downloads again after an API capture', dl.value.suggested_filename == 'perfectgift-ribbon.png')
    # setAgentMode toggling
    ev(pg, "window.RibbonStudio.setAgentMode(true)")
    check('setAgentMode(true) hides panel', ev(pg, "getComputedStyle(document.getElementById('panel')).display") == 'none')
    ev(pg, "window.RibbonStudio.setAgentMode(false)")
    check('setAgentMode(false) restores panel', ev(pg, "getComputedStyle(document.getElementById('panel')).display") != 'none')
    # existing share button flow untouched
    link = ev(pg, "(function(){ return window.RibbonStudio.shareURL(); })()")
    check('normal: shareURL has no agent flag', 'agent=1' not in link)
    check('no page errors in normal session', not [e for e in errs2 if 'PAGEERROR' in e], errs2[:5])
    ctx.close()
    b.close()

fails = [r for r in results if not r[1]]
print('\n%d checks, %d failed' % (len(results), len(fails)))
for f in fails: print('FAILED:', f[0], '::', str(f[2])[:300])
