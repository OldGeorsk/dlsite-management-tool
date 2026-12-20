from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

import server
from dlsite_tool.db import Store
from dlsite_tool.local_access import SessionTokens
from dlsite_tool.models import Work


def test_session_tokens_are_bounded() -> None:
    sessions = SessionTokens(capacity=1)
    first, second = sessions.issue(), sessions.issue()
    assert not sessions.valid(first) and sessions.valid(second)


def _request(port: int, path: str, payload: dict[str, object], token: str = "", origin: str | None = None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Local-Session"] = token
    if origin:
        headers["Origin"] = origin
    return urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )


def test_sensitive_api_rejects_cross_origin_and_adds_valid_path(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "paths.sqlite3"
    work_dir = tmp_path / "RJ00000001 title"
    work_dir.mkdir()
    missing = str(tmp_path / "RJ00000001 missing")
    with Store(db_path) as store:
        store.upsert_scanned([Work(rj="RJ00000001", local_paths=[missing])])

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(server, "SESSIONS", SessionTokens())
    opened: list[Path] = []
    monkeypatch.setattr(server, "open_directory", lambda path: opened.append(path))

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{httpd.server_port}"
    try:
        with urllib.request.urlopen(f"{origin}/api/session", timeout=2) as response:
            token = json.loads(response.read().decode("utf-8"))["token"]

        bad = _request(httpd.server_port, "/api/paths/add-manual", {"path": str(work_dir), "rj": "RJ00000001"}, token, "https://evil.example")
        with pytest.raises(urllib.error.HTTPError) as exc:
            urllib.request.urlopen(bad, timeout=2)
        assert exc.value.code == 403

        missing_request = _request(httpd.server_port, "/api/paths/open-saved", {"rj": "RJ00000001", "path": missing}, token, origin)
        with pytest.raises(urllib.error.HTTPError) as exc:
            urllib.request.urlopen(missing_request, timeout=2)
        assert exc.value.code == 404
        assert json.loads(exc.value.read().decode("utf-8"))["status"] == "missing"

        wrong_dir = tmp_path / "RJ00000002 another work"
        wrong_dir.mkdir()
        for path, session, status in [(wrong_dir, token, 400), (work_dir, "", 403)]:
            invalid = _request(httpd.server_port, "/api/paths/add-manual",
                               {"rj": "RJ00000001", "path": str(path)}, session, origin)
            with pytest.raises(urllib.error.HTTPError) as exc:
                urllib.request.urlopen(invalid, timeout=2)
            assert exc.value.code == status

        manual = _request(httpd.server_port, "/api/paths/add-manual", {"rj": "RJ00000001", "path": str(work_dir)}, token, origin)
        with urllib.request.urlopen(manual, timeout=2) as response:
            assert json.loads(response.read().decode("utf-8"))["status"] == "added"
        with Store(db_path) as store:
            assert store.get_work("RJ00000001").local_paths == sorted([missing, str(work_dir)])

        saved = _request(httpd.server_port, "/api/paths/open-saved", {"rj": "RJ00000001", "path": str(work_dir)}, token, origin)
        with urllib.request.urlopen(saved, timeout=2):
            pass
        assert opened == [work_dir]
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=2)


def test_sensitive_api_rejects_invalid_json_without_echo(monkeypatch) -> None:
    monkeypatch.setattr(server, "SESSIONS", SessionTokens())
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{httpd.server_port}"
    try:
        with urllib.request.urlopen(f"{origin}/api/session", timeout=2) as response:
            token = json.loads(response.read().decode("utf-8"))["token"]
        secret = "private-path-fragment"
        request = urllib.request.Request(
            f"{origin}/api/paths/add-manual",
            data=("{" + secret).encode("utf-8"),
            headers={"Content-Type": "application/json", "Origin": origin, "X-Local-Session": token},
            method="POST",
        )
        with pytest.raises(urllib.error.HTTPError) as exc:
            urllib.request.urlopen(request, timeout=2)
        body = exc.value.read().decode("utf-8")
        assert exc.value.code == 400
        assert secret not in body
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=2)
