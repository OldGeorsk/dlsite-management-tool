from __future__ import annotations

import json
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import server
from dlsite_tool import scraper
from dlsite_tool.db import Store
from dlsite_tool.jobs import JOB_CANCELLED, JOB_PARTIAL, JOB_RUNNING, JOB_SUCCESS, JobManager
from dlsite_tool.models import STATUS_FAILED, STATUS_SUCCESS, Work


def wait_for_job(manager: JobManager, job_id: str, status: str, timeout: float = 2.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = manager.get(job_id)
        if job and job.status == status:
            return
        time.sleep(0.01)
    raise AssertionError(f"job {job_id} did not reach {status}")


def test_job_manager_reports_success_progress() -> None:
    manager = JobManager()

    job = manager.start(
        "fetch",
        lambda reporter: reporter.update(
            stage="抓取官网信息",
            total=2,
            completed=1,
            current_rj="RJ00000001",
            message="正在抓取 RJ00000001",
        ),
    )

    wait_for_job(manager, job.id, JOB_SUCCESS)
    finished = manager.get(job.id)

    assert finished is not None
    assert finished.status == JOB_SUCCESS
    assert finished.stage == "完成"
    assert finished.stage_code == "job.stage.done"
    assert finished.message_code == "job.message.completed"
    assert finished.message_params == {}
    assert finished.total == 2
    assert finished.completed == 1
    assert finished.finished_at


def test_job_manager_preserves_structured_localization_fields() -> None:
    manager = JobManager()
    job = manager.start(
        "fetch",
        lambda reporter: reporter.update(
            stage="抓取官网信息",
            stage_code="job.stage.fetch",
            message="正在抓取 RJ00000001",
            message_code="job.message.fetching",
            message_params={"rj": "RJ00000001"},
        ),
    )
    wait_for_job(manager, job.id, JOB_SUCCESS)
    payload = manager.get(job.id).to_dict()
    assert payload["stage_code"] == "job.stage.done"
    assert payload["message_code"] == "job.message.completed"
    assert payload["message_params"] == {}


def test_job_manager_rejects_second_running_job() -> None:
    manager = JobManager()
    release = threading.Event()

    first = manager.start("fetch", lambda _reporter: release.wait(1))
    running = manager.get(first.id)

    assert running is not None
    assert running.status == JOB_RUNNING

    rejected = False
    try:
        manager.start("scan", lambda _reporter: None)
    except RuntimeError as exc:
        rejected = "已有任务正在运行" in str(exc)

    assert rejected

    release.set()
    wait_for_job(manager, first.id, JOB_SUCCESS)


def test_concurrent_fetch_works_runs_in_parallel_and_persists_all(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "concurrent.sqlite3"
    works = [Work(rj=f"RJ{i:08d}", local_title=f"Title {i}") for i in range(1, 5)]
    with Store(db_path) as store:
        store.upsert_scanned(works)

    both_active = threading.Barrier(2, timeout=2.0)

    def fake_fetch(rj: str, timeout: int = 20, proxy: str = "", **_kwargs) -> Work:
        if rj in {"RJ00000001", "RJ00000002"}:
            both_active.wait()
        if rj == "RJ00000003":
            return Work(rj=rj, fetch_status=STATUS_FAILED, failure_reason="maniax: HTTP 404；home: HTTP 404", last_fetched_at="now")
        return Work(rj=rj, official_title=f"Official {rj}", fetch_status=STATUS_SUCCESS, last_fetched_at="now")

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(server, "fetch_metadata", fake_fetch)
    monkeypatch.setattr(server, "_DEFAULT_FETCH_METADATA", fake_fetch)

    manager = JobManager()
    job = manager.start("fetch", lambda rep: server._fetch_works(rep, works, "", workers=3, rate_limit=1000.0))
    wait_for_job(manager, job.id, JOB_SUCCESS, timeout=3.0)

    with Store(db_path) as store:
        saved = {w.rj: w for w in store.list_works()}
    assert len(saved) == 4
    assert saved["RJ00000001"].official_title == "Official RJ00000001"
    assert saved["RJ00000003"].fetch_status == STATUS_FAILED
    assert saved["RJ00000004"].official_title == "Official RJ00000004"


def test_fetch_works_circuit_breaker_stops_and_preserves_completed(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "breaker.sqlite3"
    works = [Work(rj=f"RJ{i:08d}", local_title=f"Title {i}") for i in range(1, 9)]
    with Store(db_path) as store:
        store.upsert_scanned(works)

    def fake_download(url: str, _timeout: int, _proxy: str = "") -> tuple[str, str]:
        if "RJ00000001" in url:
            return '<h1 id="work_name">OK</h1><dl><dt>サークル名</dt><dd>C</dd><dt>販売日</dt><dd>2026年1月1日</dd><dt>ジャンル</dt><dd>ASMR</dd></dl>', url
        raise scraper.HttpStatusError(429, retry_after=0.0, is_rate_limit=True)

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(scraper, "_download", fake_download)

    manager = JobManager()
    job = manager.start("fetch", lambda rep: server._fetch_works(rep, works, "", workers=2, rate_limit=1000.0))
    wait_for_job(manager, job.id, JOB_PARTIAL, timeout=3.0)

    finished = manager.get(job.id)
    assert finished is not None
    assert finished.status == JOB_PARTIAL
    assert finished.message_code == "job.message.rate_limit_stopped"
    with Store(db_path) as store:
        w1 = store.get_work("RJ00000001")
    assert w1 is not None and w1.fetch_status == STATUS_SUCCESS


def test_cancel_job_via_api_preserves_completed_works(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "cancel.sqlite3"
    works = [Work(rj=f"RJ{i:08d}", local_title=f"Title {i}") for i in range(1, 7)]
    with Store(db_path) as store:
        store.upsert_scanned(works)

    first_done = threading.Event()
    gate = threading.Event()

    def fake_fetch(rj: str, timeout: int = 20, proxy: str = "", cancel_event=None, **_kwargs) -> Work:
        if rj == "RJ00000001":
            first_done.set()
            return Work(rj=rj, official_title="Done 1", fetch_status=STATUS_SUCCESS, last_fetched_at="now")
        if cancel_event is not None:
            cancel_event.wait(2.0)
            if cancel_event.is_set():
                raise scraper.JobCancelledError()
        gate.wait(2.0)
        return Work(rj=rj, official_title=f"Done {rj}", fetch_status=STATUS_SUCCESS, last_fetched_at="now")

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(server, "JOBS", JobManager())
    monkeypatch.setattr(server, "fetch_metadata", fake_fetch)
    monkeypatch.setattr(server, "_DEFAULT_FETCH_METADATA", fake_fetch)

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{httpd.server_port}/api/fetch",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=2) as resp:
            job_id = json.loads(resp.read().decode("utf-8"))["job_id"]

        assert first_done.wait(2.0)
        time.sleep(0.05)

        cancel_req = urllib.request.Request(
            f"http://127.0.0.1:{httpd.server_port}/api/jobs/{job_id}/cancel",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(cancel_req, timeout=2) as resp:
            assert resp.status == 200
            cancel_payload = json.loads(resp.read().decode("utf-8"))["job"]
            assert cancel_payload["cancelling"] is True or cancel_payload["status"] == JOB_CANCELLED

        gate.set()
        wait_for_job(server.JOBS, job_id, JOB_CANCELLED, timeout=3.0)
        finished = server.JOBS.get(job_id)
        assert finished is not None
        assert finished.status == JOB_CANCELLED
        assert finished.stage_code == "job.stage.cancelled"
        assert finished.completed >= 1

        with Store(db_path) as store:
            w1 = store.get_work("RJ00000001")
        assert w1 is not None and w1.official_title == "Done 1"
    finally:
        gate.set()
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=2)
