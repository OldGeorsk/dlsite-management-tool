import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright
from mock_api import respond

base = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--lang", choices=["zh-CN", "en"], default="zh-CN")
lang = parser.parse_args().lang
output = base / "en" if lang == "en" else base
output.mkdir(exist_ok=True)
static = base.parents[2] / "static"
works = json.loads((base / "samples.json").read_text("utf8"))
origin = "https://preview.invalid"
for i, work in enumerate(works):
    work["cover_url"] = f"{origin}/art/{i}"

def art(i):
    sky, light, ink = ("304065 f5a389 162442", "408582 f7e6ae 163d47",
        "995466 ffd3a5 472b4a", "485580 bfb5ef 212245",
        "ae693d f9cf84 502c32", "30739b bde6df 173351")[i%6].split()
    x = 300 + i*47%205
    hills = "".join(f'<path fill="#{ink}" opacity="{a}" d="M0 {y} Q{u} {y-170} 320 {y-30} T640 {y-75}V480H0Z"/>'
        for a,y,u in [(.35,350,x-310),(.65,420,600-x),(1,488,x-230)])
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <linearGradient id="g" x2="0" y2="1"><stop stop-color="#{sky}"/><stop offset=".84" stop-color="#{light}"/></linearGradient>
    <rect width="640" height="480" fill="url(#g)"/>
    <circle cx="{x}" cy="{210+i*31%100}" r="{65+i*19%48}" fill="#fff5ce"/>
    {hills}
    <g fill="white"><text x="36" y="62" font-family="Georgia" font-size="21">SOUND   /   {i+1:02}</text>
    <text x="32" y="137" font-family="Yu Mincho,serif" font-size="{min(39,560//len(works[i]["official_title"]))}" font-weight="bold">{works[i]['official_title']}</text></g></svg>"""

def route(r):
    url = urlsplit(r.request.url)
    path = url.path
    if url.netloc != "preview.invalid" :
        return r.abort()
    if path == "/api/web-ui":
        return r.fulfill(status=204)
    if r.request.method != "GET" and not (
        path == "/api/scan-roots" and r.request.method == "POST"
        and r.request.post_data_json.get("action") == "list"
    ):
        return r.abort()
    if path == "/":
        return r.fulfill(path=static/"index.html")
    if path in ("/static/"+f for f in ["styles.css","library.css","app.js","library.js","i18n.js"]):
        return r.fulfill(path=static/Path(path).name)
    if path.startswith("/art/"):
        return r.fulfill(content_type="image/svg+xml", body=art(int(path[5:])))
    if path in ["/api/works","/api/session","/api/scan-roots"]:
        return r.fulfill(json=respond(path,parse_qs(url.query),works))
    print("blocked",path)
    r.abort()

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    p = browser.new_page(viewport=dict(width=1536,height=960),locale="zh-CN",service_workers="block")
    p.set_default_timeout(4000)
    p.on("pageerror",lambda e: print(e))
    p.route("**/*",route)
    p.goto(origin)
    def snap(name):
        p.mouse.move(0,0)
        p.wait_for_timeout(750)
        assert "Failed to fetch" not in p.locator("body").inner_text()
        print(name)
        assert p.locator("html").get_attribute("lang") == lang
        p.screenshot(path=output/(name+".png"))
    title = p.locator("[data-work-title]:visible").first
    title.wait_for()
    if lang == "en":
        p.click("[data-locale=en]")
        p.wait_for_selector("html[lang=en]")
    snap("01-library")
    p.click("[data-view=gallery]")
    snap("02-gallery")
    p.fill("#searchInput","雨音")
    snap("03-search")
    title.click()
    p.click("#pinDetails")
    snap("04-details")
    p.goto(origin+"/?demo=folders#folders")
    snap("05-folders")
    p.click("#addRootTrigger")
    snap("06-add")

    browser.close()


