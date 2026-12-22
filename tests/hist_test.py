import sys, base64, json
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev, new_page
from playwright.sync_api import sync_playwright
import bg_test_common as C

def settle(pg, ms=650): pg.wait_for_timeout(ms)
def S(pg): return ev(pg, "window.RibbonStudio.get()")
def slider(pg, id_, v, release=True):
    pg.evaluate("(a)=>{var e=document.getElementById(a[0]); e.value=a[1]; e.dispatchEvent(new Event('input',{bubbles:true})); }", [id_, v])
    if release: pg.evaluate("(id)=>document.getElementById(id).dispatchEvent(new Event('change',{bubbles:true}))", id_)
def btn_state(pg): return ev(pg, "[document.getElementById('undoBtn').disabled, document.getElementById('redoBtn').disabled]")
def click(pg, id_): pg.evaluate("(id)=>document.getElementById(id).click()", id_)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    errs = []
    ctx, pg = new_page(b, 1440, 900, '', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    settle(pg, 900)
    check('hist: buttons exist, nothing to undo at start', btn_state(pg) == [True, True], btn_state(pg))
    w0 = S(pg)['settings']['width']

    # --- slider: many input events = one step ---
    for v in (50, 55, 60, 70, 80): slider(pg, 'widthSlider', v, release=False)
    slider(pg, 'widthSlider', 80)
    settle(pg)
    check('hist: slider edit enables undo', btn_state(pg)[0] is False, btn_state(pg))
    click(pg, 'undoBtn')
    st = S(pg)['settings']
    check('hist: one undo reverts the whole slider drag', st['width'] == w0, (st['width'], w0))
    check('hist: slider + label follow undo', ev(pg, "document.getElementById('widthSlider').value") == str(w0) and ev(pg, "document.getElementById('widthVal').textContent") == '%d%%' % w0)
    check('hist: redo available after undo', btn_state(pg) == [True, False], btn_state(pg))
    settle(pg, 900)
    check('hist: restoring does not create a new step (redo still there)', btn_state(pg)[1] is False, btn_state(pg))
    click(pg, 'redoBtn')
    check('hist: redo reapplies', S(pg)['settings']['width'] == 80)
    check('hist: redo disabled at the end', btn_state(pg)[1] is True)

    # --- undo immediately after an edit (before the quiet period) ---
    slider(pg, 'wavinessSlider', 10)
    click(pg, 'undoBtn')
    check('hist: instant undo undoes the just-made edit', S(pg)['settings']['waviness'] == 55 and S(pg)['settings']['width'] == 80, S(pg)['settings'])
    settle(pg)

    # --- a new edit after undo clears redo ---
    slider(pg, 'glossSlider', 20)
    settle(pg)
    check('hist: new edit drops the redo tail', btn_state(pg)[1] is True, btn_state(pg))

    # --- swatch / stripes / ratio / toggles ---
    c0 = S(pg)['settings']['ribbonColor']
    pg.evaluate("document.querySelectorAll('#ribbonSwatches .swatch')[3].click()")
    settle(pg)
    c1 = S(pg)['settings']['ribbonColor']
    check('hist: swatch changed color', c1 != c0)
    click(pg, 'undoBtn')
    check('hist: undo ribbon color', S(pg)['settings']['ribbonColor'] == c0)
    click(pg, 'redoBtn')
    check('hist: redo ribbon color', S(pg)['settings']['ribbonColor'] == c1)
    pg.evaluate("document.querySelector('#stripeCountGroup .segment-btn[data-count=\"3\"]').click()")
    settle(pg)
    click(pg, 'undoBtn')
    check('hist: undo stripe count (and its UI)', S(pg)['settings']['stripes'] == 1 and ev(pg, "document.querySelector('#stripeCountGroup .segment-btn[aria-pressed=\"true\"]').getAttribute('data-count')") == '1')
    pg.evaluate("document.querySelector('#exportRatioGroup .segment-btn[data-ratio=\"16:9\"]').click()")
    settle(pg, 2600)
    click(pg, 'undoBtn')
    check('hist: undo export ratio', S(pg)['settings']['ratio'] == '1:1')
    pg.evaluate("document.getElementById('shadingToggle').click()")
    settle(pg)
    sh0 = S(pg)['settings']['shine']
    click(pg, 'undoBtn')
    check('hist: undo shine toggle', S(pg)['settings']['shine'] != sh0 and ev(pg, "document.getElementById('shadingToggle').checked") == S(pg)['settings']['shine'])
    t0 = S(pg)['settings']['thickness']
    slider(pg, 'thicknessSlider', 85 if t0 != 85 else 20)
    settle(pg)
    check('hist: thickness edit is a step', S(pg)['settings']['thickness'] != t0)
    click(pg, 'undoBtn')
    check('hist: undo thickness', S(pg)['settings']['thickness'] == t0 and ev(pg, "document.getElementById('thicknessSlider').value") == str(t0))
    seed0 = S(pg)['settings']['seed']
    pg.evaluate("document.getElementById('rerollBtn').click()")
    settle(pg)
    seed1 = S(pg)['settings']['seed']
    click(pg, 'undoBtn')
    check('hist: undo reroll restores the exact seed', seed1 != seed0 and S(pg)['settings']['seed'] == seed0, (seed0, seed1, S(pg)['settings']['seed']))
    # flatten
    pg.evaluate("document.getElementById('flattenToggle').click()")
    settle(pg)
    click(pg, 'undoBtn')
    check('hist: undo flatten', S(pg)['settings']['flatten'] is False and ev(pg, "document.getElementById('flattenToggle').checked") is False)

    # --- camera: drag, wheel, buttons ---
    v0 = S(pg)['view']
    pg.mouse.move(500, 450); pg.mouse.down(); pg.mouse.move(640, 410, steps=8); pg.mouse.up()
    settle(pg, 1500)
    v1 = S(pg)['view']
    check('hist: camera moved by drag', abs(v1['yaw'] - v0['yaw']) > 1, (v0, v1))
    check('hist: one step for the drag', btn_state(pg)[0] is False)
    click(pg, 'undoBtn')
    v2 = S(pg)['view']
    check('hist: undo camera drag', abs(v2['yaw'] - v0['yaw']) < 0.2 and abs(v2['pitch'] - v0['pitch']) < 0.2, (v0, v2))
    click(pg, 'redoBtn')
    v3 = S(pg)['view']
    check('hist: redo camera drag', abs(v3['yaw'] - v1['yaw']) < 0.2 and abs(v3['pitch'] - v1['pitch']) < 0.2, (v1, v3))
    pg.mouse.move(500, 450)
    for _ in range(4): pg.mouse.wheel(0, -120)
    settle(pg, 900)
    z1 = S(pg)['view']['zoom']
    click(pg, 'undoBtn')
    check('hist: undo wheel zoom (one step)', S(pg)['view']['zoom'] < z1 - 0.5 and abs(S(pg)['view']['yaw'] - v1['yaw']) < 0.2, (z1, S(pg)['view']))
    pg.evaluate("document.getElementById('yawLeftBtn').click()")
    settle(pg, 1500)
    click(pg, 'undoBtn')
    check('hist: undo rotate button', abs(S(pg)['view']['yaw'] - v1['yaw']) < 0.5, (S(pg)['view'], v1))

    # --- keyboard ---
    slider(pg, 'wavinessSlider', 30); settle(pg)
    pg.keyboard.press('Control+z')
    check('hist: Ctrl+Z undoes', S(pg)['settings']['waviness'] == 55, S(pg)['settings']['waviness'])
    pg.keyboard.press('Control+Shift+z')
    check('hist: Ctrl+Shift+Z redoes', S(pg)['settings']['waviness'] == 30)
    pg.keyboard.press('Control+z'); pg.keyboard.press('Control+y')
    check('hist: Ctrl+Y redoes', S(pg)['settings']['waviness'] == 30)

    # --- background media: add, frame, shade, remove ---
    open('/tmp/bands.png', 'wb').write(base64.b64decode(ev(pg, C.IMG_JS).split(',')[1]))
    pg.evaluate("document.getElementById('bgMediaToggle').click()")
    check('bg: include backdrop is off before adding', ev(pg, "document.getElementById('includeBgToggle').checked") is False)
    pg.set_input_files('#bgFileInput', '/tmp/bands.png')
    pg.wait_for_function("document.getElementById('bgMediaControls').style.display==='block'", timeout=5000)
    settle(pg)
    check('bg: adding a background turns Include backdrop on', ev(pg, "document.getElementById('includeBgToggle').checked") is True)
    check('bg: it is state too', S(pg)['settings']['includeBackground'] is True)
    slider(pg, 'bgShadeSlider', -40); settle(pg)
    check('bg: shade slider label', ev(pg, "document.getElementById('bgShadeVal').textContent") == '−40%', ev(pg, "document.getElementById('bgShadeVal').textContent"))
    slider(pg, 'bgZoomSlider', 180); settle(pg)
    click(pg, 'undoBtn')
    check('hist: undo background zoom', S(pg)['settings']['bgZoom'] == 100 and S(pg)['settings']['bgShade'] == -40, S(pg)['settings'])
    click(pg, 'undoBtn')
    check('hist: undo background shade', S(pg)['settings']['bgShade'] == 0)
    click(pg, 'undoBtn')
    check('hist: undo adding the background removes it', S(pg)['background']['loaded'] is False and ev(pg, "document.getElementById('bgMediaControls').style.display") == 'none')
    check('hist: ...and Include backdrop returns to off', ev(pg, "document.getElementById('includeBgToggle').checked") is False)
    check('hist: live background layer gone', ev(pg, "!document.getElementById('canvas-container').classList.contains('has-bg-media')"))
    click(pg, 'redoBtn')
    check('hist: redo brings the background back', S(pg)['background']['loaded'] is True and S(pg)['background']['name'] == 'bands.png', S(pg)['background'])
    click(pg, 'redoBtn'); click(pg, 'redoBtn')
    check('hist: redo restores shade + zoom', S(pg)['settings']['bgShade'] == -40 and S(pg)['settings']['bgZoom'] == 180, S(pg)['settings'])
    live = ev(pg, "(function(){ var c=document.getElementById('bgCanvas'); var x=c.getContext('2d'); return Array.prototype.slice.call(x.getImageData(2,Math.floor(c.height/2),1,1).data); })()")
    settle(pg, 300)
    live = ev(pg, "(function(){ var c=document.getElementById('bgCanvas'); var x=c.getContext('2d'); return Array.prototype.slice.call(x.getImageData(2,Math.floor(c.height/2),1,1).data); })()")
    check('bg: live layer is darkened (green * 0.6 at left)', live[1] < 200 and live[1] > 80 and live[0] < 40, live)
    # remove then undo
    click(pg, 'bgRemoveBtn'); settle(pg)
    check('bg: Remove turned the auto-checked backdrop back off', ev(pg, "document.getElementById('includeBgToggle').checked") is False)
    click(pg, 'undoBtn')
    check('hist: undo Remove restores the background with its framing', S(pg)['background']['loaded'] and S(pg)['settings']['bgZoom'] == 180 and S(pg)['settings']['bgShade'] == -40 and ev(pg, "document.getElementById('includeBgToggle').checked") is True, S(pg))
    # stacking: renderer canvas must be above the background canvas
    order = ev(pg, "(function(){ document.getElementById('bgCanvas').style.pointerEvents='auto'; var r=document.getElementById('bgCanvas').getBoundingClientRect(); var els=document.elementsFromPoint(r.left+r.width/2, r.top+r.height/2).map(function(e){return e.id||e.tagName;}); document.getElementById('bgCanvas').style.pointerEvents=''; return els; })()")
    ri = [i for i, e in enumerate(order) if e == 'CANVAS']; bi = order.index('bgCanvas') if 'bgCanvas' in order else -1
    check('z-order: WebGL canvas paints above the background canvas', ri and bi > ri[0], order)

    # --- alpha mask + format ---
    pg.evaluate("var s=document.getElementById('exportFormat'); s.value='mp4'; s.dispatchEvent(new Event('change',{bubbles:true}))"); settle(pg)
    pg.evaluate("document.getElementById('alphaMaskToggle').click()"); settle(pg)
    check('alpha: on', S(pg)['settings']['alphaMask'] is True)
    click(pg, 'undoBtn')
    check('hist: undo alpha mask', S(pg)['settings']['alphaMask'] is False and ev(pg, "document.getElementById('alphaMaskToggle').checked") is False)
    click(pg, 'undoBtn')
    check('hist: undo format change', ev(pg, "document.getElementById('exportFormat').value") == 'png')
    check('hist: no page errors', not errs, errs)
    ctx.close()

    # --- agent mode: history off, no errors, API unchanged ---
    errs2 = []
    ctx, pg = new_page(b, 1440, 900, '?agent=1', errs2)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    ev(pg, "window.RibbonStudio.set({width: 70})"); settle(pg, 900)
    check('agent: undo stays disabled and idle', btn_state(pg) == [True, True], btn_state(pg))
    img = ev(pg, C.IMG_JS)
    r = pg.evaluate("(s)=>window.RibbonStudio.setBackground({src:s})", img)
    check('agent: setBackground ok', r.get('ok'), r)
    r = pg.evaluate("(s)=>window.RibbonStudio.set({bgShade:-50})", None)
    out, px = C.png_pixels(pg, {'format': 'png'}, [[20, 1024]])   # includeBackground defaults ON with a background
    check('agent: PNG includes the background by default when one is loaded', C.near(px[0], (0, 127, 0), 30), px)
    out, px = C.png_pixels(pg, {'format': 'png', 'includeBackground': False}, [[20, 1024]])
    check('agent: includeBackground:false still gives a transparent PNG', px[0][3] == 0, px)
    pg.evaluate("window.RibbonStudio.set({bgShade:50})")
    out, px = C.png_pixels(pg, {'format': 'png'}, [[20, 1024]])
    check('agent: lighten adds white (green -> pale)', px[0][0] > 90 and px[0][1] > 220, px)
    r = ev(pg, "window.RibbonStudio.set({bgShade: 500})")
    check('agent: bgShade clamps', r['state']['settings']['bgShade'] == 100 and any('bgShade' in w for w in r['warnings']), r['warnings'])
    check('agent: schema has bgShade', any(s_['key'] == 'bgShade' for s_ in ev(pg, "window.RibbonStudio.schema()")['settings']))
    ev(pg, "window.RibbonStudio.reset()")
    check('agent: reset zeroes bgShade and removes media', ev(pg, "window.RibbonStudio.get().settings.bgShade") == 0 and ev(pg, "window.RibbonStudio.get().background.loaded") is False)
    check('agent: no page errors', not errs2, errs2)
    ctx.close(); b.close()

fails = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(fails)))
for f in fails: print('FAILED:', f[0], '::', f[2])
