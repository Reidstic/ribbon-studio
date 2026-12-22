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

