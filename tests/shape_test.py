# Ribbon styles (Waves / Twist / Loops, one at a time): settings, locking rules,
# undo/redo, share links, seamless animation, and a sanity check of the geometry. Like the other suites this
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

    # ---------- agent API: schema, defaults, one style at a time ----------
    ctx, pg = new_page(b, 1440, 900, '?agent=1', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    sch = ev(pg, "window.RibbonStudio.schema()")
    keys = [s['key'] for s in sch['settings']] if isinstance(sch, dict) else [s['key'] for s in sch]
    for k in ('shape', 'twist', 'loops', 'loopSize', 'loopPosition'):
        check('schema has ' + k, k in keys)
    check('schema no longer has loopTilt', 'loopTilt' not in keys)
    st = S(pg)['settings']
    check('defaults: waves, twist 50, loops 1, size 50, position 50',
          (st['shape'], st['twist'], st['loops'], st['loopSize'], st['loopPosition']) == ('waves', 50, 1, 50, 50), st)
    ev(pg, "window.RibbonStudio.set({stripes:3, flatten:false})"); settle(pg, 200)
    check('3 stripes in waves', S(pg)['settings']['stripes'] == 3)
    ev(pg, "window.RibbonStudio.set({shape:'twist'})"); settle(pg, 200)
    st = S(pg)['settings']
    check('twist style forces 1 stripe', st['shape'] == 'twist' and st['stripes'] == 1, st)
    ev(pg, "window.RibbonStudio.set({stripes:2})"); settle(pg, 200)
    check("stripes can't be set in twist", S(pg)['settings']['stripes'] == 1)
    ev(pg, "window.RibbonStudio.set({flatten:true})"); settle(pg, 200)
    check("flatten can't be set in twist", S(pg)['settings']['flatten'] is False)
    ev(pg, "window.RibbonStudio.set({shape:'waves'})"); settle(pg, 200)
    ev(pg, "window.RibbonStudio.set({stripes:2})"); settle(pg, 200)
    check('stripes work again in waves (1 stripe kept, not restored)', S(pg)['settings']['stripes'] == 2)
    ev(pg, "window.RibbonStudio.set({flatten:true})"); settle(pg, 200)
    ev(pg, "window.RibbonStudio.set({shape:'loops', loops:2, loopSize:70, loopPosition:30})"); settle(pg, 200)
    st = S(pg)['settings']
    check('loops style turns flatten off and forces 1 stripe', st['shape'] == 'loops' and st['flatten'] is False and st['stripes'] == 1, st)
    check('loop values applied', (st['loops'], st['loopSize'], st['loopPosition']) == (2, 70, 30), st)
    ev(pg, "window.RibbonStudio.set({shape:'waves', stripes:3})"); settle(pg, 200)
    st = S(pg)['settings']
    check('one call can leave a style and set stripes (shape applies first)', st['shape'] == 'waves' and st['stripes'] == 3, st)
    ev(pg, "window.RibbonStudio.set({twist:500, loops:9})")
    st = S(pg)['settings']
    check('out-of-range values clamp', st['loops'] == 3 and st['twist'] == 100, st)
    r = ev(pg, "window.RibbonStudio.set({shape:'bows'})")
    check('bad style name is rejected, style unchanged', S(pg)['settings']['shape'] == 'waves')

    # ---------- geometry ----------
    ev(pg, "window.RibbonStudio.set({shape:'waves', twist:50, loops:1, stripes:1, waviness:40, width:45, thickness:40})"); settle(pg, 300)
    def snap():
        return ev(pg, "(function(){ var m=%s[0]; return Array.prototype.slice.call(m.geometry.attrs.position.array); })()" % STRIPE_MESHES)
    def stats(arr):
        xs=arr[0::3]; ys=arr[1::3]; zs=arr[2::3]
        return dict(finite=all(abs(v) < 1e6 for v in arr), box=max(abs(v) for v in xs+ys+zs))
    flat = snap()
    check('waves geometry finite', stats(flat)['finite'])
    shapes = {}
    for name in ('twist', 'loops'):
        ev(pg, "window.RibbonStudio.set({shape:'%s'})" % name); settle(pg, 300)
        shapes[name] = snap()
        st_ = stats(shapes[name])
        check('%s geometry finite and inside a sane box' % name, st_['finite'] and st_['box'] < 9, st_)
        check('%s changes the shape' % name, shapes[name] != flat)
        check('%s: one stripe mesh visible' % name, ev(pg, "%s.filter(function(m){return m.visible;}).length" % STRIPE_MESHES) == 1)
        n = ev(pg, """(function(){ var m=%s[0], nn=m.geometry.attrs.normal.array, o=true;
            for (var k=0;k<nn.length;k+=3){ var l=Math.sqrt(nn[k]*nn[k]+nn[k+1]*nn[k+1]+nn[k+2]*nn[k+2]); if (Math.abs(l-1)>1e-3) o=false; }
            var bad=0; for (var j=0;j<201;j++){ var b0=j*12; for (var c=0;c<3;c++) if (Math.abs(nn[b0+c]-nn[b0+6+c])>1e-6) bad++; }
            return [o,bad]; })()""" % STRIPE_MESHES)
        check('%s: normals unit length' % name, n[0])
        check('%s: back-face (bottom) normals equal the top ones' % name, n[1] == 0, n)
    check('twist and loops differ from each other', shapes['twist'] != shapes['loops'])

    # Loops are a flat track: the band's width never rolls. The "right" direction of every
    # section stays (almost) in the xz plane, i.e. its y component is ~0 all along the ribbon.
    ev(pg, "window.RibbonStudio.set({shape:'loops', loops:3, loopSize:80})"); settle(pg, 300)
    ymax = ev(pg, """(function(){ var m=%s[0], P=m.geometry.attrs.position.array, worst=0;
        for (var j=0;j<201;j++){ var b0=j*12; var dy = P[b0+1]-P[b0+4]; var dx=P[b0]-P[b0+3], dz=P[b0+2]-P[b0+5];
          var w=Math.sqrt(dx*dx+dy*dy+dz*dz); worst=Math.max(worst, Math.abs(dy)/w); } return worst; })()""" % STRIPE_MESHES)
    check('loops: the ribbon never rolls (edge-to-edge direction stays level)', ymax < 1e-3, ymax)

    # seamless animation: phase 0 == 2pi for every style, and the style actually moves at pi/2
    def anim(cfg):
        ev(pg, "window.RibbonStudio.set(%s)" % cfg); settle(pg, 200)
        return ev(pg, """(function(){ var m=%s[0];
            rebuildRibbon(0); var a=Array.prototype.slice.call(m.geometry.attrs.position.array);
            rebuildRibbon(2*Math.PI); var b2=Array.prototype.slice.call(m.geometry.attrs.position.array);
            rebuildRibbon(Math.PI/2); var c=Array.prototype.slice.call(m.geometry.attrs.position.array);
            var d=0, moved=0; for (var i=0;i<a.length;i++){ d=Math.max(d,Math.abs(a[i]-b2[i])); moved=Math.max(moved,Math.abs(a[i]-c[i])); }
            return [d, moved]; })()""" % STRIPE_MESHES)
    for name, cfg in [('waves', "{shape:'waves'}"), ('twist', "{shape:'twist'}"), ('1 loop', "{shape:'loops',loops:1}"),
                      ('2 loops', "{loops:2}"), ('3 loops', "{loops:3}")]:
        d, moved = anim(cfg)
        check('%s: animation loops seamlessly (phase 0 == 2pi)' % name, d < 1e-6, d)
        check('%s: animation moves the ribbon (phase pi/2 differs)' % name, moved > 1e-3, moved)

    bad = ev(pg, """(function(){ var m=%s[0], bad=0, combos=[];
        for (var c=1;c<=3;c++) for (var sz=0;sz<=100;sz+=50) for (var ps=0;ps<=100;ps+=50) for (var w=0;w<=100;w+=50) combos.push([c,sz,ps,w]);
        state.shape='loops';
        combos.forEach(function(k){ state.loopCount=k[0]; state.loopSize=k[1]; state.loopPosition=k[2]; state.widthPercent=k[3];
          [0,1.3,2.9,4.4,6].forEach(function(ph){ rebuildRibbon(ph); var a=m.geometry.attrs.position.array;
            for (var i=0;i<a.length;i++) if (!isFinite(a[i]) || Math.abs(a[i])>50){ bad++; break; } }); });
        state.shape='twist';
        [0,25,50,100].forEach(function(t){ state.twist=t; [0,1.3,2.9,4.4,6].forEach(function(ph){ rebuildRibbon(ph); var a=m.geometry.attrs.position.array;
            for (var i=0;i<a.length;i++) if (!isFinite(a[i]) || Math.abs(a[i])>50){ bad++; break; } }); });
        return bad; })()""" % STRIPE_MESHES)
    check('every loop/twist combination is finite and bounded at several phases', bad == 0, bad)
    ctx.close()

    # ---------- UI: one style at a time, locks, undo, share link ----------
    ctx, pg = new_page(b, 1440, 900, '', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)"); settle(pg, 900)
    def shape_btn(n): click(pg, '#shapeGroup .segment-btn[data-shape="%s"]' % n)
    check('ui: Waves is selected and only its controls show',
          ev(pg, "document.querySelector('#shapeGroup .segment-btn[data-shape=\"waves\"]').getAttribute('aria-pressed')") == 'true'
          and shown(pg, 'wavesControls') and not shown(pg, 'twistControls') and not shown(pg, 'loopControls') and not shown(pg, 'shapeNote'))
    check('ui: stripes/flatten enabled in waves', not dis(pg, '#stripeCountGroup .segment-btn') and not dis(pg, '#flattenToggle'))
    stripes(pg, 3); settle(pg, 200)
    shape_btn('twist'); settle(pg, 200)
    check('ui: Twist shows only twist controls', shown(pg, 'twistControls') and not shown(pg, 'wavesControls') and not shown(pg, 'loopControls'))
    check('ui: style caption changes', 'twist' in ev(pg, "document.getElementById('shapeCaption').textContent").lower())
    check('ui: twist forces 1 stripe and locks stripe buttons', S(pg)['settings']['stripes'] == 1 and all(
        ev(pg, "document.querySelector('#stripeCountGroup .segment-btn[data-count=\"%d\"]').disabled" % i) for i in (1, 2, 3)))
    check('ui: flatten toggle locked + dimmed', dis(pg, '#flattenToggle') and ev(pg, "document.getElementById('flattenToggle').closest('.toggle-row').classList.contains('is-locked')"))
    check('ui: note visible, gap hidden', shown(pg, 'shapeNote') and not shown(pg, 'stripeGapBlock'))
    slider(pg, 'twistSlider', 80); settle(pg, 200)
    check('ui: twist slider writes state + label', S(pg)['settings']['twist'] == 80 and ev(pg, "document.getElementById('twistVal').textContent") == '80%')
    stripes(pg, 2)
    check('ui: clicking stripes in twist does nothing', S(pg)['settings']['stripes'] == 1)
    ev(pg, "(()=>{var t=document.getElementById('flattenToggle'); t.checked=true; t.dispatchEvent(new Event('change',{bubbles:true}));})()")
    check("ui: flatten can't be switched on in twist", S(pg)['settings']['flatten'] is False and not ev(pg, "document.getElementById('flattenToggle').checked"))
    shape_btn('loops'); settle(pg, 200)
    check('ui: Loops shows only loop controls; Reroll hidden', shown(pg, 'loopControls') and not shown(pg, 'twistControls') and not shown(pg, 'wavesControls')
          and ev(pg, "document.getElementById('rerollBtn').closest('.control-block').style.display") == 'none')
    loops(pg, 3); slider(pg, 'loopSizeSlider', 80); slider(pg, 'loopPositionSlider', 25); settle(pg, 200)
    st = S(pg)['settings']
    check('ui: loop controls write state', (st['shape'], st['loops'], st['loopSize'], st['loopPosition']) == ('loops', 3, 80, 25), st)
    check('ui: loop count segment pressed state', ev(pg, "document.querySelector('#loopCountGroup .segment-btn[data-count=\"3\"]').getAttribute('aria-pressed')") == 'true')
    shape_btn('waves'); settle(pg, 200)
    check('ui: back in Waves, everything unlocked', not dis(pg, '#stripeCountGroup .segment-btn') and not dis(pg, '#flattenToggle')
          and not shown(pg, 'shapeNote') and not shown(pg, 'loopControls') and shown(pg, 'wavesControls'))

    # undo/redo across a locking change
    stripes(pg, 2); settle(pg, 900)
    shape_btn('twist'); settle(pg, 900)
    st = S(pg)['settings']
    check('hist setup: twist style, stripes forced to 1', st['shape'] == 'twist' and st['stripes'] == 1, st)
    click(pg, '#undoBtn'); settle(pg, 400)
    st = S(pg)['settings']
    check('hist: undo restores Waves AND the 2 stripes', st['shape'] == 'waves' and st['stripes'] == 2, st)
    check('hist: UI unlocked after undo', not dis(pg, '#stripeCountGroup .segment-btn') and not shown(pg, 'shapeNote') and shown(pg, 'wavesControls'))
    click(pg, '#redoBtn'); settle(pg, 400)
    st = S(pg)['settings']
    check('hist: redo reapplies Twist and the lock', st['shape'] == 'twist' and st['stripes'] == 1 and dis(pg, '#flattenToggle'), st)

    # share link round trip
    shape_btn('loops'); loops(pg, 2)
    slider(pg, 'loopSizeSlider', 70); slider(pg, 'loopPositionSlider', 35); slider(pg, 'twistSlider', 25); settle(pg, 300)
    url = ev(pg, "buildShareURL()")
    ctx2, pg2 = new_page(b, 1440, 900, url[url.index('#'):], errs)
    ev(pg2, "window.RibbonStudio.whenReady(8000)"); settle(pg2, 900)
    st = S(pg2)['settings']
    check('share: style settings round-trip', (st['shape'], st['loops'], st['loopSize'], st['loopPosition'], st['twist']) == ('loops', 2, 70, 35, 25), st)
    check('share: UI shows Loops and is locked', shown(pg2, 'loopControls') and not shown(pg2, 'wavesControls') and dis(pg2, '#flattenToggle')
          and dis(pg2, '#stripeCountGroup .segment-btn') and shown(pg2, 'shapeNote'))
    forged = ev(pg, "'#s=' + encodeSharePayload({md:'twist',sc:3,fl:1})")
    ctx3, pg3 = new_page(b, 1440, 900, forged, errs)
    ev(pg3, "window.RibbonStudio.whenReady(8000)"); settle(pg3, 900)
    st = S(pg3)['settings']
    check('share: stripes/flatten in a twist/loops link are forced off', st['shape'] == 'twist' and st['stripes'] == 1 and st['flatten'] is False, st)
    old = ev(pg, "'#s=' + encodeSharePayload({sc:3})")
    ctx4, pg4 = new_page(b, 1440, 900, old, errs)
    ev(pg4, "window.RibbonStudio.whenReady(8000)"); settle(pg4, 900)
    st = S(pg4)['settings']
    check('share: links from before styles existed load as Waves with 3 stripes', st['shape'] == 'waves' and st['stripes'] == 3, st)
    v200 = ev(pg, "'#s=' + encodeSharePayload({tw:30,lc:2,ls:60,lp:40,lt:90,sc:1})")
    ctx5, pg5 = new_page(b, 1440, 900, v200, errs)
    ev(pg5, "window.RibbonStudio.whenReady(8000)"); settle(pg5, 900)
    st = S(pg5)['settings']
    check('share: a 2.0.0 link (loops, no style key) opens as Loops', st['shape'] == 'loops' and st['loops'] == 2 and st['loopSize'] == 60, st)
    v200b = ev(pg, "'#s=' + encodeSharePayload({tw:30,lc:0,sc:1})")
    ctx6, pg6 = new_page(b, 1440, 900, v200b, errs)
    ev(pg6, "window.RibbonStudio.whenReady(8000)"); settle(pg6, 900)
    st = S(pg6)['settings']
    check('share: a 2.0.0 twist-only link opens as Twist', st['shape'] == 'twist' and st['twist'] == 30, st)
    for c in (ctx2, ctx3, ctx4, ctx5, ctx6): c.close()

    check('no page errors', not errs, errs[:3])
    b.close()

bad = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(bad)))
if bad: print('FAILED: ' + '; '.join('%s :: %s' % (n, d) for n, ok, d in bad)); sys.exit(1)
