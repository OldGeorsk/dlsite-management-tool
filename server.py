from __future__ import annotations

import concurrent.futures
import hmac
import json
import secrets
import mimetypes
import os
import select
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable

from dlsite_tool import covers, listening, media
from dlsite_tool.db import Store, is_path_under_root, local_path_key
from dlsite_tool.exporter import export_xlsx
from dlsite_tool.jobs import JobManager, JobReporter, STAGE_FETCH, STAGE_SCAN, STAGE_WRITE
from dlsite_tool.local_access import SessionTokens
from dlsite_tool.models import Work, utc_now_iso
from dlsite_tool.scanner import extract_rj, scan_library
from dlsite_tool.scraper import (
    DEFAULT_METADATA_WORKERS,
    DEFAULT_METRICS_WORKERS,
    DEFAULT_RATE_LIMIT,
    METRICS_BATCH_SIZE,
    JobCancelledError,
    RateLimitCircuitOpen,
    RequestPacer,
    fetch_metadata,
    fetch_metrics,
    fetch_metrics_batch,
)
from dlsite_tool.stats import build_stats, filter_works, search_library

_DEFAULT_FETCH_METADATA = fetch_metadata
_DEFAULT_FETCH_METRICS = fetch_metrics


HOST = "127.0.0.1"
PORT = int(os.environ.get("DLSITE_TOOL_PORT", "8765"))
ROOT = Path(__file__).parent
STATIC = ROOT / "static"
EXPORT_DIR = ROOT / "exports"
DB_PATH = ROOT / "data" / "dlsite_tool.sqlite3"
JOBS = JobManager()
SESSIONS = SessionTokens()
CLEANUP_KEY = secrets.token_bytes(32)
ERROR_CODES = {
    "Not found": "error.not_found",
    "请求 JSON 无效": "error.invalid_json",
    "请求来源无效": "error.invalid_origin",
    "请求必须使用 JSON": "error.json_required",
    "页面会话已失效，请刷新页面": "error.session_expired",
    "该路径不属于当前作品": "error.path_not_owned",
    "无法打开该目录": "error.open_directory",
    "补充路径不存在或不是目录": "error.path_invalid",
    "目录自身名称不包含当前作品的同一 RJ 号": "error.path_rj_mismatch",
    "作品不存在": "error.work_missing",
    "请先启用至少一个扫描目录": "error.scan_roots_required",
    "请输入完整的目录路径": "error.scan_root_absolute",
    "扫描目录操作无效": "error.scan_root_action",
    "扫描目录不存在或不是文件夹": "error.scan_root_missing",
    "没有待扫描的新目录": "error.scan_no_new_roots",
    "扫描范围无效": "error.scan_scope_invalid",
    "指定的扫描目录不在已配置列表中": "error.scan_root_unknown",
    "force 必须是布尔值": "error.force_boolean",
    "任务不存在": "error.job_missing",
    "排序字段无效": "error.invalid_sort_field",
    "排序方向必须是 asc 或 desc": "error.invalid_sort_direction",
    "指定排序方向前必须选择排序字段": "error.sort_field_required",
    "发售年份必须是四位数字": "error.invalid_release_year",
    "抓取状态无效": "error.invalid_status",
}
SENSITIVE_PATHS = {
    "/api/scan-roots",
    "/api/scan",
    "/api/paths/open-saved",
    "/api/audio",
    "/api/player",
    "/api/listening",
    "/api/covers",
    "/api/paths/add-manual",
}


class WebUIServer(ThreadingHTTPServer):
    timeout = 0.5

    def __init__(self, port: int) -> None:
        super().__init__((HOST, port), AppHandler)
        self._views_lock = threading.Lock()
        self._views = 0
        self._active_requests = 0
        self._close_after = time.monotonic() + 30

    def touch(self, grace: float = 5.0) -> None:
        with self._views_lock:
            self._close_after = max(self._close_after, time.monotonic() + grace)

    def update_views(self, change: int) -> None:
        with self._views_lock:
            self._views = max(0, self._views + change)
            if self._views == 0:
                # Keep the listener alive while the browser reloads or navigates.
                self._close_after = max(self._close_after, time.monotonic() + 5.0)

    def process_request_thread(self, request: object, client_address: object) -> None:
        with self._views_lock:
            self._active_requests += 1
            self._close_after = max(self._close_after, time.monotonic() + 5.0)
        try:
            super().process_request_thread(request, client_address)
        finally:
            with self._views_lock:
                self._active_requests = max(0, self._active_requests - 1)
                self._close_after = max(self._close_after, time.monotonic() + 5.0)

    def handle_error(self, request: object, client_address: object) -> None:
        _, exc, _ = sys.exc_info()
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)) or sys.stderr is None:
            return
        super().handle_error(request, client_address)

    def should_exit(self) -> bool:
        with self._views_lock:
            return (
                self._views == 0
                and self._active_requests == 0
                and time.monotonic() >= self._close_after
                and not JOBS.is_running()
            )


class AppHandler(BaseHTTPRequestHandler):
    server_version = "DLsiteTool/1.0"

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/":
            self._send_file(STATIC / "index.html")
        elif parsed.path in {"/stats", "/stats/"}:
            self._send_file(STATIC / ("stats.html" if parsed.query else "dashboard.html"))
        elif parsed.path == "/api/works":
            self._works(parsed.query)
        elif parsed.path == "/api/stats":
            self._stats(parsed.query)
        elif parsed.path == "/api/export":
            self._export(parsed.query)
        elif parsed.path == "/api/audio":
            media.stream(self, urllib.parse.parse_qs(parsed.query).get("id", [""])[0], DB_PATH, SESSIONS)
        elif parsed.path == "/api/session":
            self._session()
        elif parsed.path == "/api/web-ui":
            self._web_ui_connection()
        elif parsed.path.startswith("/api/jobs/"):
            self._job_status(parsed.path.removeprefix("/api/jobs/"))
        elif parsed.path.startswith("/static/"):
            self._send_file(STATIC / parsed.path.removeprefix("/static/"))
        else:
            self._json({"error": "Not found"}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        try:
            if parsed.path == "/api/covers":
                self._covers()
            elif parsed.path == "/api/listening":
                if not self._validate_sensitive_request():
                    return
                payload = self._read_json()
                try:
                    with Store(DB_PATH) as store:
                        result = listening.request(store, payload, self.headers["X-Local-Session"])
                except sqlite3.Error:
                    self._json({"error": "聆听记录不可用"}, HTTPStatus.SERVICE_UNAVAILABLE)
                    return
                self._json(result, headers={"Cache-Control": "no-store"})
            elif parsed.path == "/api/player":
                if not self._validate_sensitive_request():
                    return
                payload = self._read_json()
                try:
                    with Store(DB_PATH) as store:
                        result = media.request(store, payload, self.headers["X-Local-Session"])
                        if payload.get("action") == "play":
                            result["listening"] = listening.settings(store.conn)
                except (OSError, ValueError, RuntimeError, sqlite3.Error):
                    self._json({"error": "文件不可用或无法读取"}, HTTPStatus.BAD_REQUEST)
                    return
                self._json(result, headers={"Cache-Control": "no-store"})
            elif parsed.path == "/api/scan":
                self._scan()
            elif parsed.path == "/api/scan-roots":
                self._scan_roots()
            elif parsed.path == "/api/fetch":
                self._fetch_missing()
            elif parsed.path == "/api/metrics/refresh":
                self._refresh_metrics()
            elif parsed.path.startswith("/api/jobs/") and parsed.path.endswith("/cancel"):
                job_id = parsed.path.removeprefix("/api/jobs/").removesuffix("/cancel")
                self._cancel_job(job_id)
            elif parsed.path == "/api/paths/open-saved":
                self._open_saved_path()
            elif parsed.path == "/api/paths/add-manual":
                self._add_manual_path()
            else:
                self._json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            self._json({"error": "请求 JSON 无效"}, HTTPStatus.BAD_REQUEST)

    def log_message(self, format: str, *args: object) -> None:
        if sys.stdout is None:
            return
        route = urllib.parse.urlparse(self.path).path
        if route in SENSITIVE_PATHS:
            status = args[1] if len(args) > 1 else "-"
            print(f"[server] local-path action - {status}")
            return
        print(f"[server] {self.address_string()} - {format % args}")

    def _session(self) -> None:
        self._json({"token": SESSIONS.issue()}, headers={"Cache-Control": "no-store"})

    def _web_ui_connection(self) -> None:
        server = self.server
        if not isinstance(server, WebUIServer):
            self.send_response(HTTPStatus.NO_CONTENT)
            self.end_headers()
            return
        expected_host = f"{HOST}:{server.server_port}"
        if self.headers.get("Host") != expected_host or self.headers.get("Sec-Fetch-Site") != "same-origin":
            self.send_error(HTTPStatus.FORBIDDEN)
            return

        server.update_views(1)
        try:
            self.connection.settimeout(2)
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            # The connection tracks even a background tab with throttled JavaScript timers.
            while True:
                self.wfile.write(b":\n\n")
                readable, _, _ = select.select([self.connection], [], [], 2)
                if readable:
                    break
        except OSError:
            pass
        finally:
            server.update_views(-1)

    def _validate_sensitive_request(self) -> bool:
        host = self.headers.get("Host", "")
        expected_host = f"127.0.0.1:{self.server.server_address[1]}"
        origin = self.headers.get("Origin", "")
        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if host != expected_host or origin != f"http://{expected_host}":
            self._json({"error": "请求来源无效"}, HTTPStatus.FORBIDDEN)
            return False
        if content_type != "application/json":
            self._json({"error": "请求必须使用 JSON"}, HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
            return False
        if not SESSIONS.valid(self.headers.get("X-Local-Session", "")):
            self._json({"error": "页面会话已失效，请刷新页面"}, HTTPStatus.FORBIDDEN)
            return False
        return True

    def _open_saved_path(self) -> None:
        if not self._validate_sensitive_request():
            return
        payload = self._read_json()
        rj = str(payload.get("rj", "")).strip().upper()
        path = str(payload.get("path", ""))
        with Store(DB_PATH) as store:
            work = store.get_work(rj)
        if not work or path not in work.local_paths:
            self._json({"error": "该路径不属于当前作品"}, HTTPStatus.FORBIDDEN)
            return
        target = Path(path)
        if not target.is_absolute() or not target.is_dir():
            self._json({"status": "missing"}, HTTPStatus.NOT_FOUND)
            return
        try:
            open_directory(target)
            self._json({"status": "opened"})
        except OSError:
            self._json({"error": "无法打开该目录"}, HTTPStatus.BAD_REQUEST)

    def _add_manual_path(self) -> None:
        if not self._validate_sensitive_request():
            return
        payload = self._read_json()
        rj = str(payload.get("rj", "")).strip().upper()
        path = str(payload.get("path", "")).strip()
        target = Path(path)
        if not target.is_absolute() or not target.is_dir():
            self._json({"error": "补充路径不存在或不是目录"}, HTTPStatus.BAD_REQUEST)
            return
        if extract_rj(target.name) != rj:
            self._json({"error": "目录自身名称不包含当前作品的同一 RJ 号"}, HTTPStatus.BAD_REQUEST)
            return
        with Store(DB_PATH) as store:
            if not store.get_work(rj):
                self._json({"error": "作品不存在"}, HTTPStatus.NOT_FOUND)
                return
            added = store.add_path(rj, str(target.resolve()))
        self._json({"status": "added" if added else "exists"})

    def _scan_roots(self) -> None:
        if not self._validate_sensitive_request():
            return
        payload = self._read_json()
        action = payload.get("action")
        if action not in ("list", "add", "set-enabled", "remove", "preview-cleanup", "cleanup") or (
            action == "set-enabled" and not isinstance(payload.get("enabled"), bool)
        ):
            self._json({"error": "扫描目录操作无效"}, HTTPStatus.BAD_REQUEST)
            return

        path = ""
        if action != "list":
            raw_path = payload.get("path")
            if isinstance(raw_path, str) and "\0" not in raw_path:
                try:
                    expanded = Path(raw_path.strip()).expanduser()
                    if expanded.is_absolute():
                        path = os.path.normpath(expanded)
                except RuntimeError:
                    pass
            if not path:
                self._json({"error": "请输入完整的目录路径"}, HTTPStatus.BAD_REQUEST)
                return

        if action in ("preview-cleanup", "cleanup"):
            with Store(DB_PATH) as store, store.conn:
                if action == "cleanup":
                    store.conn.execute("BEGIN IMMEDIATE")
                rows, protected = store.stale_paths(path)
                # Bind confirmation to the exact preview, even if counts stay unchanged.
                plan = json.dumps([path, rows, sorted(protected)]).encode()
                token = hmac.digest(CLEANUP_KEY, plan, "sha256").hex()
                if action == "preview-cleanup":
                    self._json({"paths": len(rows), "works": len({rj for rj, _ in rows}),
                                "protected": len(protected), "token": token},
                               headers={"Cache-Control": "no-store"})
                    return
                if not rows or payload.get("token") != token:
                    self._json({"error": "路径状态已变化，请重新预览", "error_code": "cleanup.changed"},
                               HTTPStatus.CONFLICT)
                    return
                store.conn.executemany("DELETE FROM work_paths WHERE rj = ? AND path = ?", rows)

        overlap_warnings: list[dict[str, str]] = []
        with Store(DB_PATH) as store:
            if action == "add":
                if not Path(path).is_dir():
                    self._json({"error": "扫描目录不存在或不是文件夹"}, HTTPStatus.BAD_REQUEST)
                    return
                new_key = local_path_key(path)
                # Recheck the overlap list under the same write lock as the insert.
                store.conn.execute("BEGIN IMMEDIATE")
                for existing_path, _ in store.list_scan_roots():
                    if local_path_key(existing_path) == new_key:
                        overlap_warnings.clear()
                        break
                    if is_path_under_root(path, existing_path):
                        overlap_warnings.append({"relation": "child_of", "path": existing_path})
                    elif is_path_under_root(existing_path, path):
                        overlap_warnings.append({"relation": "parent_of", "path": existing_path})
                if overlap_warnings and payload.get("confirmed_overlaps", overlap_warnings) != overlap_warnings:
                    store.conn.rollback()
                    self._json({"confirm_required": True, "overlap_warnings": overlap_warnings},
                               headers={"Cache-Control": "no-store"})
                    return
                added = store.add_scan_root(path)
            elif action == "set-enabled":
                store.set_scan_root_enabled(path, payload["enabled"] is True)
            elif action == "remove":
                store.remove_scan_root(path)
            records = store.list_scan_root_records()
            total_works = store.conn.execute("SELECT count(*) FROM works").fetchone()[0]
            paths = store.conn.execute(
                "SELECT rj, path FROM work_paths JOIN works USING (rj) ORDER BY rj, path"
            ).fetchall()

        # A path can belong to both a parent and a child root. Count each RJ once per root.
        root_keys = [local_path_key(str(record["path"])) for record in records]
        prefixes = [key.rstrip("\\/") + os.sep for key in root_keys]
        root_rjs = [set() for _ in records]
        unowned_rjs: set[str] = set()
        group_rjs: dict[str, tuple[str, set[str]]] = {}
        for rj, item in paths:
            key = local_path_key(item) if item else ""
            owned = False
            for i, root_key in enumerate(root_keys):
                if key == root_key or key.startswith(prefixes[i]):
                    root_rjs[i].add(rj)
                    owned = True
            if owned:
                continue
            unowned_rjs.add(rj)
            parent = os.path.dirname(os.path.normpath(item))
            if parent:
                group_rjs.setdefault(local_path_key(parent), (parent, set()))[1].add(rj)

        rich_roots = []
        for record, rjs in zip(records, root_rjs):
            root_path = str(record["path"])
            exists = Path(root_path).is_dir()
            created_at: float | None = None
            if exists:
                try:
                    st = os.stat(root_path)
                    created_at = float(getattr(st, "st_birthtime", st.st_ctime))
                except OSError:
                    created_at = None
            rich_roots.append({
                **record,
                "exists": exists,
                "created_at": created_at,
                "work_count": len(rjs),
            })

        unowned_groups = [
            {
                "path": display_parent,
                "work_count": len(rj_set),
                "exists": Path(display_parent).is_dir(),
            }
            for display_parent, rj_set in sorted(
                group_rjs.values(),
                key=lambda item: (-len(item[1]), item[0]),
            )
        ]

        self._json(
            {
                "roots": rich_roots,
                "total_works": total_works,
                **({"added": added, "added_path": path} if action == "add" else {}),
                "unowned_work_count": len(unowned_rjs),
                "unowned_groups": unowned_groups,
                "overlap_warnings": overlap_warnings,
            },
            headers={"Cache-Control": "no-store"},
        )

    def _scan(self) -> None:
        if not self._validate_sensitive_request():
            return
        payload = self._read_json()
        should_fetch = bool(payload.get("fetch", False))
        proxy = str(payload.get("proxy", "")).strip()
        scope = str(payload.get("scope", "all_enabled")).strip() or "all_enabled"
        with Store(DB_PATH) as store:
            records = store.list_scan_root_records()

        if scope == "new_only":
            roots = tuple(str(record["path"]) for record in records if record["enabled"] and not record["scanned"])
            if not roots:
                self._json({"error": "没有待扫描的新目录"}, HTTPStatus.BAD_REQUEST)
                return
        elif scope == "all_enabled":
            roots = tuple(str(record["path"]) for record in records if record["enabled"])
            if not roots:
                self._json({"error": "请先启用至少一个扫描目录"}, HTTPStatus.BAD_REQUEST)
                return
        elif scope == "roots":
            raw_roots = payload.get("roots")
            if not isinstance(raw_roots, list) or not raw_roots or not all(isinstance(item, str) for item in raw_roots):
                self._json({"error": "指定的扫描目录不在已配置列表中"}, HTTPStatus.BAD_REQUEST)
                return
            by_key = {local_path_key(str(record["path"])): str(record["path"]) for record in records}
            selected: list[str] = []
            seen: set[str] = set()
            for raw in raw_roots:
                key = local_path_key(raw)
                if key not in by_key:
                    self._json({"error": "指定的扫描目录不在已配置列表中"}, HTTPStatus.BAD_REQUEST)
                    return
                if key not in seen:
                    seen.add(key)
                    selected.append(by_key[key])
            roots = tuple(selected)
        else:
            self._json({"error": "扫描范围无效"}, HTTPStatus.BAD_REQUEST)
            return

        try:
            job = JOBS.start(
                "scan_fetch" if should_fetch else "scan",
                lambda reporter: _run_scan_job(reporter, roots, should_fetch, proxy),
            )
            self._json({"job_id": job.id, "job": job.to_dict()}, HTTPStatus.ACCEPTED)
        except Exception as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)

    def _covers(self) -> None:
        if not self._validate_sensitive_request():
            return
        body = self._read_json(covers.MAX_BYTES * 4 // 3 + 4096)
        try:
            if body.get("action") == "fill":
                proxy = str(body.get("proxy", "")).strip()
                match_local = bool(body.get("match_local", False))
                job = JOBS.start(
                    "covers",
                    lambda reporter: covers.fill(DB_PATH, reporter, proxy, match_local=match_local),
                )
                self._json({"job_id": job.id, "job": job.to_dict()}, HTTPStatus.ACCEPTED)
                return
            with Store(DB_PATH) as store:
                result = covers.request(store, body)
        except (RuntimeError, sqlite3.Error, *covers.IMAGE_ERRORS):
            self._json({"error": "封面操作失败"}, HTTPStatus.BAD_REQUEST)
            return
        if isinstance(result, bytes):
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "image/webp")
            self.send_header("Content-Length", str(len(result)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(result)
        elif result is None:
            self._json({"error": "封面不可用"}, HTTPStatus.NOT_FOUND)
        else:
            self._json(result, headers={"Cache-Control": "no-store"})

    def _fetch_missing(self) -> None:
        payload = self._read_json()
        proxy = str(payload.get("proxy", "")).strip()
        try:
            job = JOBS.start(
                "fetch",
                lambda reporter: _run_fetch_missing_job(reporter, proxy),
            )
            self._json({"job_id": job.id, "job": job.to_dict()}, HTTPStatus.ACCEPTED)
        except Exception as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)

    def _refresh_metrics(self) -> None:
        payload = self._read_json()
        proxy = str(payload.get("proxy", "")).strip()
        force = payload.get("force", False)
        if not isinstance(force, bool):
            self._json({"error": "force 必须是布尔值"}, HTTPStatus.BAD_REQUEST)
            return
        try:
            job = JOBS.start(
                "metrics_refresh",
                lambda reporter: _run_metrics_refresh_job(reporter, proxy, force),
            )
            self._json({"job_id": job.id, "job": job.to_dict()}, HTTPStatus.ACCEPTED)
        except Exception as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)

    def _job_status(self, job_id: str) -> None:
        job = JOBS.get(job_id.strip())
        if not job:
            self._json({"error": "任务不存在"}, HTTPStatus.NOT_FOUND)
            return
        self._json({"job": job.to_dict()})

    def _cancel_job(self, job_id: str) -> None:
        job = JOBS.cancel(job_id.strip())
        if not job:
            self._json({"error": "任务不存在"}, HTTPStatus.NOT_FOUND)
            return
        self._json({"job": job.to_dict()})

    def _works(self, query: str) -> None:
        filters = parse_search_query(query)
        try:
            with Store(DB_PATH) as store:
                all_works = store.list_works()
                known_roots = [path for path, _ in store.list_scan_roots()]
            result = search_library(all_works, known_roots=known_roots, **filters)
        except ValueError as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return
        self._json(
            {
                "works": [work.to_dict() for work in result["works"]],
                "total_works": result["total_works"],
                "matched_works": result["matched_works"],
                "query": result["query"],
                "facets": result["facets"],
            }
        )

    def _stats(self, query: str) -> None:
        filters = parse_query_filters(query, include_entities=False)
        try:
            with Store(DB_PATH) as store:
                works = store.list_works()
            payload = build_stats(works, **filters)
        except ValueError as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return
        self._json(payload)

    def _export(self, query: str) -> None:
        query_params = urllib.parse.parse_qs(query, keep_blank_values=False)
        lang = str(query_params.pop("lang", ["zh-CN"])[0])
        lang = lang if lang in {"zh-CN", "en"} else "zh-CN"
        search_query = urllib.parse.urlencode(query_params, doseq=True)
        filters = parse_search_query(search_query)
        try:
            with Store(DB_PATH) as store:
                all_works = store.list_works()
                known_roots = [path for path, _ in store.list_scan_roots()]
            result = search_library(all_works, known_roots=known_roots, **filters)
        except ValueError as exc:
            self._json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return
        output = export_xlsx(result["works"], EXPORT_DIR / "dlsite_works.xlsx", lang=lang)
        data = output.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        self.send_header("Content-Disposition", 'attachment; filename="dlsite_works.xlsx"')
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self, max_size: int = 64 * 1024) -> dict[str, object]:
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 <= length <= max_size:
            raise ValueError("request too large")
        raw = self.rfile.read(length) if length else b"{}"
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("JSON object required")
        return payload

    def _json(self, payload: dict[str, object], status: HTTPStatus = HTTPStatus.OK,
              headers: dict[str, str] | None = None) -> None:
        if "error" in payload and "error_code" not in payload:
            message = str(payload["error"])
            payload = dict(payload)
            payload["error_code"] = ERROR_CODES.get(message, "error.unexpected")
            payload["error_params"] = {}
            if message not in ERROR_CODES:
                payload["error_detail"] = message
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_file(self, path: Path) -> None:
        if not path.exists() or not path.is_file():
            self._json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
            return
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def _run_scan_job(reporter: JobReporter, roots: tuple[str, ...], should_fetch: bool, proxy: str) -> None:
    reporter.update(
        stage=STAGE_SCAN, stage_code="job.stage.scan", total=len(roots), scan_total=len(roots),
        scan_roots=list(roots),
        message="正在扫描目录", message_code="job.message.scanning", message_params={},
    )
    works: dict[str, Work] = {}
    errors: dict[str, str] = {}
    outcomes: list[tuple[str, bool, str]] = []
    for index, root in enumerate(roots, start=1):
        if reporter.is_cancelled():
            break
        reporter.update(current_root=root)
        try:
            for work in scan_library(root, strict=True):
                merged = works.setdefault(work.rj, work)
                if merged is not work:
                    merged.local_title = merged.local_title or work.local_title
                    merged.local_paths.extend(work.local_paths)
            outcomes.append((root, True, ""))
        except OSError as exc:
            message = str(exc)
            errors[root] = message
            outcomes.append((root, False, message))
        reporter.update(completed=index, scan_errors=errors)

    scanned_at = utc_now_iso()
    with Store(DB_PATH) as store:
        for root, ok, error_text in outcomes:
            store.record_scan_root_result(
                root,
                scanned=True if ok else None,
                last_scanned_at=scanned_at,
                last_error=error_text,
            )

    if len(errors) == len(roots):
        raise OSError("所有扫描目录均未完成扫描")

    scanned = sorted(works.values(), key=lambda work: work.rj)
    reporter.update(
        stage=STAGE_WRITE,
        current_root="",
        total=len(scanned),
        completed=0,
        message=f"扫描到 {len(scanned)} 个作品，正在写入缓存",
        stage_code="job.stage.write",
        message_code="job.message.scan_found",
        message_params={"count": len(scanned)},
    )

    with Store(DB_PATH) as store:
        store.upsert_scanned(scanned)
    reporter.update(scanned_works=len(scanned))

    if reporter.is_cancelled():
        return

    if should_fetch:
        _fetch_works(reporter, scanned, proxy)
    else:
        reporter.update(
            completed=len(scanned),
            message=f"本次扫描识别 {len(scanned)} 个作品",
            message_code="job.message.scan_complete",
            message_params={"count": len(scanned)},
        )


def _run_fetch_missing_job(reporter: JobReporter, proxy: str) -> None:
    with Store(DB_PATH) as store:
        works = [work for work in store.list_works() if work.fetch_status != "成功"]
    _fetch_works(reporter, works, proxy)


def _make_pacer(reporter: JobReporter, rate_limit: float) -> RequestPacer:
    def on_cooldown(wait_sec: float, reason: str) -> None:
        if reporter.is_cancelled():
            return
        seconds = max(1, round(wait_sec))
        reporter.update(
            message=f"触发官网限流，等待 {seconds} 秒后继续",
            message_code="job.message.rate_limited",
            message_params={"seconds": seconds},
            last_error=reason,
        )

    return RequestPacer(rate_limit=rate_limit, on_cooldown=on_cooldown)


def _fetch_works(
    reporter: JobReporter,
    works: list[Work],
    proxy: str,
    *,
    workers: int = DEFAULT_METADATA_WORKERS,
    rate_limit: float = DEFAULT_RATE_LIMIT,
) -> None:
    total = len(works)
    reporter.update(
        stage=STAGE_FETCH,
        total=total,
        completed=0,
        current_rj="",
        message=f"准备抓取 {total} 个作品",
        stage_code="job.stage.fetch",
        message_code="job.message.fetch_preparing",
        message_params={"total": total},
    )
    if total == 0:
        reporter.update(message="没有需要抓取的作品", message_code="job.message.fetch_none", message_params={})
        return

    pacer = _make_pacer(reporter, rate_limit)
    use_managed = fetch_metadata is _DEFAULT_FETCH_METADATA
    max_workers = max(1, min(workers, total))
    max_in_flight = max_workers * 2
    completed = 0
    work_iter = iter(works)
    in_flight: dict[concurrent.futures.Future[Work], str] = {}

    def run_one(rj: str) -> Work:
        if use_managed:
            return fetch_metadata(
                rj,
                proxy=proxy,
                pacer=pacer,
                max_retries=2,
                cancel_event=reporter.cancel_event,
            )
        return fetch_metadata(rj, proxy=proxy)

    with Store(DB_PATH) as store, concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
        while True:
            while len(in_flight) < max_in_flight and not reporter.is_cancelled() and not pacer.tripped:
                try:
                    work = next(work_iter)
                except StopIteration:
                    break
                in_flight[pool.submit(run_one, work.rj)] = work.rj

            if not in_flight:
                break

            done, _ = concurrent.futures.wait(
                in_flight,
                return_when=concurrent.futures.FIRST_COMPLETED,
            )
            for fut in done:
                rj = in_flight.pop(fut)
                try:
                    metadata = fut.result()
                except (JobCancelledError, RateLimitCircuitOpen):
                    continue
                store.update_metadata(metadata)
                completed += 1
                update_fields: dict[str, object] = {
                    "completed": completed,
                    "current_rj": metadata.rj,
                }
                if metadata.failure_reason:
                    update_fields["last_error"] = f"{metadata.rj}: {metadata.failure_reason}"
                if not reporter.is_cancelled():
                    update_fields["message"] = f"已完成 {completed}/{total}"
                    update_fields["message_code"] = "job.message.progress"
                    update_fields["message_params"] = {"completed": completed, "total": total}
                reporter.update(**update_fields)

    if reporter.is_cancelled():
        reporter.finish_cancelled(
            message_params={"completed": completed, "total": total},
        )
    elif pacer.tripped:
        reporter.finish_partial(
            message=f"连续触发官网限流已暂停，已保留 {completed}/{total} 部进度",
            message_code="job.message.rate_limit_stopped",
            message_params={"completed": completed, "total": total},
            last_error=pacer.trip_reason,
        )


def _metric_candidates(works: list[Work], force: bool) -> list[Work]:
    if force:
        return works
    return [
        work
        for work in works
        if work.sales_count is None or work.rating_count is None
    ]


def _run_metrics_refresh_job(reporter: JobReporter, proxy: str, force: bool) -> None:
    with Store(DB_PATH) as store:
        works = _metric_candidates(store.list_works(), force)
    _fetch_metrics_works(reporter, works, proxy)


def _fetch_metrics_works(
    reporter: JobReporter,
    works: list[Work],
    proxy: str,
    *,
    workers: int = DEFAULT_METRICS_WORKERS,
    batch_size: int = METRICS_BATCH_SIZE,
    rate_limit: float = DEFAULT_RATE_LIMIT,
) -> None:
    total = len(works)
    reporter.update(
        stage=STAGE_FETCH,
        total=total,
        completed=0,
        current_rj="",
        message=f"准备刷新 {total} 个作品的销量与评价",
        stage_code="job.stage.fetch",
        message_code="job.message.metrics_preparing",
        message_params={"total": total},
    )
    if total == 0:
        reporter.update(message="没有缺失销量或评价指标的作品", message_code="job.message.metrics_none", message_params={})
        return

    pacer = _make_pacer(reporter, rate_limit)
    use_batched = fetch_metrics is _DEFAULT_FETCH_METRICS
    completed = 0

    if use_batched:
        chunks = [
            [work.rj for work in works[i : i + batch_size]]
            for i in range(0, total, batch_size)
        ]
        max_workers = max(1, min(workers, len(chunks)))
        max_in_flight = max_workers * 2
        chunk_iter = iter(chunks)
        in_flight: dict[concurrent.futures.Future[dict[str, Work]], list[str]] = {}

        with Store(DB_PATH) as store, concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            while True:
                while len(in_flight) < max_in_flight and not reporter.is_cancelled() and not pacer.tripped:
                    try:
                        chunk = next(chunk_iter)
                    except StopIteration:
                        break
                    fut = pool.submit(
                        fetch_metrics_batch,
                        chunk,
                        proxy=proxy,
                        pacer=pacer,
                        max_retries=2,
                        cancel_event=reporter.cancel_event,
                    )
                    in_flight[fut] = chunk

                if not in_flight:
                    break

                done, _ = concurrent.futures.wait(
                    in_flight,
                    return_when=concurrent.futures.FIRST_COMPLETED,
                )
                for fut in done:
                    chunk = in_flight.pop(fut)
                    try:
                        batch_results = fut.result()
                    except (JobCancelledError, RateLimitCircuitOpen):
                        continue
                    ordered_results = [batch_results[rj] for rj in chunk if rj in batch_results]
                    store.update_metrics_batch(ordered_results)
                    completed += len(ordered_results)
                    last_err = next(
                        (f"{item.rj}: {item.metrics_failure_reason}" for item in reversed(ordered_results) if item.metrics_failure_reason),
                        None,
                    )
                    update_fields: dict[str, object] = {
                        "completed": completed,
                        "current_rj": chunk[-1],
                    }
                    if last_err:
                        update_fields["last_error"] = last_err
                    if not reporter.is_cancelled():
                        update_fields["message"] = f"已完成 {completed}/{total}"
                        update_fields["message_code"] = "job.message.progress"
                        update_fields["message_params"] = {"completed": completed, "total": total}
                    reporter.update(**update_fields)
    else:
        max_workers = max(1, min(workers, total))
        max_in_flight = max_workers * 2
        work_iter = iter(works)
        in_flight_single: dict[concurrent.futures.Future[Work], str] = {}

        with Store(DB_PATH) as store, concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            while True:
                while len(in_flight_single) < max_in_flight and not reporter.is_cancelled():
                    try:
                        work = next(work_iter)
                    except StopIteration:
                        break
                    in_flight_single[pool.submit(fetch_metrics, work.rj, proxy=proxy)] = work.rj

                if not in_flight_single:
                    break

                done, _ = concurrent.futures.wait(
                    in_flight_single,
                    return_when=concurrent.futures.FIRST_COMPLETED,
                )
                for fut in done:
                    rj = in_flight_single.pop(fut)
                    metrics = fut.result()
                    store.update_metrics(metrics)
                    completed += 1
                    update_fields = {
                        "completed": completed,
                        "current_rj": metrics.rj,
                    }
                    if metrics.metrics_failure_reason:
                        update_fields["last_error"] = f"{metrics.rj}: {metrics.metrics_failure_reason}"
                    if not reporter.is_cancelled():
                        update_fields["message"] = f"已完成 {completed}/{total}"
                        update_fields["message_code"] = "job.message.progress"
                        update_fields["message_params"] = {"completed": completed, "total": total}
                    reporter.update(**update_fields)

    if reporter.is_cancelled():
        reporter.finish_cancelled(
            message_params={"completed": completed, "total": total},
        )
    elif pacer.tripped:
        reporter.finish_partial(
            message=f"连续触发官网限流已暂停，已保留 {completed}/{total} 部进度",
            message_code="job.message.rate_limit_stopped",
            message_params={"completed": completed, "total": total},
            last_error=pacer.trip_reason,
        )


def parse_query_filters(query: str, *, include_entities: bool) -> dict[str, str]:
    params = urllib.parse.parse_qs(query, keep_blank_values=False)
    names = ["release_year", "status", "path"]
    if include_entities:
        names.extend(["tag", "voice_actor", "circle"])
    return {name: str(params.get(name, [""])[0]).strip() for name in names}


def parse_search_query(query: str) -> dict[str, object]:
    params = urllib.parse.parse_qs(query, keep_blank_values=False)

    def first(name: str) -> str:
        return str(params.get(name, [""])[0]).strip()

    return {
        "q": first("q"),
        "release_years": [str(value).strip() for value in params.get("release_year", [])],
        "status": first("status"),
        "path": first("path"),
        "root": first("root"),
        "unowned": first("unowned").lower() in {"1", "true"},
        "tags": [str(value).strip() for value in params.get("tag", [])],
        "voice_actors": [str(value).strip() for value in params.get("voice_actor", [])],
        "circles": [str(value).strip() for value in params.get("circle", [])],
        "sort_by": first("sort_by"),
        "sort_dir": first("sort_dir"),
    }


def open_directory(path: Path) -> None:
    if os.name != "nt" or not path.is_absolute():
        raise OSError("unsupported platform")
    subprocess.Popen(["explorer.exe", str(path)], close_fds=True)


def serve_web_ui(port: int, open_browser: Callable[[str], bool]) -> None:
    with WebUIServer(port) as server:
        if not open_browser(f"http://{HOST}:{server.server_port}"):
            raise RuntimeError("无法打开默认浏览器。")
        while not server.should_exit():
            server.handle_request()


def main() -> None:
    STATIC.mkdir(exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), AppHandler)
    print(f"DLsite Tool running at http://{HOST}:{PORT}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        threading.Thread(target=server.shutdown, daemon=True).start()


if __name__ == "__main__":
    main()
