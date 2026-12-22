import sys
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev
from playwright.sync_api import sync_playwright

# Extend the stub with real (array-holding) geometry so vertex data can be inspected.
EXT = r"""
(function(){
  var base = window.THREE;
  function BA(arr, n){ this.array = arr; this.itemSize = n; this.needsUpdate = false; }
  function BG(){ this.attrs = {}; this.index = null; this.bs = 0; this.range = null; this.setDrawRange = function(a,c){ this.range = [a,c]; };
    this.setAttribute = function(k,a){ this.attrs[k]=a; }; this.setIndex = function(i){ this.index = i; };
    this.computeBoundingSphere = function(){ this.bs++; }; }
  window.__Mesh = Mesh; function Mesh(g, m){ this.geometry = g; this.material = m; this.visible = true; }
  function Scene(){ this.children = []; this.background = null; this.add = function(){ for (var i=0;i<arguments.length;i++) this.children.push(arguments[i]); }; window.__scene = this; }
  function Mat(o){ o = o || {}; for (var k in o) this[k] = o[k]; this.__mat = 1; }
  function Col(h){ this.hex = h; this.copy = function(c){ this.hex = c && c.hex; return this; }; this.lerp = function(c, t){ this.lerped = t; return this; }; }
  window.THREE = new Proxy(base, { get: function(t,k){
    if (k==='BufferAttribute') return BA; if (k==='BufferGeometry') return BG; if (k==='Mesh') return Mesh;
    if (k==='Scene') return Scene; if (k==='MeshStandardMaterial' || k==='MeshBasicMaterial') return Mat;
    if (k==='Color') return Col;
    return base[k]; } });
})();
"""
STUB = H.STUB + EXT
H.STUB = STUB


def grp(pg, which):
    # which: 'stripe' (has uv) or 'edge'
    return "(function(){ var ch=window.__scene.children.filter(function(c){return c instanceof window.__Mesh;}); return ch.filter(function(m){ return %s !!m.geometry.attrs.uv; }); })()" % ('' if which=='stripe' else '!')

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    errs = []
    ctx, pg = H.new_page(b, 1440, 900, '?agent=1', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    ev(pg, "window.RibbonStudio.set({animate:false, stripes:2, width:50, waviness:40})")
    pg.wait_for_timeout(300)
    S = lambda: ev(pg, grp(pg,'stripe') + ".map(function(m){ return {vis:m.visible, n:m.geometry.attrs.position.array.length, range:m.geometry.range, idx:m.geometry.index.length}; })")
    E = lambda: ev(pg, grp(pg,'edge') + ".map(function(m){ return {vis:m.visible, n:m.geometry.attrs.position.array.length, idx:m.geometry.index.length}; })")
    st, ed = S(), E()
    N = 201
    check('3 stripe meshes + 3 wall meshes', len(st) == 3 and len(ed) == 3, (len(st), len(ed)))
    check('default thickness is 40', ev(pg, "window.RibbonStudio.get().settings.thickness") == 40)
    check('stripe slab: 4 verts per section', st[0]['n'] == N*4*3, st[0]['n'])
    check('stripe slab: top+bottom faces indexed', st[0]['idx'] == (N-1)*12, st[0]['idx'])
    check('thickness>0 draws both faces', st[0]['range'] == [0, (N-1)*12], st[0]['range'])
    check('walls: side walls + two end caps', ed[0]['n'] == (N*4+8)*3 and ed[0]['idx'] == (N-1)*12 + 12, ed[0])
    check('2 stripes: stripes 0,1 visible, 2 hidden', [m['vis'] for m in st] == [True, True, False])
    check('2 stripes: walls 0,1 visible, 2 hidden', [m['vis'] for m in ed] == [True, True, False])

    geo = ev(pg, """(function(){
        var G = %s, W = %s;
        var sp = G[0].geometry.attrs.position.array, sn = G[0].geometry.attrs.normal.array;
        var ep = W[0].geometry.attrs.position.array, en = W[0].geometry.attrs.normal.array;
        var o = { finite:true, unitS:true, unitE:true, thickMin:1e9, thickMax:0, topAboveBottom:true, wallMatch:true, capsMatch:true, flatTop:true };
        function dist(a,i,b,j){ var x=a[i]-b[j], y=a[i+1]-b[j+1], z=a[i+2]-b[j+2]; return Math.sqrt(x*x+y*y+z*z); }
        for (var j=0;j<201;j++){
          var b0=j*12;
          // thickness = distance between top and bottom, left and right
          var tl = dist(sp,b0,sp,b0+6), tr = dist(sp,b0+3,sp,b0+9);
          o.thickMin = Math.min(o.thickMin, tl, tr); o.thickMax = Math.max(o.thickMax, tl, tr);
          // bottom normal = top normal (back shades like the front)
          for (var c=0;c<3;c++) if (Math.abs(sn[b0+c] - sn[b0+6+c]) > 1e-6) o.topAboveBottom = false;
          // walls: left-top == stripe top-left, left-bottom == stripe bottom-left, right likewise
          var wb = j*12;
          if (dist(ep,wb,sp,b0) > 1e-6 || dist(ep,wb+3,sp,b0+6) > 1e-6 || dist(ep,wb+6,sp,b0+3) > 1e-6 || dist(ep,wb+9,sp,b0+9) > 1e-6) o.wallMatch = false;
        }
        // end caps copy the corners
        var cb = 201*12; 
        var s0 = 0, s1 = 200*12;
        var map=[0,6,3,9];
        for (var q=0;q<4;q++){ if (dist(ep,cb+q*3,sp,s0+map[q])>1e-6 || dist(ep,cb+12+q*3,sp,s1+map[q])>1e-6) o.capsMatch=false; }
        for (var i=0;i<ep.length;i++) if(!isFinite(ep[i])) o.finite=false;
        for (var i2=0;i2<sp.length;i2++) if(!isFinite(sp[i2])) o.finite=false;
        function unit(a){ for (var k=0;k<a.length;k+=3){ var l=Math.sqrt(a[k]*a[k]+a[k+1]*a[k+1]+a[k+2]*a[k+2]); if (Math.abs(l-1)>1e-4) return false; } return true; }
        o.unitS = unit(sn); o.unitE = unit(en);
        return o; })()""" % (grp(pg,'stripe'), grp(pg,'edge')))
    check('geometry: all finite', geo['finite'])
    check('geometry: normals unit length (faces + walls)', geo['unitS'] and geo['unitE'])
    check('geometry: bottom face normals match top (identical back shading)', geo['topAboveBottom'])
    check('geometry: slab is very thin at default (0.015..0.025)', 0.015 <= geo['thickMin'] and geo['thickMax'] <= 0.025, geo)
    check('geometry: walls attach exactly to the slab edges', geo['wallMatch'])
    check('geometry: end caps match the slab corners', geo['capsMatch'])

    # thickness 0 -> paper thin: only top face drawn, walls hidden
    ev(pg, "window.RibbonStudio.set({thickness:0})"); pg.wait_for_timeout(250)
    st, ed = S(), E()
    check('thickness 0: top face only', st[0]['range'] == [0, (N-1)*6], st[0]['range'])
    check('thickness 0: walls hidden', not any(m['vis'] for m in ed))
    ev(pg, "window.RibbonStudio.set({thickness:100})"); pg.wait_for_timeout(250)
    t100 = ev(pg, "(function(){ var sp = %s[0].geometry.attrs.position.array; var x=sp[0]-sp[6], y=sp[1]-sp[7], z=sp[2]-sp[8]; return Math.sqrt(x*x+y*y+z*z); })()" % grp(pg,'stripe'))
    check('thickness 100: ~0.05 total', 0.045 < t100 < 0.055, t100)
    ev(pg, "window.RibbonStudio.set({thickness:40})"); pg.wait_for_timeout(250)
    # flatten: paper-thin, no walls
    ev(pg, "window.RibbonStudio.set({flatten:true})"); pg.wait_for_timeout(300)
    st, ed = S(), E()
    check('flatten: single face, no walls', st[0]['range'] == [0, (N-1)*6] and not any(m['vis'] for m in ed))
    ev(pg, "window.RibbonStudio.set({flatten:false})"); pg.wait_for_timeout(300)
    st, ed = S(), E()
    check('flatten off: slab and walls return', st[0]['range'] == [0, (N-1)*12] and [m['vis'] for m in ed] == [True, True, False])

    # shading: lit by default; Shine off and Alpha mask both give flat (unlit) stripes and walls
    mats = lambda w: ev(pg, grp(pg,w) + ".map(function(m){ return m.material.metalness !== undefined ? 'std' : 'basic'; })")
    check('shine on (default): stripes + walls use lit materials', mats('stripe')[:2] == ['std','std'] and mats('edge')[:2] == ['std','std'])
    check('shine toggle exists in the Surface section', ev(pg, "(function(){ var e=document.getElementById('shadingToggle'); return !!e && e.closest('.section-collapse').id === 'surfaceCollapse'; })()"))
    check("'shine' is a setting again (default true)", any(s['key']=='shine' and s['default'] is True for s in ev(pg, "window.RibbonStudio.schema()")['settings']))
    ev(pg, "window.RibbonStudio.set({shine:false})"); pg.wait_for_timeout(300)
    check('shine off: stripes + walls flat (unlit)', mats('stripe')[:2] == ['basic','basic'] and mats('edge')[:2] == ['basic','basic'], (mats('stripe'), mats('edge')))
    check('shine off: walls keep real thickness (slab still drawn)', S()[0]['range'] == [0, (N-1)*12] and [m['vis'] for m in E()] == [True, True, False])
    ev(pg, "window.RibbonStudio.set({shine:true})"); pg.wait_for_timeout(300)
    check('shine back on: lit again', mats('stripe')[:2] == ['std','std'] and mats('edge')[:2] == ['std','std'])
    ev(pg, "window.RibbonStudio.set({alphaMask:true})"); pg.wait_for_timeout(300)
    check('alpha mask: stripes + walls flat (unlit)', mats('stripe')[:2] == ['basic','basic'] and mats('edge')[:2] == ['basic','basic'])
    check('alpha mask: shine switch shows off + locked', ev(pg, "(function(){ var e=document.getElementById('shadingToggle'); return e.checked===false && e.disabled===true; })()"))
    ev(pg, "window.RibbonStudio.set({alphaMask:false})"); pg.wait_for_timeout(300)
    check('alpha mask off: lit again, shine switch free', mats('stripe')[:2] == ['std','std'] and ev(pg, "(function(){ var e=document.getElementById('shadingToggle'); return e.checked===true && e.disabled===false; })()"))

    # glossiness drives wall roughness (walls stay glossier than the surface)
    ev(pg, "window.RibbonStudio.set({glossiness:0})"); pg.wait_for_timeout(100)
    r0 = ev(pg, "[%s[0].material.roughness, %s[0].material.roughness]" % (grp(pg,'stripe'), grp(pg,'edge')))
    check('glossiness 0: walls glossier than surface', r0[1] < r0[0], r0)

    # UI placement: Thickness is in the Ribbon section, not Surface
    where = ev(pg, "(function(){ var el=document.getElementById('thicknessSlider'); return el && el.closest('.section-collapse') ? el.closest('.section-collapse').id : null; })()")
    check('Thickness slider lives in the Ribbon section', where == 'ribbonCollapse', where)

    link = ev(pg, "window.RibbonStudio.shareURL ? window.RibbonStudio.shareURL() : ''")
    ev(pg, "window.RibbonStudio.set({thickness:62})")
    link = ev(pg, "window.RibbonStudio.shareURL()")
    check('schema lists thickness (Ribbon group, default 40)', any(s['key']=='thickness' and s['default']==40 and s['group']=='Ribbon' for s in ev(pg, "window.RibbonStudio.schema()")['settings']))
    check('no page errors (agent page)', not errs, errs[:4])
    ctx.close()

    # undo / redo in normal mode
    ctx3, pg3 = H.new_page(b, 1440, 900, '', errs)
    ev(pg3, "window.RibbonStudio.whenReady(8000)")
    pg3.wait_for_timeout(1200)
    pg3.evaluate("(()=>{var e=document.getElementById('thicknessSlider'); e.value=75; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));})()")
    pg3.wait_for_timeout(1000)
    check('slider drives state + label', ev(pg3, "window.RibbonStudio.get().settings.thickness") == 75 and ev(pg3, "document.getElementById('thicknessVal').textContent") == '75%')
    ev(pg3, "document.getElementById('undoBtn').click()"); pg3.wait_for_timeout(400)
    t1 = ev(pg3, "window.RibbonStudio.get().settings.thickness")
    check('undo restores previous thickness', t1 == 40, t1)
    ev(pg3, "document.getElementById('redoBtn').click()"); pg3.wait_for_timeout(400)
    check('redo brings 75 back', ev(pg3, "window.RibbonStudio.get().settings.thickness") == 75)
    check('no page errors (normal page)', not errs, errs[:4])
    ctx3.close()

    if link and '#' in link:
        ctx2, pg2 = H.new_page(b, 1440, 900, '?agent=1#' + link.split('#',1)[1], errs)
        ev(pg2, "window.RibbonStudio.whenReady(8000)")
        v = ev(pg2, "window.RibbonStudio.get().settings.thickness")
        check('share link restores thickness = 62', v == 62, v)
        ctx2.close()
    b.close()

fails = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(fails)))
for f in fails: print('FAILED:', f[0], '::', f[2])
