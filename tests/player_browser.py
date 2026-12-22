"""Optional integration smoke test. Requires Chrome, Playwright and ffmpeg."""
import hashlib
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from dlsite_tool.db import Store
from dlsite_tool.models import Work


def hashes(root):
    return {p: hashlib.sha256(p.read_bytes()).digest() for p in root.rglob("*") if p.is_file()}


def check_center(page):
    page.wait_for_function("""() => {
        const line = document.querySelector('#lyrics .center');
        if (!line) return false;
        const a = line.getBoundingClientRect(), b = line.parentElement.getBoundingClientRect();
        return Math.abs(a.top + a.height/2 - b.top - b.height/2) < 1.5;
    }""")


def check_dock(page, shots):
    click = page.click

    def minimize():
        click("#minimizePlayer")
        page.wait_for_selector("#player", state="hidden")
        page.wait_for_selector(".a-dock")

    click("#swap")
    click("#cover")
    page.select_option("#speed", "1.25×")
    page.eval_on_selector("#volume", "el => {el.value=17;el.dispatchEvent(new Event('input'))}")
    minimize()
    assert not page.is_visible("#workDetails")
    assert page.inner_text(".a-main") == "你好"
    assert page.inner_text(".a-sub") == "こんにちは"
    start = page.evaluate("players[0].currentTime")
    if shots:
        page.screenshot(path=shots / "dock.png")
    page.fill("#searchInput", "RJ654321")
    page.wait_for_selector('[data-work-title="RJ123456"]', state="hidden")
    click('[data-work-title="RJ654321"]')
    page.wait_for_selector("#workDetails .a-dock")
    click("#openPlayer")
    page.wait_for_selector("#trackPicker .track")
    page.keyboard.press("Escape")
    assert page.evaluate("players.length===1 && !players[0].paused && players[0].currentTime") > start
    click("[data-do=toggle]")
    paused = page.evaluate("players[0].currentTime")
    click("[data-do=bigger]")
    click("[data-do=mode]")
    assert not page.is_visible(".a-sub")
    for _ in range(3):
        click("[data-do=mode]")
    assert page.inner_text(".a-sub") == "こんにちは"
    for selector, dx, dy in [(".a-grip", 0, -30), (".a-main", 32, 0)]:
        rect = page.locator(selector).bounding_box()
        x, y = rect["x"] + rect["width"]/2, rect["y"] + rect["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=8)
        page.mouse.up()
        assert not page.is_visible("#player")
    page.evaluate("getSelection().removeAllRanges()")
    click(".a-main")
    page.wait_for_selector("#player.a")
    assert page.evaluate("players.length === 1 && players[0].paused && players[0].volume === .17 && players[0].playbackRate === 1.25")
    assert abs(page.evaluate("players[0].currentTime") - paused) < .05
    assert "霧の湖畔" in page.inner_text("#albumTitle")
    check_center(page)
    minimize()
    assert page.is_visible("#workDetails")
    page.set_viewport_size({"width":390, "height":844})
    assert page.eval_on_selector(".a-dock", "el => el.scrollWidth <= el.clientWidth")
    page.focus(".a-grip")
    page.keyboard.press("Home")
    height = page.locator(".a-dock").bounding_box()["height"]
    page.keyboard.press("ArrowUp")
    assert page.locator(".a-dock").bounding_box()["height"] > height
    assert page.inner_text("#detailRj") == "RJ654321"
    page.set_viewport_size({"width":1440, "height":900})
    click("#pinDetails")
    page.wait_for_selector("#worksWorkspace .a-dock")
    page.emulate_media(reduced_motion="reduce")
    click(".a-seek", position={"x":50,"y":5})
    assert not page.is_visible("#player")
    page.focus("[data-do=expand]")
    page.keyboard.press("Enter")
    assert not page.evaluate("document.querySelector('#player').getAnimations().length")
    click("#next")
    page.wait_for_selector("#lyrics .line:has-text('Hello')")
    click("#play")
    minimize()
    for seconds, expected in [(2, "Hello"), (4, "")]:
        page.eval_on_selector(".a-seek", "(el,t) => {el.value=t;el.dispatchEvent(new Event('input'))}", seconds)
        assert page.inner_text(".a-main") == expected
    assert page.evaluate("players[0].paused")
    click("#openPlayer")
    click("#trackPicker .track")
    page.wait_for_function("players.length===2 && players[1].currentTime>0")
    assert page.evaluate("players[0].paused && !players[0].hasAttribute('src')")
    minimize()
    page.wait_for_selector(".a-dock.minimal")
    assert page.inner_text(".a-main") == "second.wav"
    click("[data-do=stop]")
    assert not page.is_visible(".a-dock")
    assert page.evaluate("players[1].paused && !players[1].hasAttribute('src')")


def run(root, browser, shots):
    server.DB_PATH = root / "test.db"
    source = root / "RJ123456"
    folder = source / "Studio"
    folder.mkdir(parents=True)
    for ext in ["mp3", "wav", "flac", "M4A"]:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=45",
                        str(folder / (ext + "." + ext))], check=True)
    (folder / "mp3.ja.lrc").write_text("[00:00]こんにちは\n[00:12]静かな夜", encoding="utf8")
    (folder / "mp3.zh.vtt").write_text("WEBVTT\n\n00:00.050 --> 00:11.000\n你好\n\n00:12.000 --> 00:20.000\n安静的夜晚", encoding="utf8")
    (folder / "wav.srt").write_text("1\n00:00:01,000 --> 00:00:03,000\nHello", encoding="utf8")
    manual = folder / "other.lrc"
    manual.write_text("[00:00]Manual", encoding="utf8")
    (folder / "late.lrc").write_text("[00:00]Start\n[01:10]Late\n[01:20]Later\n[01:30]Last", encoding="utf8")
    (folder / "flac.zh.lrc").write_text("[00:10]你好", encoding="utf8")
    (folder / "flac.ja.lrc").write_text("[00:01]こんにちは", encoding="utf8")
    (folder / "broken.mp3").write_bytes(b"bad")
    (folder / "M4A.lrc").write_text("[00:00]Intro\n[00:12]Chorus", encoding="utf8")
    before = hashes(source)
    with Store(server.DB_PATH) as store:
        store.upsert_scanned([Work("RJ123456", local_title="霧の湖畔、夜明けまで", local_paths=[str(source), str(root/"missing")])])
        store.update_metadata(Work("RJ123456", circle="凪音制作室", cover_url="https://example.invalid/lake.svg"))
    other = root / "RJ654321"
    other.mkdir()
    (other / "second.wav").write_bytes((folder / "wav.wav").read_bytes())
    with Store(server.DB_PATH) as store:
        store.upsert_scanned([Work("RJ654321", local_title="Second", local_paths=[str(other)])])
    for attempt in range(4):
        with server.WebUIServer(0) as http:
            threading.Thread(target=http.serve_forever, daemon=True).start()
            page = browser.new_page(viewport={"width":1024,"height":650})
            page.route("https://example.invalid/lake.svg", lambda route: route.fulfill(
                path=Path(__file__).resolve().parents[1] / "docs/DEMO/v27/lake.svg", content_type="image/svg+xml"))
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.set_default_timeout(4000)
            if attempt == 3:
                page.add_init_script("""window.players = [];
                    window.Audio = new Proxy(Audio, {construct(target, args) {
                        const audio = new target(...args);
                        players.push(audio);
                        return audio;
                    }});""")
            page.goto(f"http://127.0.0.1:{http.server_port}/", wait_until="domcontentloaded")
            click = page.click
            click('[data-work-title="RJ123456"]')
            click("#openPlayer")
            click('[title="Studio/mp3.mp3"]')
            if attempt == 1:
                page.wait_for_selector("#lyrics .line:has-text('Manual')")
                manual.unlink()
            else:
                page.wait_for_selector("#lyrics .line.active:has-text('こんにちは')")
            if attempt == 3:
                dock_before = hashes(source), hashes(other)
                check_dock(page, shots)
                assert not errors, errors
                page.close()
                http.shutdown()
                assert (hashes(source), hashes(other)) == dock_before
                continue
            if attempt == 0:
                check_center(page)
                page.hover("#lyrics")
                page.mouse.wheel(0, 100)
                page.wait_for_selector("#follow")
                page.wait_for_function("""() => {
                    const line = document.querySelector('#lyrics.free .active');
                    return line && line.getBoundingClientRect().width / line.offsetWidth < .75;
                }""")
                click("#follow")
                check_center(page)
                if shots:
                    page.screenshot(path=shots / "first.png")
                page.select_option("#speed","1.25×")
                page.focus("#cover")
                page.keyboard.press("Enter")
                page.wait_for_selector("#player.a")
                page.wait_for_function("document.querySelector('#seek').value > 0.3")
                page.keyboard.press("Enter")
                assert page.input_value("#speed") == "1.25×"
                click("#swap")
                assert page.inner_text(".line.active strong") == "你好"
                click("#lyrics .line:nth-child(2)")
                page.wait_for_function("document.querySelector('#seek').value >= 12")
                click("#play")
                for width, height in [(1024,650),(1440,900),(390,844)]:
                    page.set_viewport_size({"width":width,"height":height})
                    for mode in ["c","a"]:
                        check_center(page)
                        if shots:
                            page.screenshot(path=shots / f"{mode}{width}.png")
                        assert page.eval_on_selector("#player","e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight")
                        click("#cover")
                page.set_viewport_size({"width":1024,"height":650})
                page.keyboard.press("Escape")
                page.keyboard.press("Escape")
                page.mouse.click(2,2)
                assert page.is_visible("#player")
                click("#next")
                page.wait_for_selector(".line:has-text('Hello')")
                assert not page.is_visible("#follow")
                click(".line")
                assert float(page.input_value("#seek")) >= 1
                page.select_option("#subs","pick")
                click('#lyrics [title="Studio/late.lrc"]')
                page.wait_for_selector("#lyrics p")
                assert not page.query_selector("#subs option[value=unbind]")
                page.wait_for_function("document.querySelector('#seek').value > 1.3")
                click("#lyrics p + button")
                page.wait_for_selector(".line:has-text('Start')")
                assert page.query_selector("#subs option[value=unbind]")
                for name, expected in [("mp3.zh.vtt", "你好"), ("mp3.ja.lrc", "こんにちは"), ("wav.srt", "Hello")]:
                    page.select_option("#subs","pick")
                    click(f'#lyrics [title="Studio/{name}"]')
                    page.wait_for_selector(f".line:has-text('{expected}')")
                    assert not page.is_visible("#swap")
                    page.select_option("#subs","off")
                    assert not page.query_selector(".line")
                    assert page.query_selector("#subs option[value=unbind]")
                with page.expect_response(lambda r: "/api/audio?" in r.url) as stream:
                    click('[title="Studio/M4A.M4A"]')
                assert stream.value.headers["content-type"] == "audio/mp4"
                page.wait_for_selector(".line.active:has-text('Intro')")
                page.wait_for_function("document.querySelector('#seek').value > 0.3")
                page.locator("#seek").fill("13")
                page.wait_for_selector(".line.active:has-text('Chorus')")
                page.wait_for_function("document.querySelector('#seek').value > 13.2")
                click('[title="Studio/broken.mp3"]')
                page.wait_for_function("document.querySelector('#notice').textContent.includes('解码') || document.querySelector('#notice').textContent.includes('unsupported')")
                click('[title="Studio/flac.flac"]')
                page.wait_for_selector("#lyrics .track")
                page.wait_for_function("document.querySelector('#seek').value > 0.3")
                click('[title="Studio/mp3.mp3"]')
                page.wait_for_selector(".line")
                page.select_option("#subs","pick")
                click('#lyrics [title="Studio/other.lrc"]')
                page.wait_for_selector(".line:has-text('Manual')")
            if attempt == 2:
                page.select_option("#subs","unbind")
                page.wait_for_selector(".line")
                assert not page.query_selector('#subs option[value=unbind]')
            click("#exitPlayer")
            assert page.evaluate("document.activeElement.id") == "openPlayer"
            assert not errors, errors
            page.close()
            http.shutdown()
            if not attempt:
                assert hashes(source) == before


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as playwright:
        chrome = playwright.chromium.launch(channel="chrome",headless=True)
        run(Path(folder), chrome, Path(sys.argv[1]) if len(sys.argv)>1 else None)
        chrome.close()
