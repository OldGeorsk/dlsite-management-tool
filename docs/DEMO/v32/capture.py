from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

OUT = Path("reports/v32-hd")
OUT.mkdir(parents=True, exist_ok=True)
titles = "雨の日の喫茶室 星の郵便屋と夜更けの手紙 波打ち際の小さな宿 木曜日の図書室 夏の終わりと風鈴の音 雲の上の時計修理店 雨宿りの古書店 眠れない夜の灯台 森の小さな焚き火 月明かりの散歩道 風の手紙 小さな水族館".split()
colors = "96646c 5b938d b77561 606980 c68c55 507778 7d6674 538b96 934758 484c83 9b7251 456387".split()
works = []
for i in range(24):
    rj = f'RJ{900000001+i}'
    title = titles[i%12]+(' Ⅱ' if i>=12 else '')
    works.append(dict(rj=rj, official_title=title,local_title=title, circle=['月灯り文庫','空色書店','風の庭'][i%3],
        voice_actors=['椿野こよみ','空瀬あおい','星野しおり','早川澪'][i%4],tags='ASMR 雨音 喫茶店 癒し' if i%6==0 else 'ASMR 耳かき 自然音',
        release_date=f'2026-09-{28-i:02}',rating_average=4.85-.03*(i%12),sales_count=12215-394*i,rating_count=2443-75*i,
        fetch_status='成功',local_paths=[('D:/Audio/' if not i else 'D:/AudioDemo/')+rj],cover_url=f'https://demo.invalid/art/{i}'))

def cover(i):
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 400 300">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#{colors[i%12]}"/><stop offset="1" stop-color="#ffda96"/></linearGradient></defs>
    <rect width="400" height="300" fill="url(#sky)"/>
    <text x="24" y="43" font-size="13" letter-spacing="2" fill="white" font-family="Arial">SOUND / {i+1:02}</text>
    <text x="24" y="84" font-size="21" fill="white" font-family="Yu Mincho" font-weight="bold">{works[i]['official_title']}</text>
    <circle cx="{185+i%3*32}" cy="175" r="72" fill="#fff5c9"/>
    <path d="M0 160 Q90 124 207 204 T400 148V300H0Z" fill="#{colors[i%12]}" opacity=".72"/>
    <path d="M0 194 Q80 160 185 222 T400 186V300H0Z" fill="#393644" opacity=".65"/>
    <path d="M0 300 Q85 198 181 263 T400 234V300Z" fill="#182632"/></svg>"""

def handle(route):
    path=urlsplit(route.request.url).path
    if path=='/': return route.fulfill(path='static/index.html')
    if path.startswith('/static/') and Path(path).name in assets:
        return route.fulfill(path='static/'+Path(path).name)
    if path.startswith('/art/'):
        return route.fulfill(body=cover(int(path.split('/')[-1])),content_type='image/svg+xml')
    if path=='/api/session': return route.fulfill(json={'token':'fictional'})
    if path=='/api/scan-roots':
        return route.fulfill(json={'roots':[dict(path='D:/'+name,work_count=n,scanned=True,enabled=True,exists=True) for name,n in [('AudioBackup',2),('AudioDemo',23)]], 'total_works':23})
    if path=='/api/works': return route.fulfill(json={'works':works[1:],'total_works':23,'matched_works':23})
    if path=='/api/player':
        names=['01 Window Rain.wav','02 Coffee.wav','03 Book.wav'] if lang=='en' else ['01 窗边的雨.wav','02 午后咖啡.wav','03 傍晚.wav']
        return route.fulfill(json={'sources':[dict(source='D:/Audio/RJ900000001',files=names)],'url':'mock','binding':1})
    route.abort()

assets={p.name for p in Path('static').glob('*') if p.suffix in {'.css','.js'}}
def capture(browser,lang):
    page=browser.new_page(viewport={'width':1280,'height':800},device_scale_factor=3.25,locale=lang,reduced_motion='reduce')
    page.set_default_timeout(4000)
    page.route('**/*',handle)
    page.on('pageerror',lambda e:print(e,flush=True))
    page.add_init_script(f"localStorage.setItem('dlsite-tool.locale','{lang}');"+"""
        window.Audio=class {
          paused=true;duration=206;currentTime=42;
          removeAttribute(){} load(){} pause(){} hasAttribute(){return true}
          async play(){this.paused=false;this.onloadedmetadata();this.onplay();this.ontimeupdate()}
        };
    """)
    page.goto('https://demo.invalid/')
    page.wait_for_function('state.loaded')
    page.add_style_tag(content='*{caret-color:transparent!important;animation:none!important;transition:none!important}')
    def snap(key,sel='body'):
        page.evaluate('document.activeElement.blur()')
        page.wait_for_timeout(180)
        page.evaluate("Promise.all([...document.images].filter(i=>i.getBoundingClientRect().width).map(i=>i.decode()))")
        b=page.locator(sel).first.bounding_box()
        print(lang,key,[round(v*.6) for v in b.values()] if b else None,flush=True)
        page.screenshot(path=OUT/f'{lang}-{key}.png')
    def show(q=''):
        page.evaluate("""([works,q])=>{
          state.works=works;state.totalWorks=24;state.matchedWorks=works.length;
          state.query={...emptyQuery(),q};state.view='gallery';
          state.facets=Object.fromEntries(Object.keys(facetMeta).map(k=>[k,[...new Set(works.flatMap(w=>[...workFacetValues(w,k)]))].map(name=>({name,count:1}))]));
          renderWorkbench(); renderWorks();
        }""",[[w for w in works if q in w['rj']+w['tags']],q])
    folder='[data-nav-view=folders]'
    page.evaluate('state.facets=Object.fromEntries(Object.keys(facetMeta).map(k=>[k,[...new Set(state.works.flatMap(w=>[...workFacetValues(w,k)]))].map(name=>({name,count:1}))]));renderWorkbench()')
    page.evaluate('renderWorks()')
    snap('list',folder)
    page.click(folder)
    snap('folders','#addRootTrigger')
    page.click('#addRootTrigger')
    snap('empty','#pathInput')
    page.fill('#pathInput',r'D:\Audio')
    snap('filled','#addRoot button[type=submit]')
    page.keyboard.press('Escape')
    page.click('#backToWorksBtn')
    page.wait_for_timeout(300)
    page.click('[data-view=gallery]')
    page.evaluate("state.roots.push({path:'D:/Audio',enabled:true,scanned:true,work_count:1})")
    show()
    page.click('[data-view=list]')
    snap('added','[data-work-row] td')
    page.click('[data-view=gallery]')
    snap('gallery','[data-view=gallery]')
    title='#worksGallery [data-work-title]'
    show('RJ900000001')
    snap('result',title)
    page.locator(title).first.click()
    snap('details','#openPlayer')
    page.keyboard.press('Escape')
    show()
    page.locator(title).first.click()
    snap('album','#openPlayer')
    page.click('#openPlayer')
    snap('tracks','.track')
    page.locator('.track').first.click()
    page.wait_for_timeout(200)
    page.evaluate("""() => {document.querySelector('#lyrics').innerHTML='<div style="color:#fffa00;font-size:24px;font-weight:bold;text-align:center;margin:auto">'+(I18n.locale==='en'?'Listen to the rain outside.':'听，窗外下雨了。')+'</div>'}""")
    snap('playing','#minimizePlayer')
    page.click('#minimizePlayer')
    snap('dock')
    page.reload()
    page.wait_for_function('state.loaded')
    page.click('[data-view=gallery]')
    show('雨音')
    snap('rain',title)
    page.locator(title).first.click()
    snap('pin','#pinDetails')
    page.click('#pinDetails')
    snap('pinned','#worksGallery li:nth-child(2) .work-cover')
    page.keyboard.press('ArrowDown')
    page.wait_for_function("state.detailWork.rj==='RJ900000007'")
    snap('next')
    page.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch()
    for lang in ('zh-CN','en'): capture(browser,lang)
    browser.close()
