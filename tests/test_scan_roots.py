from __future__ import annotations

import json
import threading
import time
import unittest
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import server
from dlsite_tool.db import Store
from dlsite_tool.jobs import JobManager
from dlsite_tool.models import Work
from dlsite_tool.scanner import scan_library


class ScanRootsTest(unittest.TestCase):
    def test_scan_batch_and_persisted_configuration(self) -> None:
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            db = folder / "old.sqlite3"
            first, other, offline, disabled = (folder / name for name in ("a", "b", "offline", "disabled"))
            a = first / "nested" / "RJ123456 a"
            b = other / "RJ123456 b"
            for directory in (a / "RJ234567 hidden", b, disabled / "RJ345678 disabled"):
                directory.mkdir(parents=True)
            old_path = str(folder / "older" / "RJ123456 old")
            with Store(db) as store:
                store.upsert_scanned([Work(rj="RJ123456", local_paths=[old_path, str(a)])])
                store.conn.execute("DROP TABLE scan_roots")
                store.conn.commit()

            entered = threading.Event()
            release = threading.Event()
            fetches: list[str] = []

            def scan(root: str, *, strict: bool) -> list[Work]:
                if root == str(first):
                    entered.set()
                    if not release.wait(timeout=10):
                        raise TimeoutError("test never released the scan")
                return scan_library(root, strict=strict)

            def fetch(rj: str, *, proxy: str) -> Work:
                fetches.append(rj)
                return Work(rj=rj, official_title="Synthetic")

            with (
                patch.object(server, "DB_PATH", db),
                patch.object(server, "JOBS", JobManager()),
                patch.object(server, "scan_library", scan),
                patch.object(server, "fetch_metadata", fetch),
                server.ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler) as httpd,
            ):
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                thread.start()
                self.addCleanup(thread.join, 5)
                try:
                    origin = f"http://127.0.0.1:{httpd.server_port}"

                    def call(route: str, body: dict | None = None, *, trusted: bool = True) -> tuple[int, dict]:
                        conn = HTTPConnection("127.0.0.1", httpd.server_port, timeout=5)
                        try:
                            headers = {"Content-Type": "application/json", "Origin": origin if trusted else "https://example.invalid"}
                            if body is not None:
                                headers["X-Local-Session"] = token
                            conn.request("GET" if body is None else "POST", route,
                                         json.dumps(body) if body is not None else None, headers)
                            response = conn.getresponse()
                            return response.status, json.loads(response.read())
                        finally:
                            conn.close()

                    def roots(action: str, **fields: object) -> list[dict]:
                        status, response = call("/api/scan-roots", {"action": action, **fields})
                        self.assertEqual(status, 200, response)
                        return response["roots"]

                    def start_scan(*, fetch_metadata: bool = False) -> str:
                        status, response = call("/api/scan", {"fetch": fetch_metadata})
                        self.assertEqual(status, 202, response)
                        return "/api/jobs/" + response["job_id"]

                    def wait_for_job(route: str) -> dict:
                        deadline = time.monotonic() + 5
                        while time.monotonic() < deadline:
                            job = call(route)[1]["job"]
                            if job["status"] != "running":
                                return job
                            time.sleep(0.02)
                        self.fail("Scan did not finish")

                    token = call("/api/session")[1]["token"]
                    self.assertEqual(roots("list"), [])
                    self.assertEqual(call("/api/scan", {})[1]["error_code"], "error.scan_roots_required")
                    self.assertEqual(call("/api/scan-roots", {"action": "add", "path": str(first)}, trusted=False)[0], 403)
                    self.assertEqual(call("/api/scan-roots", {"action": "add", "path": "relative"})[0], 400)
                    for root in (first, a.parent, other, offline, disabled):
                        roots("add", path=str(root))
                    roots("add", path=str(first) + "/.")
                    roots("set-enabled", path=str(disabled), enabled=False)
                    with Store(db) as store:
                        self.assertEqual(len(store.list_scan_roots()), 5)
                        self.assertIn((str(disabled), False), store.list_scan_roots())

                    route = start_scan(fetch_metadata=True)
                    self.assertTrue(entered.wait(timeout=5))
                    self.assertEqual(call(route)[1]["job"]["current_root"], str(first))
                    for endpoint in ("/api/scan", "/api/fetch", "/api/metrics/refresh"):
                        self.assertNotEqual(call(endpoint, {})[0], 202)
                    roots("set-enabled", path=str(other), enabled=False)
                    release.set()
                    job = wait_for_job(route)
                    self.assertEqual(job["status"], "partial")
                    self.assertEqual(set(job["scan_errors"]), {str(offline)})
                    self.assertEqual(job["scan_total"], 4)
                    self.assertEqual(job["scanned_works"], 1)
                    self.assertEqual(fetches, ["RJ123456"])

                    roots("remove", path=str(offline))
                    self.assertEqual(wait_for_job(start_scan())["status"], "success")
                    for root in (first, a.parent, other):
                        roots("remove", path=str(root))
                    roots("add", path=str(offline))
                    failed = wait_for_job(start_scan())
                    self.assertEqual(failed["status"], "failed")
                    self.assertEqual(set(failed["scan_errors"]), {str(offline)})

                    with Store(db) as store:
                        works = store.list_works()
                        self.assertEqual([work.rj for work in works], ["RJ123456"])
                        self.assertEqual(set(works[0].local_paths), {old_path, str(a), str(b)})
                        self.assertEqual(len(works[0].local_paths), 3)
                        self.assertEqual(works[0].official_title, "Synthetic")
                finally:
                    release.set()
                    httpd.shutdown()

    def test_strict_scan_reports_walk_error(self) -> None:
        with TemporaryDirectory() as root:
            def walk(_path: Path, *, onerror):
                if onerror:
                    onerror(PermissionError("synthetic access failure"))
                return []

            with patch("dlsite_tool.scanner.os.walk", walk):
                self.assertEqual(scan_library(root), [])
                with self.assertRaisesRegex(PermissionError, "synthetic access failure"):
                    scan_library(root, strict=True)
