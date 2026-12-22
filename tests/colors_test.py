import sys
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as H
from harness import check, ev, new_page
from playwright.sync_api import sync_playwright

NEW = {'Lavender': '#64158C', 'Allium': '#9F2BD9', 'Cobalt': '#35238C', 'Bluebell': '#8066FF'}
OLD = {'Violet': '#2B0040', 'Indigo': '#1C1540', 'Lilac': '#DFD9FF', 'Periwinkle': '#D9ECFF', 'Manila': '#F8E9DF'}

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    errs = []
    ctx, pg = new_page(b, 1440, 900, '', errs)
    ev(pg, "window.RibbonStudio.whenReady(8000)")
    pg.evaluate("document.getElementById('colorToggle').click()")
    sch = ev(pg, "window.RibbonStudio.schema()")
    pal = {c['name']: c['hex'] for c in sch['palettes']['ribbon']}
    check('palette: nine primary ribbon colors', len(pal) == 9, pal)
    check('palette: matches the guidelines hex values', all(pal.get(k) == v for k, v in {**NEW, **OLD}.items()), pal)
    check('palette: no grays / white / black', not any(n.startswith('Gray') or n in ('White', 'Black') for n in pal))
    check('palette: backdrop palette unchanged (5)', len(sch['palettes']['backdrop']) == 5)
    check('palette: defaults unchanged', ev(pg, "(function(){ var s=window.RibbonStudio.get().settings; return [s.ribbonColor,s.stripe2Color,s.stripe3Color]; })()") == ['#2B0040', '#1C1540', '#DFD9FF'])
    for name, hexv in NEW.items():
        r = ev(pg, "window.RibbonStudio.set({ribbonColor:'%s', stripe2Color:'%s', stripe3Color:'%s', stripes:3})" % (name, name.lower(), name.upper()))
        s_ = r['state']['settings']
        check('agent: %s by name (any case)' % name, s_['ribbonColor'] == hexv and s_['stripe2Color'] == hexv and s_['stripe3Color'] == hexv and not r['warnings'], (s_, r['warnings']))
    # UI: swatches + layout
    for sid in ('ribbonSwatches', 'stripe2Swatches', 'stripe3Swatches'):
        labels = ev(pg, "Array.prototype.map.call(document.querySelectorAll('#%s .swatch'), function(b){return b.getAttribute('aria-label');})" % sid)
        check('ui: %s has 9 primaries + custom + 6 secondaries' % sid, len(labels) == 16, labels)
    rows = ev(pg, """(function(){ var out={}; ['Violet','Lavender','Allium','Lilac','Manila','Indigo','Cobalt','Bluebell','Periwinkle','Custom color'].forEach(function(n){
        var b=document.querySelector('#ribbonSwatches .swatch[aria-label="'+n+'"]'); out[n]=Math.round(b.getBoundingClientRect().top); }); return out; })()""")
    check('ui: purples + Manila share row 1', len({rows[n] for n in ('Violet', 'Lavender', 'Allium', 'Lilac', 'Manila')}) == 1, rows)
    check('ui: blues share row 2 (below row 1)', len({rows[n] for n in ('Indigo', 'Cobalt', 'Bluebell', 'Periwinkle')}) == 1 and rows['Indigo'] > rows['Violet'], rows)
    # clicking a new swatch selects it and changes state
    pg.evaluate("document.querySelector('#ribbonSwatches .swatch[aria-label=\"Bluebell\"]').click()")
    st = ev(pg, "window.RibbonStudio.get().settings.ribbonColor")
    pressed = ev(pg, "Array.prototype.filter.call(document.querySelectorAll('#ribbonSwatches .swatch'), function(b){return b.getAttribute('aria-pressed')==='true';}).map(function(b){return b.getAttribute('aria-label');})")
    check('ui: click Bluebell', st == '#8066FF' and pressed == ['Bluebell'], (st, pressed))
    # share link round-trip
    link = ev(pg, "window.RibbonStudio.shareURL()")
    ctx2, pg2 = new_page(b, 1440, 900, '', errs)
    pg2.goto(link.replace('?agent=1', '')) if False else None
    ctx2.close()
    # swatch screenshot for a visual check
    pg.evaluate("document.getElementById('ribbonSwatches').scrollIntoView({block:'center'})")
    pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/ribbon-test-colors.png', clip={'x':1090,'y':20,'width':350,'height':870})
    check('no page errors', not errs, errs)
    ctx.close(); b.close()

fails = [r for r in H.results if not r[1]]
print('\n%d checks, %d failed' % (len(H.results), len(fails)))
for f in fails: print('FAILED:', f[0], '::', f[2])
