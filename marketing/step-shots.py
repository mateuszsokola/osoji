"""Guide screenshots, rendered at 2x from the scenes in marketing/ (same source as the GIFs).
Run from the repo root: python3 marketing/step-shots.py site/media/steps. Needs: playwright, pillow."""
import threading,http.server,functools,sys,os,tempfile,io
from playwright.sync_api import sync_playwright
from PIL import Image
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True); R=os.getcwd()
root=tempfile.mkdtemp()
for f in os.listdir('web'): os.symlink(f'{R}/web/{f}',f'{root}/{f}')
for f in ('web','marketing'): os.symlink(f'{R}/{f}',f'{root}/{f}')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=root)); threading.Thread(target=srv.serve_forever,daemon=True).start()
# scene: [second, file name, what to outline, x, y, width, height]
S={'x-archive':[[3.6,'archive-1-find','#dlRow',594,80,632,340],[7.0,'archive-2-request','#req',594,80,632,240],[11.9,'archive-3-download','#req',594,80,632,240],[19.7,'archive-4-load','app [data-ob=load]',348,80,632,340]],
'x-api':[[3.4,'client-id-3-credits','#pay',399,284,640,300],[6.5,'client-id-2-create-app','#createGo',400,263,640,340],[14.9,'client-id-4-settings','#save',340,104,800,590],[16.4,'client-id-5-copy','#copy',362,282,716,300]],
'demo':[[5.2,'first-batch-2-ask','app #findB',309,0,702,439],[11.2,'first-batch-3-tick','app #toRemove',309,460,702,439],[13.7,'first-batch-4-delete','app #remove',398,246,640,400]],
'terminal':[[6.7,'terminal-2-ask','#tlines p:nth-child(3)',770,70,640,340],[11.0,'terminal-3-open','app .seg.on',290,0,1134,709],[16.0,'terminal-4-tick','app #toRemove',309,460,702,439]]}
MARK='''(s)=>{const a=s.startsWith("app "),e=a?App.current.$(s.slice(4)):document.querySelector(s);if(!e)return "MISSING "+s;
const k=a?App.current.scale:1,f=a?App.current.frame.getBoundingClientRect():{left:0,top:0},r=e.getBoundingClientRect(),full=s==="#dlRow",tall=r.height*k>70,p=full?-3:tall?10:5;
const m=document.createElement("div");m.id="mark";const h=r.height*k+2*p;
m.style.cssText=`position:absolute;z-index:99;box-sizing:border-box;border:3px solid #1d9bf0;left:${f.left+r.left*k-p}px;top:${f.top+r.top*k-p}px;width:${r.width*k+2*p}px;height:${h}px;border-radius:${full||tall?10:h/2}px`;
document.body.append(m);document.getElementById("cursor").style.display=document.getElementById("ring").style.display="none";return "ok"}'''
with sync_playwright() as p:
    br=p.chromium.launch()
    for s,shots in S.items():
        pg=br.new_page(viewport={'width':1440,'height':900},device_scale_factor=2)
        pg.goto(f'http://127.0.0.1:{srv.server_port}/marketing/{s}.html'); pg.wait_for_selector('body[data-ready]')
        at={x[0]:x for x in shots}
        for i in range(int(max(at)*10)+1):
            pg.evaluate(f'seek({i/10})')
            if i/10 in at:
                _,name,sel,x,y,w,h=at[i/10]; pg.wait_for_timeout(200); r=pg.evaluate(MARK,sel)
                im=Image.open(io.BytesIO(pg.screenshot(clip=dict(x=x,y=y,width=w,height=h)))).convert('RGB'); im.save(f'{OUT}/{name}.webp',quality=88,method=6)
                print(name,r,im.size,os.path.getsize(f'{OUT}/{name}.webp'))
                pg.evaluate('document.getElementById("mark")?.remove();document.getElementById("ring").style.display=""')
