# Twist + Loops (v2.0.0): settings, locking rules, undo/redo, share links, seamless
# animation, and a sanity check of the generated geometry. Like the other suites this
# runs against a STUB three.js (real BufferGeometry/Mesh are installed so vertex data
# can be read), so it checks structure and math, not how the ribbon looks.
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev, new_page
from playwright.sync_api import sync_playwright

EXT = r"""
(function(){
  var base = window.THREE;
  function BA(arr, n){ this.array = arr; this.itemSize = n; this.needsUpdate = false; }
  function BG(){ this.attrs = {}; this.index = null; this.range = null; this.setDrawRange = function(a,c){ this.range = [a,c]; };
    this.setAttribute = function(k,a){ this.attrs[k]=a; }; this.setIndex = function(i){ this.index = i; }; this.computeBoundingSphere = function(){}; }
  window.__Mesh = Mesh; function Mesh(g, m){ this.geometry = g; this.material = m; this.visible = true; }
  function Scene(){ this.children = []; this.background = null; this.add = function(){ for (var i=0;i<arguments.length;i++) this.children.push(arguments[i]); }; window.__scene = this; }
  function Mat(o){ o = o || {}; for (var k in o) this[k] = o[k]; }
  function Col(h){ this.hex = h; this.copy = function(c){ this.hex = c && c.hex; return this; }; this.lerp = function(){ return this; }; }
  window.THREE = new Proxy(base, { get: function(t,k){
    if (k==='BufferAttribute') return BA; if (k==='BufferGeometry') return BG; if (k==='Mesh') return Mesh;
    if (k==='Scene') return Scene; if (k==='MeshStandardMaterial' || k==='MeshBasicMaterial') return Mat;
    if (k==='Color') return Col;
    return base[k]; } });
})();
"""
H.STUB = H.STUB + EXT

def S(pg): return ev(pg, "window.RibbonStudio.get()")
def settle(pg, ms=650): pg.wait_for_timeout(ms)
def slider(pg, id_, v):
    pg.evaluate("(a)=>{var e=document.getElementById(a[0]); e.value=a[1]; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }", [id_, v])
def click(pg, sel): pg.evaluate("(s)=>document.querySelector(s).click()", sel)
def loops(pg, n): click(pg, '#loopCountGroup .segment-btn[data-count="%d"]' % n)
def stripes(pg, n): click(pg, '#stripeCountGroup .segment-btn[data-count="%d"]' % n)
def dis(pg, sel): return ev(pg, "document.querySelector('%s').disabled" % sel)
def shown(pg, id_): return ev(pg, "document.getElementById('%s').style.display" % id_) != 'none'
STRIPE_MESHES = "window.__scene.children.filter(function(m){return m instanceof window.__Mesh && !!m.geometry.attrs.uv;})"

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    errs = []

    # ---------- agent API: schema, ranges, locks ----------
    ctx, pg = new_page(b, 1440, 900, '?agent=1', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    sch = ev(pg, "window.RibbonStudio.schema()")
    keys = [s['key'] for s in sch['settings']] if isinstance(sch, dict) else [s['key'] for s in sch]
    for k in ('twist', 'loops', 'loopSize', 'loopPosition', 'loopTilt'):
        check('schema has ' + k, k in keys)
    st = S(pg)['settings']
    check('defaults: twist 0, loops 0, size 50, position 50, tilt 40',
          (st['twist'], st['loops'], st['loopSize'], st['loopPosition'], st['loopTilt']) == (0, 0, 50, 50, 40), st)
    ev(pg, "window.RibbonStudio.set({stripes:3, flatten:false})"); settle(pg, 200)
    check('3 stripes before shaping', S(pg)['settings']['stripes'] == 3)
    ev(pg, "window.RibbonStudio.set({twist:40})"); settle(pg, 200)
    st = S(pg)['settings']
    check('twist on forces 1 stripe', st['twist'] == 40 and st['stripes'] == 1, st)
    ev(pg, "window.RibbonStudio.set({stripes:2})"); settle(pg, 200)
    check('stripes can\'t be set while twisted', S(pg)['settings']['stripes'] == 1)
    ev(pg, "window.RibbonStudio.set({flatten:true})"); settle(pg, 200)
    check('flatten can\'t be set while twisted', S(pg)['settings']['flatten'] is False)
    ev(pg, "window.RibbonStudio.set({twist:0})"); settle(pg, 200)
    ev(pg, "window.RibbonStudio.set({stripes:2})"); settle(pg, 200)
    check('stripes work again after twist back to 0 (1 stripe kept, not restored)', S(pg)['settings']['stripes'] == 2)
    ev(pg, "window.RibbonStudio.set({flatten:true})"); settle(pg, 200)
    ev(pg, "window.RibbonStudio.set({loops:2, loopSize:70, loopPosition:30, loopTilt:80})"); settle(pg, 200)
    st = S(pg)['settings']
    check('loops on turns flatten off and forces 1 stripe', st['loops'] == 2 and st['flatten'] is False and st['stripes'] == 1, st)
    check('loop values applied', (st['loopSize'], st['loopPosition'], st['loopTilt']) == (70, 30, 80), st)
    # one call that turns the shape off AND asks for stripes: shape keys apply first, so stripes win
    ev(pg, "window.RibbonStudio.set({loops:0, twist:0, stripes:3})"); settle(pg, 200)
    st = S(pg)['settings']
    check('one call can unlock and set stripes (shape applies first)', st['stripes'] == 3 and st['loops'] == 0, st)
    r = ev(pg, "window.RibbonStudio.set({loops:9, twist:500})")
    st = S(pg)['settings']
    check('out-of-range values clamp', st['loops'] == 3 and st['twist'] == 100, st)

    # ---------- geometry ----------
    ev(pg, "window.RibbonStudio.set({loops:0, twist:0, stripes:1, waviness:40, width:45, thickness:40})"); settle(pg, 300)
    def snap():
        return ev(pg, "(function(){ var m=%s[0]; return Array.prototype.slice.call(m.geometry.attrs.position.array); })()" % STRIPE_MESHES)
    flat = snap()
    def stats(arr):
        xs=arr[0::3]; ys=arr[1::3]; zs=arr[2::3]
        return dict(finite=all(abs(v) < 1e6 for v in arr), minx=min(xs), maxx=max(xs), miny=min(ys), maxy=max(ys), minz=min(zs), maxz=max(zs))
    base = stats(flat)
    check('baseline geometry finite', base['finite'])
    ev(pg, "window.RibbonStudio.set({loops:1, loopSize:50, loopTilt:65})"); settle(pg, 300)
    lp = snap(); sl = stats(lp)
    check('loop geometry finite', sl['finite'])
    check('loop changes the shape', lp != flat)
    check('loop stays inside a sane box', max(abs(sl[k]) for k in ('minx','maxx','miny','maxy','minz','maxz')) < 9, sl)
    check('one stripe mesh visible with loops', ev(pg, "%s.filter(function(m){return m.visible;}).length" % STRIPE_MESHES) == 1)
    n = ev(pg, """(function(){ var m=%s[0], nn=m.geometry.attrs.normal.array, o=true;
        for (var k=0;k<nn.length;k+=3){ var l=Math.sqrt(nn[k]*nn[k]+nn[k+1]*nn[k+1]+nn[k+2]*nn[k+2]); if (Math.abs(l-1)>1e-3) o=false; }
        var bad=0; for (var j=0;j<201;j++){ var b0=j*12; for (var c=0;c<3;c++) if (Math.abs(nn[b0+c]-nn[b0+6+c])>1e-6) bad++; }
        return [o,bad]; })()""" % STRIPE_MESHES)
    check('loop normals are unit length', n[0])
    check('back-face (bottom) normals equal the top ones with loops on', n[1] == 0, n)

    # seamless animation: rebuild at phase 0 and at 2*pi must match for every shape combination
    def loop_diff(cfg):
        ev(pg, "window.RibbonStudio.set(%s)" % cfg); settle(pg, 200)
        return ev(pg, """(function(){ var m=%s[0];
            rebuildRibbon(0); var a=Array.prototype.slice.call(m.geometry.attrs.position.array);
            rebuildRibbon(2*Math.PI); var b2=Array.prototype.slice.call(m.geometry.attrs.position.array);
            rebuildRibbon(Math.PI); var c=Array.prototype.slice.call(m.geometry.attrs.position.array);
            var d=0, moved=0; for (var i=0;i<a.length;i++){ d=Math.max(d,Math.abs(a[i]-b2[i])); moved=Math.max(moved,Math.abs(a[i]-c[i])); }
            return [d, moved]; })()""" % STRIPE_MESHES)
    for name, cfg in [('twist', "{loops:0,twist:60}"), ('1 loop', "{twist:0,loops:1}"), ('2 loops', "{loops:2}"),
                      ('3 loops', "{loops:3}"), ('loops + twist', "{loops:2,twist:50}")]:
        d, moved = loop_diff(cfg)
        check('%s: animation loops seamlessly (phase 0 == 2pi)' % name, d < 1e-6, d)
        check('%s: animation actually moves the ribbon (phase pi differs)' % name, moved > 1e-3, moved)

    # all combos stay finite across sizes/tilts/positions at a few phases
    bad = ev(pg, """(function(){ var m=%s[0], bad=0;
        var combos=[]; for (var c=0;c<=3;c++) for (var sz=0;sz<=100;sz+=50) for (var t=0;t<=100;t+=50) combos.push([c,sz,t]);
        combos.forEach(function(k){ state.loopCount=k[0]; state.loopSize=k[1]; state.loopTilt=k[2]; state.twist=(k[2]);
          [0,1.3,2.9,4.4,6].forEach(function(ph){ rebuildRibbon(ph); var a=m.geometry.attrs.position.array;
            for (var i=0;i<a.length;i++) if (!isFinite(a[i]) || Math.abs(a[i])>50){ bad++; break; } }); });
        return bad; })()""" % STRIPE_MESHES)
    check('every size/tilt/count/twist combo is finite and bounded at several phases', bad == 0, bad)
    ctx.close()

    # ---------- UI: locking, undo, share link ----------
    ctx, pg = new_page(b, 1440, 900, '', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)"); settle(pg, 900)
    check('ui: note + loop controls hidden by default', not shown(pg, 'shapeNote') and not shown(pg, 'loopControls'))
    check('ui: stripes/flatten enabled by default', not dis(pg, '#stripeCountGroup .segment-btn') and not dis(pg, '#flattenToggle'))
    stripes(pg, 3); settle(pg, 200)
    slider(pg, 'twistSlider', 30); settle(pg, 200)
    check('ui: twist label', ev(pg, "document.getElementById('twistVal').textContent") == '30%')
    check('ui: twist forces 1 stripe and locks stripe buttons', S(pg)['settings']['stripes'] == 1 and all(
        ev(pg, "document.querySelector('#stripeCountGroup .segment-btn[data-count=\"%d\"]').disabled" % i) for i in (1, 2, 3)))
    check('ui: flatten toggle locked + dimmed', dis(pg, '#flattenToggle') and ev(pg, "document.getElementById('flattenToggle').closest('.toggle-row').classList.contains('is-locked')"))
    check('ui: note visible, gap hidden', shown(pg, 'shapeNote') and not shown(pg, 'stripeGapBlock'))
    stripes(pg, 2)
    check('ui: clicking stripes while shaped does nothing', S(pg)['settings']['stripes'] == 1)
    ev(pg, "(()=>{var t=document.getElementById('flattenToggle'); t.checked=true; t.dispatchEvent(new Event('change',{bubbles:true}));})()")
    check('ui: flatten can\'t be switched on while shaped', S(pg)['settings']['flatten'] is False and not ev(pg, "document.getElementById('flattenToggle').checked"))
    slider(pg, 'twistSlider', 0); settle(pg, 200)
    check('ui: twist 0 unlocks, label says Off', not dis(pg, '#stripeCountGroup .segment-btn') and not dis(pg, '#flattenToggle')
          and ev(pg, "document.getElementById('twistVal').textContent") == 'Off' and not shown(pg, 'shapeNote'))
    loops(pg, 2); settle(pg, 200)
    check('ui: loops show size/position/tilt and lock', shown(pg, 'loopControls') and dis(pg, '#flattenToggle') and S(pg)['settings']['loops'] == 2)
    slider(pg, 'loopSizeSlider', 80); slider(pg, 'loopPositionSlider', 25); slider(pg, 'loopTiltSlider', 90); settle(pg, 200)
    st = S(pg)['settings']
    check('ui: loop sliders write state', (st['loopSize'], st['loopPosition'], st['loopTilt']) == (80, 25, 90), st)
    check('ui: loop segment pressed state', ev(pg, "document.querySelector('#loopCountGroup .segment-btn[data-count=\"2\"]').getAttribute('aria-pressed')") == 'true')

    # undo/redo across a locking change
    loops(pg, 0); settle(pg, 900)
    stripes(pg, 2); settle(pg, 900)
    slider(pg, 'twistSlider', 40); settle(pg, 900)
    st = S(pg)['settings']
    check('hist setup: twist 40, stripes forced to 1', st['twist'] == 40 and st['stripes'] == 1, st)
    click(pg, '#undoBtn'); settle(pg, 400)
    st = S(pg)['settings']
    check('hist: undo twist restores twist 0 AND the 2 stripes', st['twist'] == 0 and st['stripes'] == 2, st)
    check('hist: UI unlocked after undo', not dis(pg, '#stripeCountGroup .segment-btn') and not shown(pg, 'shapeNote'))
    click(pg, '#redoBtn'); settle(pg, 400)
    st = S(pg)['settings']
    check('hist: redo reapplies twist and the 1-stripe lock', st['twist'] == 40 and st['stripes'] == 1, st)
    check('hist: UI locked after redo', dis(pg, '#flattenToggle') and shown(pg, 'shapeNote'))

    # share link round trip
    slider(pg, 'twistSlider', 25); loops(pg, 3)
    slider(pg, 'loopSizeSlider', 70); slider(pg, 'loopPositionSlider', 35); slider(pg, 'loopTiltSlider', 85); settle(pg, 300)
    url = ev(pg, "buildShareURL()")
    hashpart = url[url.index('#'):]
    ctx2, pg2 = new_page(b, 1440, 900, hashpart, errs)
    ev(pg2, "window.RibbonStudio.whenReady(8000)"); settle(pg2, 900)
    st = S(pg2)['settings']
    check('share: shape settings round-trip', (st['twist'], st['loops'], st['loopSize'], st['loopPosition'], st['loopTilt']) == (25, 3, 70, 35, 85), st)
    check('share: UI reflects them and is locked', ev(pg2, "document.getElementById('twistVal').textContent") == '25%' and shown(pg2, 'loopControls')
          and dis(pg2, '#flattenToggle') and dis(pg2, '#stripeCountGroup .segment-btn') and shown(pg2, 'shapeNote'))
    # hostile/old links: stripes+flatten together with a shape must be forced off
    forged = ev(pg, "(function(){ var j={tw:30,lc:0,sc:3,fl:1}; return '#s=' + encodeSharePayload(j); })()")
    ctx3, pg3 = new_page(b, 1440, 900, forged, errs)
    ev(pg3, "window.RibbonStudio.whenReady(8000)"); settle(pg3, 900)
    st = S(pg3)['settings']
    check('share: stripes/flatten in a shaped link are forced off', st['twist'] == 30 and st['stripes'] == 1 and st['flatten'] is False, st)
    old = ev(pg, "(function(){ return '#s=' + encodeSharePayload({sc:3}); })()")
    ctx4, pg4 = new_page(b, 1440, 900, old, errs)
    ev(pg4, "window.RibbonStudio.whenReady(8000)"); settle(pg4, 900)
    st = S(pg4)['settings']
    check('share: links from before v2.0.0 still load (3 stripes, no shape)', st['stripes'] == 3 and st['twist'] == 0 and st['loops'] == 0, st)
    for c in (ctx2, ctx3, ctx4): c.close()

    check('no page errors', not errs, errs[:3])
    b.close()

import harness as H2
bad = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(bad)))
if bad: print('FAILED: ' + '; '.join('%s :: %s' % (n, d) for n, ok, d in bad)); sys.exit(1)
