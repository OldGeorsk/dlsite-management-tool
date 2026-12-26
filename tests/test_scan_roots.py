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
                    offline.mkdir(parents=True)
                    for root in (first, a.parent, other, offline, disabled):
                        roots("add", path=str(root))
                    roots("add", path=str(first) + "/.")
                    roots("set-enabled", path=str(disabled), enabled=False)
                    with Store(db) as store:
                        self.assertEqual(len(store.list_scan_roots()), 5)
                        self.assertIn((str(disabled), False), store.list_scan_roots())

                    offline.rmdir()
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
                    offline.mkdir(parents=True)
                    roots("add", path=str(offline))
                    offline.rmdir()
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

    def test_v16_incremental_scan_migration_unowned_and_root_filtering(self) -> None:
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            db = folder / "legacy.sqlite3"
            root_a = folder / "audio"
            root_a2 = folder / "audio2"
            root_child = root_a / "2025"
            unowned_dir = folder / "legacy_dir"
            for d in (root_a / "RJ00000001 work1", root_child / "RJ00000002 work2", root_a2 / "RJ00000003 work3", unowned_dir / "RJ00000004 work4"):
                d.mkdir(parents=True)

            # Simulate a legacy database before v16 columns existed.
            import sqlite3
            conn = sqlite3.connect(db)
            conn.execute(
                "CREATE TABLE scan_roots (path_key TEXT PRIMARY KEY, path TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1)"
            )
            conn.execute("INSERT INTO scan_roots (path_key, path, enabled) VALUES (?, ?, 1)", (str(root_a).lower(), str(root_a)))
            conn.commit()
            conn.close()

            with Store(db) as store:
                store.upsert_scanned([Work(rj="RJ00000004", local_paths=[str(unowned_dir / "RJ00000004 work4")])])
                records = store.list_scan_root_records()
                self.assertEqual(len(records), 1)
                self.assertTrue(records[0]["scanned"])

            with (
                patch.object(server, "DB_PATH", db),
                patch.object(server, "JOBS", JobManager()),
                server.ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler) as httpd,
            ):
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                thread.start()
                self.addCleanup(thread.join, 5)
                try:
                    origin = f"http://127.0.0.1:{httpd.server_port}"

                    def call(route: str, body: dict | None = None) -> tuple[int, dict]:
                        conn = HTTPConnection("127.0.0.1", httpd.server_port, timeout=5)
                        try:
                            headers = {"Content-Type": "application/json", "Origin": origin}
                            if body is not None:
                                headers["X-Local-Session"] = token
                            conn.request("GET" if body is None else "POST", route,
                                         json.dumps(body) if body is not None else None, headers)
                            response = conn.getresponse()
                            return response.status, json.loads(response.read())
                        finally:
                            conn.close()

                    token = call("/api/session")[1]["token"]
                    missing = folder / "does_not_exist"
                    status, err = call("/api/scan-roots", {"action": "add", "path": str(missing)})
                    self.assertEqual(status, 400)
                    self.assertEqual(err["error_code"], "error.scan_root_missing")

                    # No new roots yet -> new_only should be rejected.
                    status, err = call("/api/scan", {"scope": "new_only"})
                    self.assertEqual(status, 400)
                    self.assertEqual(err["error_code"], "error.scan_no_new_roots")

                    # Add child root -> should report overlap_warnings and be scanned=False.
                    add_child = {"action": "add", "path": str(root_child), "confirmed_overlaps": []}
                    status, preview = call("/api/scan-roots", add_child)
                    self.assertEqual(status, 200)
                    self.assertTrue(preview["confirm_required"])
                    with Store(db) as store:
                        self.assertEqual(store.list_scan_roots(), [(str(root_a), True)])
                    add_child["confirmed_overlaps"] = preview["overlap_warnings"]
                    status, resp = call("/api/scan-roots", add_child)
                    self.assertEqual(status, 200)
                    self.assertTrue(resp["added"])
                    _, duplicate = call("/api/scan-roots", {"action": "add", "path": str(root_child) + "/."})
                    self.assertFalse(duplicate["added"])
                    self.assertEqual(duplicate["roots"], resp["roots"])
                    self.assertTrue(any(w["relation"] == "child_of" for w in resp["overlap_warnings"]))
                    self.assertIsInstance(resp["roots"][0]["created_at"], float)
                    self.assertEqual(resp["unowned_work_count"], 1)
                    self.assertEqual(len(resp["unowned_groups"]), 1)
                    self.assertEqual(resp["unowned_groups"][0]["path"], str(unowned_dir))

                    # Add root_a2 -> prefix boundary check against root_a.
                    status, _ = call("/api/scan-roots", {"action": "add", "path": str(root_a2)})
                    self.assertEqual(status, 200)

                    # Scan new_only -> should only scan root_child and root_a2, not root_a.
                    status, job_resp = call("/api/scan", {"scope": "new_only"})
                    self.assertEqual(status, 202, job_resp)
                    deadline = time.monotonic() + 5
                    while time.monotonic() < deadline:
                        job = call("/api/jobs/" + job_resp["job_id"])[1]["job"]
                        if job["status"] != "running":
                            break
                        time.sleep(0.02)
                    self.assertEqual(job["status"], "success")
                    self.assertEqual(set(job["scan_roots"]), {str(root_child), str(root_a2)})
                    self.assertEqual(job["scanned_works"], 2)

                    # Prefix boundary: /api/works?root=audio must NOT include RJ00000003 from audio2.
                    import urllib.parse
                    _, works_a = call("/api/works?root=" + urllib.parse.quote(str(root_a)))
                    self.assertEqual([w["rj"] for w in works_a["works"]], ["RJ00000002"])

                    _, works_unowned = call("/api/works?unowned=1")
                    self.assertEqual([w["rj"] for w in works_unowned["works"]], ["RJ00000004"])

                    with Store(db) as store:
                        store.set_scan_root_enabled(str(root_child), False)
                        store.upsert_scanned([
                            Work("RJ00000002", local_paths=[
                                str(root_child / "another" / "RJ00000002"), str(unowned_dir / "RJ00000002")
                            ]),
                            Work("RJ00000005"),
                        ])
                    with patch.object(Store, "list_works", side_effect=AssertionError("unnecessary metadata")):
                        status, summary = call("/api/scan-roots", {"action": "list"})
                    self.assertEqual(status, 200)
                    self.assertEqual(summary["total_works"], 4)
                    self.assertEqual({r["path"]: r["work_count"] for r in summary["roots"]},
                                     {str(root_a): 1, str(root_child): 1, str(root_a2): 1})
                    self.assertEqual(summary["unowned_work_count"], 2)
                    self.assertEqual(summary["unowned_groups"], [
                        {"path": str(unowned_dir), "work_count": 2, "exists": True}
                    ])
                finally:
                    httpd.shutdown()
