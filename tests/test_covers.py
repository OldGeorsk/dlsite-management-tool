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


def test_fill_concurrent_and_cancel_preserves_progress(tmp_path, monkeypatch):
    import threading
    from dlsite_tool.jobs import JOB_CANCELLED, JobManager

    rjs = [f"RJ0000000{i}" for i in range(1, 5)]
    ref = picture().resize((400, 300))
    barrier = threading.Barrier(2, timeout=2.0)
    gate = threading.Event()
    calls = []
    calls_lock = threading.Lock()

    def concurrent_download(url, *_args):
        with calls_lock:
            calls.append(url)
            idx = len(calls)
        if idx <= 2:
            barrier.wait()
            gate.set()
        else:
            gate.wait(timeout=2)
            time.sleep(0.05)
        return ref

    import time
    monkeypatch.setattr(covers, "download", concurrent_download)
    with Store(tmp_path / "library.db") as store:
        store.upsert_scanned([Work(rj) for rj in rjs])
        for rj in rjs:
            store.update_metadata(Work(rj, cover_url=f"https://img.dlsite.jp/{rj}.jpg"))

    # First verify concurrent execution across 2+ workers
    manager = JobManager()
    job = manager.start(
        "covers",
        lambda reporter: covers.fill(tmp_path / "library.db", reporter, "", workers=2, rate_limit=100.0),
    )
    deadline = time.monotonic() + 5.0
    while time.monotonic() < deadline:
        snap = manager.get(job.id)
        if snap and snap.status != "running":
            break
        time.sleep(0.02)
    snap = manager.get(job.id)
    assert snap is not None and snap.status == "success"
    assert snap.completed == 4
    assert len(calls) == 4

    # Now test cancel preserves completed progress
    with Store(tmp_path / "cancel.db") as store:
        store.upsert_scanned([Work(rj) for rj in rjs])
        for rj in rjs:
            store.update_metadata(Work(rj, cover_url=f"https://img.dlsite.jp/{rj}.jpg"))

    seen = 0
    release = threading.Event()
    first_done = threading.Event()

    def slow_download(*_args):
        nonlocal seen
        with calls_lock:
            seen += 1
            n = seen
        if n == 1:
            return ref
        first_done.set()
        release.wait(timeout=3)
        return ref

    monkeypatch.setattr(covers, "download", slow_download)
    manager2 = JobManager()
    job2 = manager2.start(
        "covers",
        lambda reporter: covers.fill(tmp_path / "cancel.db", reporter, "", workers=2, rate_limit=100.0),
    )
    assert first_done.wait(timeout=2)
    deadline = time.monotonic() + 2.0
    while time.monotonic() < deadline:
        snap2 = manager2.get(job2.id)
        if snap2 and snap2.completed >= 1:
            break
        time.sleep(0.01)
    manager2.cancel(job2.id)
    release.set()
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        snap2 = manager2.get(job2.id)
        if snap2 and snap2.status != "running":
            break
        time.sleep(0.02)
    snap2 = manager2.get(job2.id)
    assert snap2 is not None and snap2.status == JOB_CANCELLED
    assert snap2.completed >= 1


def test_fill_deferred_then_upgrade_on_hd_and_full_fill(tmp_path, monkeypatch):
    from dlsite_tool.jobs import JobManager

    rj1, rj2 = "RJ00000001", "RJ00000002"
    root1 = tmp_path / "one"
    root2 = tmp_path / "two"
    root1.mkdir()
    root2.mkdir()
    picture().save(root1 / "cover.png")
    altered = picture()
    ImageDraw.Draw(altered).rectangle((55, 500, 950, 580), fill="black")
    altered.save(root2 / "diff.png")

    ref_bytes = jpg(picture().resize((800, 600)))
    hits = []

    def fake_download(url, *_args):
        hits.append(url)
        return covers.decode(ref_bytes)

    monkeypatch.setattr(covers, "download", fake_download)
    with Store(tmp_path / "library.db") as store:
        store.upsert_scanned([Work(rj1, local_paths=[str(root1)]), Work(rj2, local_paths=[str(root2)])])
        store.update_metadata(Work(rj1, cover_url="https://img.dlsite.jp/1.jpg"))
        store.update_metadata(Work(rj2, cover_url="https://img.dlsite.jp/2.jpg"))

    class DummyReporter:
        cancel_event = Event()
        def update(self, **_kwargs): pass
        def is_cancelled(self): return False
        def finish_partial(self, **_kwargs): raise AssertionError("unexpected partial")

    # 1. Fast fill skips local matching and caches defer: thumb + hd
    covers.fill(tmp_path / "library.db", DummyReporter(), "", match_local=False, rate_limit=100.0)
    assert len(hits) == 2

    with Store(tmp_path / "library.db") as store:
        assert covers.selected(store, rj1) is None
        assert covers.selected(store, rj2) is None
        # List thumb hits deferred cache with 0 downloads
        assert covers.request(store, {"action": "image", "rj": rj1, "kind": "thumb"})
        assert len(hits) == 2
        # Viewing HD for rj1 runs best_match from cached HD (0 downloads) and upgrades to local 960x720
        hd1 = covers.request(store, {"action": "image", "rj": rj1, "kind": "hd"})
        assert covers.decode(hd1).size == (960, 720)
        assert len(hits) == 2
        assert covers.selected(store, rj1)["name"] == "cover.png"

    # 2. Full fill upgrades remaining deferred rj2 without re-downloading
    covers.fill(tmp_path / "library.db", DummyReporter(), "", match_local=True, rate_limit=100.0)
    assert len(hits) == 2
    with Store(tmp_path / "library.db") as store:
        choice2 = covers.selected(store, rj2)
        assert choice2 is not None and choice2["source"] == ""
        assert not choice2["stamp"].startswith(covers.DEFER_PREFIX)


@pytest.mark.parametrize("mode", ["auto", "official", "deferred"])
def test_rebuild_thumb_from_hd_offline(library, monkeypatch, mode):
    from unittest.mock import Mock

    store, _, _, hits = library
    reporter = Mock(cancel_event=Event())
    reporter.is_cancelled.return_value = False
    if mode == "deferred":
        covers.fill(store.db_path, reporter, "")
    else:
        if mode == "official":
            covers.bind(store, RJ, "official")
        assert image(store)
    assert len(hits) == 1
    hd = covers.cached(store, RJ, "hd")
    choice = covers.selected(store, RJ)
    monkeypatch.setattr(covers, "download", lambda *_: pytest.fail("unexpected download"))
    monkeypatch.setattr(Store, "list_works", lambda *_: pytest.fail("unnecessary metadata"))
    for batch in (True, False):
        covers.storage(store, {"action": "clear", "kinds": ["thumb"]})
        if batch:
            covers.fill(store.db_path, reporter, "")
            reporter.finish_partial.assert_not_called()
        else:
            assert image(store)
        assert covers.decode(covers.cached(store, RJ, "thumb")).width == 320
        assert covers.cached(store, RJ, "hd") == hd
        assert covers.selected(store, RJ) == choice
    if mode == "deferred":
        assert choice is None
        covers.fill(store.db_path, reporter, "", match_local=True)
        assert covers.selected(store, RJ)["mode"] == "auto"
    reporter.reset_mock()
    covers.fill(store.db_path, reporter, "")
    assert reporter.update.call_args.kwargs["total"] == 0


@pytest.mark.parametrize("damage", ["expired", "corrupt"])
def test_fill_skips_invalid_hd(library, damage):
    from unittest.mock import Mock

    store, _, _, hits = library
    assert image(store)
    covers.storage(store, {"action": "clear", "kinds": ["thumb"]})
    with covers.cache(store) as db:
        if damage == "expired":
            db.execute("UPDATE images SET stamp='old'")
        else:
            db.execute("UPDATE images SET data=?", (b"broken",))
    reporter = Mock(cancel_event=Event())
    reporter.is_cancelled.return_value = False
    covers.fill(store.db_path, reporter, "")
    reporter.finish_partial.assert_not_called()
    assert len(hits) == 2
    assert covers.decode(covers.cached(store, RJ, "thumb")).width == 320


def test_fill_does_not_clobber_concurrent_user_choice(tmp_path, monkeypatch):
    rj = "RJ00000003"
    root = tmp_path / "w"
    root.mkdir()
    custom = root / "picked.png"
    picture().save(custom)
    started = Event()
    release = Event()

    def slow_download(*_args):
        started.set()
        release.wait(timeout=3)
        return picture().resize((400, 300))

    monkeypatch.setattr(covers, "download", slow_download)
    with Store(tmp_path / "library.db") as store:
        store.upsert_scanned([Work(rj, local_paths=[str(root)])])
        store.update_metadata(Work(rj, cover_url="https://img.dlsite.jp/3.jpg"))

    class DummyReporter:
        cancel_event = Event()
        def update(self, **_kwargs): pass
        def is_cancelled(self): return False
        def finish_partial(self, **_kwargs): pass

    t = Thread(
        target=covers.fill,
        args=(tmp_path / "library.db", DummyReporter(), ""),
        kwargs={"workers": 1, "match_local": True, "rate_limit": 100.0},
    )
    t.start()
    assert started.wait(timeout=2)
    with Store(tmp_path / "library.db") as store:
        covers.request(store, {"action": "select", "rj": rj, "mode": "local", "source": str(root), "name": "picked.png"})
    release.set()
    t.join(timeout=3)
    with Store(tmp_path / "library.db") as store:
        choice = covers.selected(store, rj)
        assert choice["mode"] == "local" and choice["name"] == "picked.png"


def test_fill_rate_limit_circuit_open(tmp_path, monkeypatch):
    rj = "RJ00000004"
    with Store(tmp_path / "library.db") as store:
        store.upsert_scanned([Work(rj)])
        store.update_metadata(Work(rj, cover_url="https://img.dlsite.jp/4.jpg"))

    def tripped_download(*_args):
        raise covers.RateLimitCircuitOpen("HTTP 429")

    monkeypatch.setattr(covers, "download", tripped_download)
    partials = []

    class DummyReporter:
        cancel_event = Event()
        def update(self, **_kwargs): pass
        def is_cancelled(self): return False
        def finish_partial(self, **kwargs): partials.append(kwargs)

    covers.fill(tmp_path / "library.db", DummyReporter(), "", rate_limit=100.0)
    assert len(partials) == 1 and partials[0]["message_code"] == "covers.rate"


def test_best_match_header_prefilter_skips_decode(tmp_path, monkeypatch):
    rj = "RJ00000005"
    root = tmp_path / "w"
    root.mkdir()
    Image.new("RGB", (600, 600), "blue").save(root / "square.png")
    Image.new("RGB", (400, 300), "red").save(root / "lowres.png")
    ref = picture().resize((800, 600))
    decode_calls = []
    orig_decode = covers._decode_image

    def spy_decode(image):
        decode_calls.append(image.size)
        return orig_decode(image)

    monkeypatch.setattr(covers, "_decode_image", spy_decode)
    work = Work(rj, local_paths=[str(root)])
    assert covers.best_match(work, ref, None) is None
    assert decode_calls == []


def test_keepalive_handler_reuses_and_retries_stale(monkeypatch):
    import http.client as http_client
    import urllib.request

    created = []
    payload = b"ok-bytes"

    class FakeResp:
        def __init__(self, body, status=200):
            self.status = status
            self.code = status
            self.reason = "OK"
            self.headers = {}
            self.will_close = False
            self._body = body
            self._closed = False

        def info(self):
            return self.headers

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            self.close()
            return False

        def isclosed(self):
            return self._closed

        def read(self, _n=-1):
            self._closed = True
            return self._body

        def close(self):
            self._closed = True

    class FakeConn:
        def __init__(self, host, timeout=10, context=None):
            self.host = host
            self.sock = object()
            self.requests = 0
            self.closed = False
            created.append(self)

        def set_tunnel(self, *_args, **_kwargs):
            pass

        def request(self, *_args, **_kwargs):
            self.requests += 1
            if len(created) == 1 and self.requests == 3:
                raise http_client.RemoteDisconnected("stale")

        def getresponse(self):
            return FakeResp(payload)

        def close(self):
            self.closed = True
            self.sock = None

    handler = covers.KeepAliveHTTPSHandler()
    monkeypatch.setattr(http_client, "HTTPSConnection", FakeConn)
    opener = urllib.request.build_opener(covers.NoRedirect(), handler)
    req = urllib.request.Request("https://img.dlsite.jp/test.jpg")

    with opener.open(req, timeout=5) as r1:
        b1 = r1.read()
        handler.release(r1, len(b1))
    with opener.open(req, timeout=5) as r2:
        b2 = r2.read()
        handler.release(r2, len(b2))
    assert len(created) == 1 and created[0].requests == 2

    # 3rd request hits RemoteDisconnected on pooled conn #1 and retries once on conn #2
    with opener.open(req, timeout=5) as r3:
        b3 = r3.read()
        handler.release(r3, len(b3))
    assert len(created) == 2 and created[0].closed and created[1].requests == 1
    handler.close_all()
    assert created[1].closed


def test_api_covers_fill_forwards_match_local(library, monkeypatch):
    import server
    store, *_ = library
    monkeypatch.setattr(server, "DB_PATH", store.db_path)
    seen = []

    def fake_fill(path, reporter, proxy, **kwargs):
        seen.append((path, proxy, kwargs.get("match_local")))

    monkeypatch.setattr(covers, "fill", fake_fill)
    with server.WebUIServer(0) as http_srv:
        Thread(target=http_srv.serve_forever, daemon=True).start()
        try:
            headers = {
                "Origin": f"http://127.0.0.1:{http_srv.server_port}",
                "X-Local-Session": server.SESSIONS.issue(),
                "Content-Type": "application/json",
            }
            with closing(HTTPConnection(*http_srv.server_address)) as client:
                client.request("POST", "/api/covers", '{"action":"fill","match_local":true}', headers)
                resp = client.getresponse()
                assert resp.status == 202
            for _ in range(50):
                if seen:
                    break
                Event().wait(0.02)
            assert seen and seen[0][2] is True
        finally:
            http_srv.shutdown()
