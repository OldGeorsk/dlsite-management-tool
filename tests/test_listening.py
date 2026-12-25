from contextlib import closing
import threading
import time
from http.client import HTTPConnection
from uuid import uuid4

import pytest

import server
from dlsite_tool import listening, media
from dlsite_tool.db import Store
from dlsite_tool.models import Work


def test_sessions_and_privacy(tmp_path):
    db = tmp_path / "test.sqlite"
    (tmp_path / "clip.wav").touch()
    start = int(time.time() * 1000) - 7200000
    with Store(db) as store:
        store.upsert_scanned([Work("RJ123456", local_paths=[str(tmp_path)])])
        grant = media.request(store, dict(action="play", source=str(tmp_path), rj="RJ123456",
                                          track="clip.wav"), "local")
        def send(**args):
            return listening.request(store, args, "local")

        body = dict(action="checkpoint", ticket=grant["url"].split("=")[1], revision=0,
                    play=str(uuid4()), first=start, started=start, ended=start+30000, elapsed=30000)
        with pytest.raises(ValueError):
            listening.request(store, body, "other")
        for ms in (30000, 31000, 30000):
            send(**dict(body, ended=start+ms, elapsed=ms))
        for gap in (1799999, 1800000):
            start += gap + (31000 if gap < 1800000 else 30000)
            send(**dict(body, play=str(uuid4()), first=start, started=start, ended=start+30000))
        history = send(action="overview")["history"]
        assert len(history) == 3 and history[0]["elapsed"] == 31000
        assert history[0]["session_id"] == history[1]["session_id"] != history[2]["session_id"]
        assert grant["url"].split("=")[1] not in str(history)
        assert not send(action="disable", revision=0)["enabled"]
        send(**dict(body, play=str(uuid4()), revision=1))
        assert len(send(action="overview")["history"]) == 3
        send(action="clear", revision=1)
        send(action="enable", revision=2)
        assert send(**body)["stale"]
    with Store(db) as store:
        assert listening.settings(store.conn) == {"enabled": True, "revision": 3}
        assert not listening.overview(store)["history"]
        assert store.get_work("RJ123456")


def test_history_requires_origin_and_token(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "DB_PATH", tmp_path / "test.sqlite")
    with server.WebUIServer(0) as http:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        try:
            headers = {"Origin": f"http://127.0.0.1:{http.server_port}",
                       "Content-Type": "application/json", "X-Local-Session": server.SESSIONS.issue()}
            for change, expected in [({"Origin": "null"},403), ({"X-Local-Session":""},403), ({},200)]:
                with closing(HTTPConnection(*http.server_address)) as client:
                    client.request("POST", "/api/listening", '{"action":"overview"}', headers | change)
                    assert client.getresponse().status == expected
        finally:
            http.shutdown()
