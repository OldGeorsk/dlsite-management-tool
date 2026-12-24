from __future__ import annotations

import json
import sqlite3
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import server
from dlsite_tool import scraper
from dlsite_tool.db import Store
from dlsite_tool.jobs import JOB_SUCCESS, JobManager
from dlsite_tool.models import Work
from dlsite_tool.scraper import (
    build_metrics_batch_url,
    build_metrics_url,
    parse_metrics_batch_json,
    parse_metrics_json,
)


def test_parse_metrics_prefers_total_sales_and_reads_rating() -> None:
    body = json.dumps(
        {
            "RJ00000001": {
                "dl_count": 1200,
                "dl_count_total": "1,234",
                "rate_average_2dp": 4.25,
                "rate_count": 17,
            }
        }
    )

    work = parse_metrics_json("RJ00000001", body)

    assert work.sales_count == 1234
    assert work.rating_average == 4.25
    assert work.rating_count == 17
    assert build_metrics_url("RJ00000001", "home").startswith(
        "https://www.dlsite.com/home/product/info/ajax"
    )


def test_parse_metrics_treats_zero_rating_as_valid_without_average() -> None:
    body = json.dumps(
        {
            "RJ00000001": {
                "dl_count": "0",
                "rate_average_2dp": 0,
                "rate_count": 0,
            }
        }
    )

    work = parse_metrics_json("RJ00000001", body)

    assert work.sales_count == 0
    assert work.rating_count == 0
    assert work.rating_average is None


def test_parse_metrics_rejects_invalid_payload_and_values() -> None:
    invalid_bodies = [
        "not-json",
        json.dumps({"RJ00000002": {}}),
        json.dumps({"RJ00000001": {"dl_count": -1, "rate_count": 0}}),
        json.dumps(
            {
                "RJ00000001": {
                    "dl_count": 1,
                    "rate_count": 1,
                    "rate_average_2dp": 6,
                }
            }
        ),
    ]

    for body in invalid_bodies:
        try:
            parse_metrics_json("RJ00000001", body)
        except ValueError:
            pass
        else:
            raise AssertionError("invalid metrics payload should be rejected")


def test_fetch_metrics_falls_back_to_home(monkeypatch) -> None:
    valid = json.dumps(
        {
            "RJ00000001": {
                "dl_count": 7,
                "rate_average_2dp": 4.0,
                "rate_count": 2,
            }
        }
    )
    calls: list[str] = []

    def fake_download(url: str, _timeout: int, _proxy: str = "") -> tuple[str, str]:
        calls.append(url)
        if "/maniax/" in url:
            raise RuntimeError("maniax 不可用")
        return valid, url

    monkeypatch.setattr(scraper, "_download", fake_download)

    work = scraper.fetch_metrics("RJ00000001")

    assert len(calls) == 2
    assert "/home/" in calls[1]
    assert (work.sales_count, work.rating_average, work.rating_count) == (7, 4.0, 2)
    assert work.metrics_failure_reason == ""
    assert work.metrics_last_fetched_at


def test_store_migrates_old_database_without_losing_data(tmp_path: Path) -> None:
    db_path = tmp_path / "old.sqlite3"
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE works (
            rj TEXT PRIMARY KEY,
            local_title TEXT NOT NULL DEFAULT '',
            official_title TEXT NOT NULL DEFAULT '',
            circle TEXT NOT NULL DEFAULT '',
            voice_actors TEXT NOT NULL DEFAULT '',
            release_date TEXT NOT NULL DEFAULT '',
            tags TEXT NOT NULL DEFAULT '',
            cover_url TEXT NOT NULL DEFAULT '',
            work_url TEXT NOT NULL DEFAULT '',
            fetch_status TEXT NOT NULL DEFAULT '未抓取',
            failure_reason TEXT NOT NULL DEFAULT '',
            last_fetched_at TEXT NOT NULL DEFAULT ''
        )
        """
    )
    conn.execute("INSERT INTO works (rj, local_title) VALUES (?, ?)", ("RJ00000001", "旧数据"))
    conn.commit()
    conn.close()

    with Store(db_path) as store:
        work = store.get_work("RJ00000001")
        columns = {
            row["name"] for row in store.conn.execute("PRAGMA table_info(works)").fetchall()
        }

    assert work is not None
    assert work.local_title == "旧数据"
    assert work.sales_count is None
    assert {
        "sales_count",
        "rating_average",
        "rating_count",
        "metrics_failure_reason",
        "metrics_last_fetched_at",
    } <= columns


def test_metric_updates_overwrite_success_and_preserve_values_on_failure(tmp_path: Path) -> None:
    db_path = tmp_path / "metrics.sqlite3"
    with Store(db_path) as store:
        store.update_metrics(
            Work(
                rj="RJ00000001",
                sales_count=100,
                rating_average=4.5,
                rating_count=10,
                metrics_last_fetched_at="first",
            )
        )
        store.update_metrics(
            Work(
                rj="RJ00000001",
                metrics_failure_reason="网络失败",
                metrics_last_fetched_at="failed",
            )
        )
        failed = store.get_work("RJ00000001")
        store.update_metrics(
            Work(
                rj="RJ00000001",
                sales_count=120,
                rating_count=0,
                rating_average=None,
                metrics_last_fetched_at="zero",
            )
        )
        zero = store.get_work("RJ00000001")

    assert failed is not None
    assert (failed.sales_count, failed.rating_average, failed.rating_count) == (100, 4.5, 10)
    assert failed.metrics_failure_reason == "网络失败"
    assert zero is not None
    assert (zero.sales_count, zero.rating_average, zero.rating_count) == (120, None, 0)
    assert zero.metrics_failure_reason == ""


def test_metric_candidates_default_to_missing_and_force_all() -> None:
    complete = Work(rj="RJ00000001", sales_count=1, rating_count=0)
    missing_sales = Work(rj="RJ00000002", rating_count=1, rating_average=4.0)
    missing_rating = Work(rj="RJ00000003", sales_count=3)
    works = [complete, missing_sales, missing_rating]

    assert [work.rj for work in server._metric_candidates(works, False)] == [
        "RJ00000002",
        "RJ00000003",
    ]
    assert server._metric_candidates(works, True) == works


def test_metrics_refresh_api_starts_job_and_updates_work(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "api.sqlite3"
    with Store(db_path) as store:
        store.upsert_scanned([Work(rj="RJ00000001", local_title="API 测试")])

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(server, "JOBS", JobManager())
    monkeypatch.setattr(
        server,
        "fetch_metrics",
        lambda rj, proxy="": Work(
            rj=rj,
            sales_count=88,
            rating_average=4.25,
            rating_count=12,
            metrics_last_fetched_at="now",
        ),
    )
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.AppHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        request = urllib.request.Request(
            f"http://127.0.0.1:{httpd.server_port}/api/metrics/refresh",
            data=json.dumps({"proxy": "", "force": False}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=2) as response:
            payload = json.loads(response.read().decode("utf-8"))
            assert response.status == 202

        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            job = server.JOBS.get(payload["job_id"])
            if job and job.status == JOB_SUCCESS:
                break
            time.sleep(0.01)
        else:
            raise AssertionError("metrics refresh job did not finish")

        with Store(db_path) as store:
            work = store.get_work("RJ00000001")
        assert work is not None
        assert (work.sales_count, work.rating_average, work.rating_count) == (88, 4.25, 12)

        with urllib.request.urlopen(
            f"http://127.0.0.1:{httpd.server_port}/api/works", timeout=2
        ) as response:
            works_payload = json.loads(response.read().decode("utf-8"))
        api_work = works_payload["works"][0]
        assert {
            "sales_count",
            "rating_average",
            "rating_count",
            "metrics_failure_reason",
            "metrics_last_fetched_at",
        } <= api_work.keys()
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=2)


def test_parse_metrics_batch_json_handles_partial_and_empty_array() -> None:
    url = build_metrics_batch_url(["RJ00000001", "RJ00000002", "RJ00000003"], "maniax")
    assert url == "https://www.dlsite.com/maniax/product/info/ajax?product_id=RJ00000001,RJ00000002,RJ00000003"

    body = json.dumps(
        {
            "RJ00000001": {"dl_count_total": 50, "rate_count": 0, "rate_average_2dp": 0},
            "RJ00000002": {"dl_count": -5, "rate_count": 1},
        }
    )
    parsed, errors = parse_metrics_batch_json(["RJ00000001", "RJ00000002", "RJ00000003"], body)
    assert parsed["RJ00000001"].sales_count == 50
    assert parsed["RJ00000001"].rating_average is None
    assert "RJ00000002" in errors
    assert errors["RJ00000003"] == "指标接口未返回对应作品"

    parsed_empty, errors_empty = parse_metrics_batch_json(["RJ00000001"], "[]")
    assert parsed_empty == {}
    assert errors_empty == {"RJ00000001": "指标接口未返回对应作品"}


def test_fetch_metrics_batch_falls_back_only_missing_subset_to_home(monkeypatch) -> None:
    calls: list[str] = []

    def fake_download(url: str, _timeout: int, _proxy: str = "") -> tuple[str, str]:
        calls.append(url)
        if "/maniax/" in url:
            return (
                json.dumps(
                    {
                        "RJ00000001": {"dl_count_total": 100, "rate_count": 5, "rate_average_2dp": 4.5},
                    }
                ),
                url,
            )
        return (
            json.dumps(
                {
                    "RJ00000002": {"dl_count": 20, "rate_count": 0, "rate_average_2dp": 0},
                }
            ),
            url,
        )

    monkeypatch.setattr(scraper, "_download", fake_download)
    results = scraper.fetch_metrics_batch(["RJ00000001", "RJ00000002", "RJ00000003"])

    assert len(calls) == 2
    assert "RJ00000001,RJ00000002,RJ00000003" in calls[0]
    assert calls[1].endswith("product_id=RJ00000002,RJ00000003")
    assert results["RJ00000001"].sales_count == 100
    assert results["RJ00000002"].sales_count == 20
    assert results["RJ00000003"].sales_count is None
    assert results["RJ00000003"].metrics_failure_reason == "maniax: 指标接口未返回对应作品；home: 指标接口未返回对应作品"


def test_fetch_metrics_batch_degrades_to_single_on_414(monkeypatch) -> None:
    calls: list[str] = []

    def fake_download(url: str, _timeout: int, _proxy: str = "") -> tuple[str, str]:
        calls.append(url)
        if "," in url:
            raise scraper.HttpStatusError(414)
        rj = url.split("product_id=")[1]
        return json.dumps({rj: {"dl_count": 7, "rate_count": 1, "rate_average_2dp": 4.0}}), url

    monkeypatch.setattr(scraper, "_download", fake_download)
    results = scraper.fetch_metrics_batch(["RJ00000001", "RJ00000002"])
    assert len(calls) == 3
    assert results["RJ00000001"].sales_count == 7
    assert results["RJ00000002"].sales_count == 7


def test_batched_metrics_refresh_job_updates_store_and_preserves_existing_on_failure(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "batch_metrics.sqlite3"
    with Store(db_path) as store:
        store.upsert_scanned(
            [
                Work(rj="RJ00000001", local_title="One"),
                Work(rj="RJ00000002", local_title="Two"),
                Work(rj="RJ00000003", local_title="Three"),
            ]
        )
        store.update_metrics(Work(rj="RJ00000003", sales_count=99, rating_count=3, rating_average=4.1))

    def fake_batch(rjs, **_kwargs):
        out = {}
        for rj in rjs:
            if rj == "RJ00000003":
                out[rj] = Work(rj=rj, metrics_failure_reason="maniax: HTTP 404；home: HTTP 404", metrics_last_fetched_at="now")
            else:
                out[rj] = Work(rj=rj, sales_count=12, rating_count=2, rating_average=4.5, metrics_last_fetched_at="now")
        return out

    monkeypatch.setattr(server, "DB_PATH", db_path)
    monkeypatch.setattr(server, "JOBS", JobManager())
    monkeypatch.setattr(server, "fetch_metrics_batch", fake_batch)

    job = server.JOBS.start("metrics_refresh", lambda rep: server._run_metrics_refresh_job(rep, "", True))
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        current = server.JOBS.get(job.id)
        if current and current.status == JOB_SUCCESS:
            break
        time.sleep(0.01)
    else:
        raise AssertionError("batched metrics job did not finish")

    with Store(db_path) as store:
        w1 = store.get_work("RJ00000001")
        w3 = store.get_work("RJ00000003")
    assert w1 is not None and w1.sales_count == 12
    assert w3 is not None and (w3.sales_count, w3.rating_count, w3.rating_average) == (99, 3, 4.1)
    assert "HTTP 404" in w3.metrics_failure_reason
