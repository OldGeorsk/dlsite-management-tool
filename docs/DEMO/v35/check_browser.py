from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from markdown_it import MarkdownIt
from playwright.sync_api import sync_playwright
import re, sys
from PIL import Image, ImageSequence
files={}
for lang,readme in [('en','README.md'),('zh-CN','README.zh-CN.md')]:
    html=MarkdownIt('commonmark',{'html':True}).enable('table').render(Path(readme).read_text(encoding='utf8'))
    html=re.sub(r'<img src="https://img.shields.io/[^>]*>', '',html)
    pairs=re.findall(r'<a href="(docs/DEMO/[^"]+)"><img src="(docs/DEMO/[^"]+)"',html)
    assert len(pairs)==6
    for (gif,preview),name,n in zip(pairs,('1','2','3','4','5','browse'),(105,90,110,115,125,240)):
        assert gif==f'docs/DEMO/v32/{lang}/{name}.gif'
        assert preview==f'docs/DEMO/v35/{lang}/{name}.avif'
        with Image.open(gif) as original, Image.open(preview) as animation:
            assert original.size==(2560,1600) and original.n_frames==n
            assert animation.size==(800,500) and animation.n_frames==n
            for frame in ImageSequence.Iterator(animation):
                frame.load()
                assert frame.info['duration']==40
    print(lang, sum(Path(g).stat().st_size for g,_ in pairs),sum(Path(p).stat().st_size for _,p in pairs),flush=True)
    files['/'+lang]=('text/html; charset=utf-8',('''<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{font:16px/1.5 sans-serif;margin:auto;padding:16px;max-width:980px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{display:block;overflow:auto}</style>'''+html).encode())
    for url in re.findall(r'<img src="(docs/[^"]+)"',html):
        files['/'+url]=('image/svg+xml' if url.endswith('.svg') else 'image/avif',Path(url).read_bytes())
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path not in files:return self.send_error(404)
        mime,data=files[self.path]
        self.send_response(200)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
srv=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    b=pw.chromium.launch()
    for width in (390,1440,320,768):
        for lang in ('zh-CN','en'):
            for run in range(int(sys.argv[1]) if width in (390,1440) else 1):
                p=b.new_page(viewport={'width':width,'height':900},is_mobile=width<700,device_scale_factor=2 if width<700 else 1)
                c=p.context.new_cdp_session(p)
                c.send('Network.enable')
                c.send('Network.setCacheDisabled',{'cacheDisabled':True})
                c.send('Network.emulateNetworkConditions',dict(offline=False,latency=80,downloadThroughput=1250000,uploadThroughput=500000))
                p.goto(f'http://127.0.0.1:{srv.server_port}/'+lang)
                result=p.evaluate("""async()=>{
                  const imgs=[...document.querySelectorAll('img[src$=".avif"]')];
                  await Promise.all(imgs.map(i=>i.decode()));
                  const loads=imgs.map(i=>performance.getEntriesByName(i.src)[0].responseEnd);
                  const fit=imgs.every(i=>i.naturalWidth===800 && i.width===Math.min(800,innerWidth-32) && Math.abs(i.height-i.width*.625)<1 && Math.abs(i.x+i.width/2-innerWidth/2)<1);
                  return [imgs.length,fit,document.documentElement.scrollWidth<=innerWidth,imgs[0].width,Math.round(loads[0]),Math.round(Math.max(...loads)),Math.round(performance.now())]
                }""")
                print(width,lang,run,result,flush=True)
                assert result[:3]==[6,True,True]
                if not run and width==390:
                    target=p.locator('img[src$=".avif"]').first
                    shot=target.screenshot()
                    p.wait_for_timeout(650)
                    assert shot!=target.screenshot()
                p.close()
    b.close()
srv.shutdown()
