import threading
import sys
from http.client import HTTPConnection

import pytest

import server
from dlsite_tool import media
from dlsite_tool.db import Store
from dlsite_tool.models import Work


def test_binding_scope_and_paths(tmp_path):
    first, second = tmp_path / "first", tmp_path / "second"
    for folder in (first, second):
        folder.mkdir()
        for name in ("x.wav", "y.wav", "line.srt"):
            (folder / name).write_bytes(b"test")
    db = tmp_path / "store.db"
    key = dict(rj="RJ123456", source=str(first), track="x.wav")
    with Store(db) as store:
        store.upsert_scanned([Work("RJ123456", local_paths=[str(first), str(second)])])
        media.request(store, dict(key, action="bind", sub="line.srt"), "session")
        for sub in ("../second/line.srt", "/line.srt", "x.wav", "x.wav:line.srt", r"..\line.srt"):
            with pytest.raises(PermissionError):
                media.request(store, dict(key, action="read", sub=sub), "session")
        with pytest.raises(PermissionError):
            media.request(store, dict(key, action="play", rj="RJ999999"), "session")
    with Store(db) as store:
        for change in ({}, {"source": str(second)}, {"track": "y.wav"}):
            result = media.request(store, dict(key, action="play", **change), "session")
            assert result["binding"] == ("" if change else "line.srt")
        media.request(store, dict(key, action="bind"), "session")
        assert (first / "line.srt").read_bytes() == b"test"


def test_link(tmp_path):
    root = tmp_path / "work"
    root.mkdir()
    outside = tmp_path / "other.wav"
    outside.touch()
    try:
        (root / "link.wav").symlink_to(outside)
    except OSError:
        if sys.platform != "win32":
            pytest.skip("symlinks unavailable")
        import _winapi
        other = tmp_path / "sibling"
        other.mkdir()
        (other / "track.wav").touch()
        _winapi.CreateJunction(str(other), str(root / "linked"))
        assert media.inventory(str(root)) == []
        with pytest.raises(PermissionError):
            media.checked(str(root), "linked/track.wav", media.AUDIO)
        return
    assert media.inventory(str(root)) == []
    with pytest.raises(PermissionError):
        media.checked(str(root), "link.wav", media.AUDIO)


def test_large_range_and_revocation(tmp_path, monkeypatch, capsys):
    db = tmp_path / "store.db"
    monkeypatch.setattr(server, "DB_PATH", db)
    size = 32 * 1024 * 1024
    with (tmp_path / "long.wav").open("wb") as f:
        f.seek(size)
        f.write(b"tail")
    token = server.SESSIONS.issue()
    with Store(db) as store:
        store.upsert_scanned([Work("RJ123456", local_paths=[str(tmp_path)])])
        url = media.request(store, dict(action="play", rj="RJ123456", source=str(tmp_path),
                                       track="long.wav"), token)["url"]
    with server.WebUIServer(0) as http:
        threading.Thread(target=http.serve_forever,daemon=True).start()
        def fetch(span, origin="same-origin"):
            client = HTTPConnection("127.0.0.1", http.server_port, timeout=3)
            client.request("GET", url, headers={"Range":span, "Sec-Fetch-Site":origin})
            response = client.getresponse()
            return response.status, response.read()

        try:
            assert fetch("bytes=-4") == (206, b"tail")
            assert fetch(f"bytes={size+1}-") == (206, b"ail")
            assert fetch(f"bytes={size}-{size+1}") == (206, b"ta")
            assert fetch("bytes=-0")[0] == 416
            assert fetch("bytes=-4", "cross-site")[0] == 403
            with Store(db) as store, store.conn:
                store.conn.execute("DELETE FROM work_paths")
            assert fetch("bytes=-4")[0] == 404
        finally:
            http.shutdown()
    logs = capsys.readouterr().out
    assert token not in logs and url.split("=")[1] not in logs
