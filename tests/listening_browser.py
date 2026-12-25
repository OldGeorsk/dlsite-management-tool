"""Offline Chrome smoke test with an isolated store and silent WAV."""
import sys
import tempfile
import threading
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from dlsite_tool.db import Store
from dlsite_tool.models import Work


def run(root, browser):
    server.DB_PATH = root / "store.db"
    http = server.WebUIServer(0)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{http.server_port}"
    page = browser.new_page(locale="zh-CN", viewport={"width":1440,"height":900})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(url+"/stats")
    page.wait_for_selector("#statsContent")
    assert "暂无资料" in page.inner_text("#tree")
    with wave.open(str(root / "a.wav"), "wb") as wav:
        wav.setparams((1, 2, 8000, 0, "NONE", ""))
        wav.writeframes(bytes(24000))
    with Store(server.DB_PATH) as store:
        for i in range(64):
            rj = f"RJ{123456+i}"
            store.upsert_scanned([Work(rj, local_title="测试作品"+str(i), local_paths=[str(root)])])
            store.update_metadata(Work(rj, official_title=f"书房 <test> {i}", circle="风铃",
                                       voice_actors="小暮 澪 / 小林"+str(i%5), fetch_status="成功",
                                       tags="耳かき 添い寝 囁き 癒し 雨音 安眠".split()[i%6]+" 耳かき"))
    page.goto(url+"/?q=RJ123456")
    page.click('[data-work-title="RJ123456"]')
    page.click("#openPlayer")
    with page.expect_response(lambda r:r.url.endswith("/api/listening")) as response:
        page.click('[title="a.wav"]')
        page.click("#minimizePlayer")
    assert response.value.ok
    page.goto(url+"/stats")
    page.wait_for_selector("#recent .item")
    page.wait_for_timeout(360)
    assert "1 秒" in page.inner_text("#listening")
    page.click("#recent .item")
    assert "a.wav" in page.inner_text("#details")
    page.keyboard.press("Escape")
    page.wait_for_timeout(280)
    for width in (320,390,1024,1440):
        page.set_viewport_size({"width":width,"height":900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"), width
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('.columns').offsetHeight < document.querySelector('section').offsetHeight * 1.1")
    page.evaluate("scrollTo(0,0)")
    if "--shot" in sys.argv:
        page.screenshot(path="dashboard-check.png", full_page=True)
    for target in ("#dates button:last-child", "#metrics button:last-child",
                   "#recents button:last-child", "#creators button:last-child"):
        page.click(target)
        assert page.evaluate("document.getAnimations().some(a=>a.transitionProperty==='transform')"), target
    assert page.locator(".bar").count() == 30
    page.click("#creators button:first-child")
    page.click("#ranking .item")
    assert page.evaluate("document.querySelector('dialog').getAnimations().some(a=>a.transitionProperty==='transform')")
    page.wait_for_timeout(300)
    page.click("[data-more]")
    assert page.locator("#details .item").count() == 64
    page.click("#details .item")
    assert not page.locator("test").count()
    page.click("#back")
    page.keyboard.press("Escape")
    page.wait_for_timeout(250)
    assert page.evaluate("document.activeElement.matches('#ranking .item')")
    page.emulate_media(reduced_motion="reduce")
    page.click("#settings")
    assert not page.evaluate("document.getAnimations().length")
    page.click('[data-setting="disable"]')
    page.wait_for_function("document.querySelector('#settings').textContent.includes('暂停')")
    assert page.locator("#recent .item").count()
    page.click("#settings")
    page.once("dialog",lambda d:d.accept())
    page.click('[data-setting="clear"]')
    page.wait_for_selector("#recent .empty")
    page.reload()
    page.wait_for_selector("#recent .empty")
    page.click('[data-locale="en"]')
    page.wait_for_selector("#statsContent:visible")
    page.wait_for_selector("text=My collection")
    page.click("#classic")
    page.wait_for_selector("#statsFilters")
    assert not errors, errors
    http.shutdown()
    http.server_close()
    page.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        run(Path(folder), browser)
        browser.close()
        print("Listening dashboard smoke test passed.")
