exec(open('agent_test.py').read().split("results = []")[0])
results=[]
exec("def check(name, cond, detail=''):\n    print(('PASS ' if cond else 'FAIL ')+name+((' :: '+str(detail)) if (detail and not cond) else ''))\n")
src=open('agent_test.py').read()
exec("def new_page"+src.split("def new_page")[1].split("def ev")[0])
def ev(pg,js): return pg.evaluate(js)
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    errs=[]
    ctx,pg=new_page(b,1440,900,'?agent=1',errs)
    ev(pg,"window.RibbonStudio.whenReady(8000)")
    m=ev(pg,"window.RibbonStudio.export({format:'pngseq', speed:2}).then(function(m){return m;},function(e){return {err:e.message};})")
    check('pngseq export through API', m.get('ok') and m['mime']=='application/zip' and m['bytes']>500, m)
    rd=ev(pg,"window.RibbonStudio.readExport({offset:0,length:8})")
    import base64
    check('pngseq is a zip', base64.b64decode(rd['base64'])[:2]==b'PK')
    # Figma refusal for video
    ev(pg,"window.RibbonStudio.export({format:'webm', speed:2})")
    u=ev(pg,"window.RibbonStudio.upload('https://upload.test/ok')")
    check('upload refuses video with explanation', u.get('ok') is False and 'Figma' in u.get('error',''), u)
    # preview does not disturb live state
    before=ev(pg,"JSON.stringify(window.RibbonStudio.get())")
    for i in range(3): ev(pg,"window.RibbonStudio.preview()")
    check('preview leaves state unchanged', before==ev(pg,"JSON.stringify(window.RibbonStudio.get())"))
    check('help() returns text', 'RibbonStudio' in ev(pg,"window.RibbonStudio.help()"))
    check('no page errors', not [e for e in errs if 'PAGEERROR' in e], errs[:3])
    b.close()
