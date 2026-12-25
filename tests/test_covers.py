import io
from contextlib import closing
from http.client import HTTPConnection
from threading import Thread
from threading import Event

import pytest
from PIL import Image, ImageDraw

from dlsite_tool import covers
from dlsite_tool.db import Store
from dlsite_tool.models import Work


RJ = "RJ123456"


def picture():
    image = Image.new("RGB", (1600, 1200), "#677489")
    draw = ImageDraw.Draw(image)
    for n in range(14):
        draw.ellipse((n*100, n*52, n*100+360, n*52+355), fill=(55+n*10,190-n*9,82))
    return image


def jpg(image):
    out = io.BytesIO()
    image.save(out, "JPEG", quality=88)
    return out.getvalue()


@pytest.fixture
def library(tmp_path, monkeypatch):
    root = tmp_path / "one"
    root.mkdir()
    second = tmp_path / "two"
    second.mkdir()
    hits = []
    reference = jpg(picture().resize((800,600)))

    def download(*args):
        hits.append(args[0])
        return covers.decode(reference)

    monkeypatch.setattr(covers, "download", download)
    with Store(tmp_path/"library.db") as store:
        store.upsert_scanned([Work(RJ, local_paths=[str(root),str(second)])])
        store.update_metadata(Work(RJ, cover_url="https://img.dlsite.jp/cover.jpg"))
        yield store, root, second, hits


def image(store, kind="thumb"):
    return covers.request(store, dict(action="image",rj=RJ,kind=kind))


def test_local_match_and_fallback(library):
    store, root, second, hits = library
    (root/"bad.jpg").write_bytes(b"bad")
    other = picture()
    ImageDraw.Draw(other).rectangle((25,840,1450,980),fill="white")
    other.resize((1920,1440)).save(root/"bonus.png")
    original = second/"book.png"
    picture().save(original)
    before = original.read_bytes()
    thumb = image(store)
    assert covers.decode(thumb).size == (320,240)
    assert covers.selected(store,RJ)["name"] == "book.png"
    assert covers.decode(image(store,"hd")).size == (960,720)
    assert image(store) == thumb and len(hits)==1
    assert not covers.cached(store,RJ,"hd")
    assert original.read_bytes() == before
    assert store.get_work(RJ).cover_url.endswith("/cover.jpg")
    covers.request(store,dict(action="select",rj=RJ,mode="local",source=str(second),name=original.name))
    thumb = image(store)
    original.rename(second/"moved.png")
    assert image(store)==thumb
    covers.storage(store,dict(action="clear",kinds=["thumb"]))
    assert covers.decode(image(store,"hd")).size == (800,600)
    assert covers.selected(store,RJ)["name"] == "book.png"
    (second/"moved.png").rename(original)
    assert covers.decode(image(store,"hd")).size == (960,720)
    assert len(hits)==2


def test_unmatched_and_cache(library):
    store, root, _, hits = library
    altered = picture()
    ImageDraw.Draw(altered).rectangle((55,500,950,580),fill="black")
    altered.save(root/"similar.png")
    assert covers.decode(image(store,"hd")).size==(800,600)
    image(store)
    assert len(hits)==1
    assert not covers.selected(store,RJ)["source"]
    info = covers.storage(store,{"action":"storage"})
    assert info["limit"]==1024 and len(info["usage"])==2
    covers.storage(store,dict(action="clear",kinds=["hd"]))
    assert image(store) and len(hits)==1
    assert image(store,"hd") and len(hits)==2
    (root/"new.png").write_bytes(jpg(picture()))
    image(store)
    assert covers.selected(store,RJ)["name"]=="new.png"


def test_import_and_clear(library):
    import base64
    store,root,_,hits = library
    source = jpg(picture())
    body = dict(action="select", mode="import", rj=RJ, data=base64.b64encode(source).decode())
    covers.request(store,body)
    assert image(store)
    with pytest.raises(covers.IMAGE_ERRORS):
        covers.request(store,dict(body,data="AAAA"))
    result = covers.storage(store,dict(action="clear",kinds=["thumb","hd"]))
    assert result["protected"]==len(source) and not result["usage"]
    with Store(store.db_path) as reopened:
        assert image(reopened,"hd") and not hits
        covers.request(reopened,dict(action="select",mode="auto",rj=RJ))
        assert image(reopened) and len(hits)==1
    for name in ("../test.png","/image.jpg","a.wav"):
        with pytest.raises(PermissionError):
            covers.request(store,dict(action="select",rj=RJ,mode="local",source=str(root),name=name))
    with pytest.raises(PermissionError):
        covers.request(store,dict(action="preview",rj=RJ,source=str(root.parent),name="pic.png"))


def test_storage_order(library):
    store,*_ = library
    with covers.cache(store) as db:
        for index,kind in enumerate(["thumb","hd","hd"]):
            db.execute("INSERT INTO images VALUES(?,?,?,?,?)",(str(index),kind,"",index,b"a"*100))
        covers.trim(db,250)
        assert sorted(db.execute("SELECT rj FROM images").fetchall())==[("0",),("2",)]
        covers.trim(db,99)
        assert db.execute("SELECT count(*) FROM images").fetchone()[0]==0
    assert covers.storage(store,dict(action="limit",limit=256))["limit"]==256


def test_no_external_or_file_requests():
    for url in ("file:///anything","http://localhost/img","https://img.dlsite.jp.example.com/img"):
        with pytest.raises(ValueError):
            covers.download(url,"")


def test_cancelled_batch(library):
    store,_,_,hits = library

    class Cancelled:
        cancel_event = Event()
        def update(self,**kwargs):
            pass
        def is_cancelled(self):
            return True

    covers.fill(store.db_path,Cancelled(),"")
    assert not hits


def test_private_api(library, monkeypatch):
    import server
    store, *_ = library
    monkeypatch.setattr(server, "DB_PATH", store.db_path)
    with server.WebUIServer(0) as http:
        Thread(target=http.serve_forever, daemon=True).start()
        try:
            headers = {"Origin": f"http://127.0.0.1:{http.server_port}",
                       "X-Local-Session": server.SESSIONS.issue(), "Content-Type": "application/json"}
            for change, expected in [({"Origin": "null"},403), ({"X-Local-Session":""},403), ({},200)]:
                with closing(HTTPConnection(*http.server_address)) as client:
                    client.request("POST", "/api/covers", '{"action":"storage"}', headers | change)
                    assert client.getresponse().status == expected
        finally:
            http.shutdown()


def test_cooldown_keyed_by_proxy(monkeypatch):
    import urllib.request

    url = "https://img.dlsite.jp/modpub/images2/work/doujin/RJ123456_img_main.jpg"
    sample = jpg(picture().resize((320, 240)))
    calls = []

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self, _limit=-1):
            return sample

    def fake_build_opener(*handlers):
        proxy_handler = next(h for h in handlers if isinstance(h, urllib.request.ProxyHandler))

        class Opener:
            def open(self, _req, timeout=10):
                proxy = proxy_handler.proxies.get("https", "")
                calls.append(proxy)
                if not proxy:
                    raise OSError("direct blocked")
                return FakeResponse()

        return Opener()

    monkeypatch.setattr(urllib.request, "getproxies", lambda: {})
    monkeypatch.setattr(covers.urllib.request, "build_opener", fake_build_opener)
    with covers._cooldown_lock:
        covers._cooldown.clear()
    with pytest.raises(OSError):
        covers.download(url, "")
    img = covers.download(url, "http://127.0.0.1:7892")
    assert img.size == (320, 240)
    assert calls == ["", "http://127.0.0.1:7892"]


def test_remote_disconnected_handled_cleanly(library, monkeypatch):
    import http.client as http_client
    import server

    store, *_ = library
    monkeypatch.setattr(server, "DB_PATH", store.db_path)

    def broken_download(*_args):
        raise http_client.RemoteDisconnected("closed")

    monkeypatch.setattr(covers, "download", broken_download)
    with server.WebUIServer(0) as http_srv:
        Thread(target=http_srv.serve_forever, daemon=True).start()
        try:
            headers = {
                "Origin": f"http://127.0.0.1:{http_srv.server_port}",
                "X-Local-Session": server.SESSIONS.issue(),
                "Content-Type": "application/json",
            }
            with closing(HTTPConnection(*http_srv.server_address)) as client:
                client.request("POST", "/api/covers", f'{{"action":"image","rj":"{RJ}","kind":"thumb"}}', headers)
                resp = client.getresponse()
                assert resp.status == 400
        finally:
            http_srv.shutdown()


def test_download_does_not_hold_decode_semaphore(library, monkeypatch):
    import time

    store, *_ = library
    started = Event()
    release = Event()

    def slow_download(*_args):
        started.set()
        release.wait(timeout=5)
        return picture().resize((320, 240))

    monkeypatch.setattr(covers, "download", slow_download)
    worker_errors = []

    def run_resolve(rj_suffix):
        try:
            with Store(store.db_path) as s:
                s.upsert_scanned([Work(f"RJ99999{rj_suffix}")])
                s.update_metadata(Work(f"RJ99999{rj_suffix}", cover_url="https://img.dlsite.jp/a.jpg"))
                covers.request(s, {"action": "image", "rj": f"RJ99999{rj_suffix}", "kind": "thumb"})
        except Exception as exc:
            worker_errors.append(exc)

    threads = [Thread(target=run_resolve, args=(i,)) for i in (1, 2)]
    for t in threads:
        t.start()
    assert started.wait(timeout=2)
    time.sleep(0.05)
    acquired = covers._decodes.acquire(timeout=0.5)
    try:
        assert acquired, "slow downloads must not block local image decodes"
    finally:
        if acquired:
            covers._decodes.release()
        release.set()
        for t in threads:
            t.join(timeout=5)
    assert not worker_errors


def test_webui_server_stays_alive_during_active_requests():
    import time
    import server

    with server.WebUIServer(0) as http:
        http._close_after = time.monotonic() + 0.05
        assert http.should_exit() is False
        time.sleep(0.08)
        assert http.should_exit() is True
        http.touch(0.2)
        assert http.should_exit() is False
        with http._views_lock:
            http._active_requests = 1
            http._close_after = time.monotonic() - 1
        assert http.should_exit() is False
        with http._views_lock:
            http._active_requests = 0
        assert http.should_exit() is True
