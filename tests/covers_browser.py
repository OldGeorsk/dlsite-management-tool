"""Chrome integration with local generated images and no remote requests."""
import sys
import tempfile
import threading
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from dlsite_tool import covers
from dlsite_tool.db import Store
from dlsite_tool.models import Work


def run(root, page):
    server.DB_PATH = root / "library.sqlite3"
    source = root / "RJ123456"
    source.mkdir()
    original = Image.new("RGB", (1600,1200), "#4e6276")
    ImageDraw.Draw(original).ellipse((170,180,1250,1100),fill="#f5e49c")
    original.save(source/"cover.png")
    Image.new("RGB",(680,500),"orange").save(source/"extra.png")
    imported = root/"external.png"
    Image.new("RGB",(400,600),"purple").save(imported)
    covers.download = lambda *_: original.resize((800,600))
    with Store(server.DB_PATH) as store:
        store.upsert_scanned([Work("RJ123456", local_title="测试专辑",local_paths=[str(source)])])
        store.update_metadata(Work("RJ123456", cover_url="https://img.dlsite.jp/demo.jpg",
                                   tags="音声",voice_actors="测试声优"))
    http = server.WebUIServer(0)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    url = f"http://127.0.0.1:{http.server_port}"
    errors = []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    click = page.click

    def loaded(sel,width):
        page.wait_for_function("([s,w])=>document.querySelector(s)?.naturalWidth===w",arg=[sel,width])

    def shot(name):
        if "--shot" in sys.argv:
            page.wait_for_timeout(300)
            page.screenshot(path=f"check-{name}.png")

    page.goto(url+"/")
    loaded("#worksBody img[data-art]",320)
    click('[data-view="gallery"]')
    loaded("#worksGallery img[data-art]",960)
    click("#worksGallery [data-work-title]")
    loaded("#detailCover img",960)
    click("#chooseCover")
    page.wait_for_selector(".cover-option")
    loaded(".cover-option img",320)
    shot("choices")
    click('.cover-option:has-text("extra.png")')
    click('#coverActions button:has-text("应用封面")')
    loaded("#detailCover img",680)
    click("#chooseCover")
    page.set_input_files("#coverContent input",str(imported))
    click('#coverActions button:has-text("应用封面")')
    loaded("#detailCover img",400)
    imported.unlink()
    click("#detailCover button")
    loaded("#coverViewer img",400)
    page.keyboard.press("Escape")
    click("#openPlayer")
    loaded("#player #cover img",400)
    click("#exitPlayer")
    page.goto(url+"/stats")
    click("#ranking .item")
    loaded("#details img",213)
    click("#details .item")
    loaded("#details img",400)
    page.goto(url+"/")
    loaded("#worksBody img",213)
    click(".settings summary")
    click("#manageCache")
    page.wait_for_selector(".cache-list")
    page.select_option(".cache-limit select","512")
    page.wait_for_function("document.querySelector('.cache-limit select')?.disabled===false")
    click(".cache-list input[value=thumb]")
    shot("cache")
    page.once("dialog", lambda d:d.accept())
    click("#coverActions button:first-child")
    page.wait_for_function("document.querySelector('.cache-list input[value=thumb]')?.disabled")
    click("#coverActions button:last-child")
    page.wait_for_function("state.lastJob?.status==='success'")
    requests = []
    page.on("request", lambda req: requests.append(req.url.split("?")[0]))
    click(".settings summary")
    click("#manageCache")
    click("#coverActions button:last-child")
    page.wait_for_function("state.lastJob?.status==='success' && state.lastJob.total===0")
    # /api/web-ui stays open for the lifetime of the tab.
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    assert url+"/api/works" not in requests and url+"/api/scan-roots" not in requests
    assert requests.count(url+"/api/covers") == 2, requests  # Storage and fill only.
    click('[data-work-title]')
    loaded("#detailCover img",400)
    click("#chooseCover")
    page.once("dialog", lambda d:d.accept())
    click('#coverActions button:has-text("恢复自动匹配")')
    loaded("#detailCover img",960)
    page.keyboard.press("Escape")
    click('[data-locale="en"]')
    click(".settings summary")
    click("#manageCache")
    page.wait_for_selector("text=Storage limit")
    assert page.input_value(".cache-limit select")=="512"
    assert not errors,errors
    http.shutdown()
    http.server_close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        run(Path(folder),browser.new_page(locale="zh-CN",viewport={"width":1280,"height":850}))
        browser.close()
        print("Cover browser integration passed.")
