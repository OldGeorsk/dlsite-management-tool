from __future__ import annotations

import html
import json
import random
import re
import threading
import time
import urllib.error
import urllib.request
from typing import Callable, Sequence

from .models import STATUS_FAILED, STATUS_PARTIAL, STATUS_SUCCESS, Work, utc_now_iso


DL_DOMAINS = ("maniax", "home")
METRICS_BATCH_SIZE = 30
DEFAULT_METADATA_WORKERS = 3
DEFAULT_METRICS_WORKERS = 2
DEFAULT_RATE_LIMIT = 2.0
DEFAULT_JITTER_MAX = 0.15
DEFAULT_CIRCUIT_BREAKER_THRESHOLD = 5
_WAF_MARKERS = (
    "just a moment",
    "cf-browser-verification",
    "attention required",
    "access denied",
    "rate limit",
    "too many requests",
)


class HttpStatusError(RuntimeError):
    def __init__(
        self,
        code: int,
        *,
        retry_after: float | None = None,
        is_rate_limit: bool = False,
    ) -> None:
        super().__init__(f"HTTP {code}")
        self.code = code
        self.retry_after = retry_after
        self.is_rate_limit = is_rate_limit


class RateLimitCircuitOpen(RuntimeError):
    pass


class JobCancelledError(RuntimeError):
    pass


class RequestPacer:
    """Thread-safe global rate limiter with shared cooldown and circuit breaker."""

    def __init__(
        self,
        *,
        rate_limit: float = DEFAULT_RATE_LIMIT,
        jitter: float = DEFAULT_JITTER_MAX,
        max_interval: float = 3.0,
        circuit_breaker_threshold: int = DEFAULT_CIRCUIT_BREAKER_THRESHOLD,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        rng: Callable[[], float] = random.random,
        on_cooldown: Callable[[float, str], None] | None = None,
    ) -> None:
        if rate_limit <= 0:
            raise ValueError("rate_limit must be positive")
        self._base_interval = 1.0 / rate_limit
        self._current_interval = self._base_interval
        self._jitter = max(0.0, jitter)
        self._max_interval = max(self._base_interval, max_interval)
        self._threshold = max(1, circuit_breaker_threshold)
        self._clock = clock
        self._sleep = sleep
        self._rng = rng
        self._on_cooldown = on_cooldown
        self._lock = threading.Lock()
        self._next_slot = 0.0
        self._blocked_until = 0.0
        self._consecutive_blocks = 0
        self._consecutive_ok = 0
        self._tripped = False
        self._trip_reason = ""

    @property
    def tripped(self) -> bool:
        with self._lock:
            return self._tripped

    @property
    def trip_reason(self) -> str:
        with self._lock:
            return self._trip_reason

    @property
    def current_interval(self) -> float:
        with self._lock:
            return self._current_interval

    def acquire(self, cancel_event: threading.Event | None = None) -> None:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                raise JobCancelledError("任务已取消")
            with self._lock:
                if self._tripped:
                    raise RateLimitCircuitOpen(self._trip_reason)
                now = self._clock()
                ready_at = max(now, self._next_slot, self._blocked_until)
                if ready_at <= now:
                    self._next_slot = now + self._current_interval + self._rng() * self._jitter
                    return
                delay = ready_at - now
            _wait_interruptible(delay, cancel_event, self._sleep)

    def record_success(self) -> None:
        with self._lock:
            self._consecutive_blocks = 0
            self._consecutive_ok += 1
            if self._consecutive_ok >= 10 and self._current_interval > self._base_interval:
                self._current_interval = max(self._base_interval, self._current_interval * 0.8)
                self._consecutive_ok = 0

    def record_rate_limit(self, reason: str, retry_after: float | None = None) -> float:
        callback = None
        wait_sec = 0.0
        with self._lock:
            self._consecutive_ok = 0
            self._consecutive_blocks += 1
            self._current_interval = min(self._max_interval, self._current_interval * 1.5)
            if retry_after is not None and retry_after >= 0:
                wait_sec = min(retry_after, 60.0)
            else:
                wait_sec = min(2.0 * (2 ** (self._consecutive_blocks - 1)), 16.0) + self._rng() * 0.5
            now = self._clock()
            self._blocked_until = max(self._blocked_until, now + wait_sec)
            self._next_slot = max(self._next_slot, self._blocked_until)
            if self._consecutive_blocks >= self._threshold:
                self._tripped = True
                self._trip_reason = reason
            callback = self._on_cooldown
        if callback is not None and wait_sec > 0:
            callback(wait_sec, reason)
        return wait_sec


def build_work_url(rj: str, domain: str = "maniax") -> str:
    return f"https://www.dlsite.com/{domain}/work/=/product_id/{rj}.html/?locale=ja_JP"


def build_metrics_url(rj: str, domain: str = "maniax") -> str:
    return f"https://www.dlsite.com/{domain}/product/info/ajax?product_id={rj}"


def build_metrics_batch_url(rjs: Sequence[str], domain: str = "maniax") -> str:
    return f"https://www.dlsite.com/{domain}/product/info/ajax?product_id={','.join(rjs)}"


def fetch_metadata(
    rj: str,
    timeout: int = 20,
    proxy: str = "",
    *,
    pacer: RequestPacer | None = None,
    max_retries: int = 0,
    cancel_event: threading.Event | None = None,
) -> Work:
    errors: list[str] = []
    for domain in DL_DOMAINS:
        url = build_work_url(rj, domain)
        try:
            body, final_url = _download_managed(
                url,
                timeout,
                proxy,
                pacer=pacer,
                max_retries=max_retries,
                cancel_event=cancel_event,
            )
            work = parse_work_html(rj, body, final_url or url)
            if work.official_title or work.circle or work.tags:
                missing = _missing_fields(work)
                work.fetch_status = STATUS_PARTIAL if missing else STATUS_SUCCESS
                work.failure_reason = f"字段缺失：{', '.join(missing)}" if missing else ""
                work.last_fetched_at = utc_now_iso()
                return work
            errors.append(f"{domain}: 页面可访问但未解析到作品信息")
        except (RateLimitCircuitOpen, JobCancelledError):
            raise
        except Exception as exc:
            errors.append(f"{domain}: {exc}")

    return Work(
        rj=rj,
        work_url=build_work_url(rj),
        fetch_status=STATUS_FAILED,
        failure_reason="；".join(errors),
        last_fetched_at=utc_now_iso(),
    )


def parse_work_html(rj: str, body: str, work_url: str) -> Work:
    title = _first_match(
        body,
        [
            r'<h1[^>]+id=["\']work_name["\'][^>]*>(.*?)</h1>',
            r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\'](.*?)["\']',
            r"<title[^>]*>(.*?)</title>",
        ],
    )
    title = re.sub(r"\s*\|\s*DLsite.*$", "", title).strip()

    return Work(
        rj=rj,
        official_title=title,
        circle=_detail_value(body, ("サークル名", "ブランド")),
        voice_actors=_detail_value(body, ("声優",)),
        release_date=_detail_value(body, ("販売日", "配信開始日")),
        tags=_detail_value(body, ("ジャンル",)),
        cover_url=_first_match(
            body,
            [
                r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\'](.*?)["\']',
                r'<img[^>]+id=["\']work_left_img["\'][^>]+src=["\'](.*?)["\']',
            ],
        ),
        work_url=work_url,
    )


def fetch_metrics(
    rj: str,
    timeout: int = 20,
    proxy: str = "",
    *,
    pacer: RequestPacer | None = None,
    max_retries: int = 0,
    cancel_event: threading.Event | None = None,
) -> Work:
    errors: list[str] = []
    best: Work | None = None
    for domain in DL_DOMAINS:
        url = build_metrics_url(rj, domain)
        try:
            body, _final_url = _download_managed(
                url,
                timeout,
                proxy,
                pacer=pacer,
                max_retries=max_retries,
                cancel_event=cancel_event,
            )
            metrics = parse_metrics_json(rj, body)
            missing = _missing_metrics(metrics)
            metrics.metrics_last_fetched_at = utc_now_iso()
            if not missing:
                return metrics
            metrics.metrics_failure_reason = f"指标缺失：{', '.join(missing)}"
            errors.append(f"{domain}: {metrics.metrics_failure_reason}")
            if best is None or _metric_value_count(metrics) > _metric_value_count(best):
                best = metrics
        except (RateLimitCircuitOpen, JobCancelledError):
            raise
        except Exception as exc:
            errors.append(f"{domain}: {exc}")

    if best is None:
        best = Work(rj=rj)
    best.metrics_failure_reason = "；".join(errors)
    best.metrics_last_fetched_at = utc_now_iso()
    return best


def fetch_metrics_batch(
    rjs: Sequence[str],
    timeout: int = 20,
    proxy: str = "",
    *,
    pacer: RequestPacer | None = None,
    max_retries: int = 2,
    cancel_event: threading.Event | None = None,
) -> dict[str, Work]:
    ordered = list(dict.fromkeys(rjs))
    if not ordered:
        return {}

    completed: dict[str, Work] = {}
    best: dict[str, Work] = {}
    errors_by_rj: dict[str, list[str]] = {rj: [] for rj in ordered}
    pending = list(ordered)

    for domain in DL_DOMAINS:
        if not pending:
            break
        url = build_metrics_batch_url(pending, domain)
        try:
            body, _final_url = _download_managed(
                url,
                timeout,
                proxy,
                pacer=pacer,
                max_retries=max_retries,
                cancel_event=cancel_event,
            )
            parsed, per_rj_errors = parse_metrics_batch_json(pending, body)
        except (RateLimitCircuitOpen, JobCancelledError):
            raise
        except HttpStatusError as exc:
            if exc.code in (400, 414) and len(pending) > 1:
                for rj in pending:
                    completed[rj] = fetch_metrics(
                        rj,
                        timeout=timeout,
                        proxy=proxy,
                        pacer=pacer,
                        max_retries=max_retries,
                        cancel_event=cancel_event,
                    )
                pending = []
                break
            for rj in pending:
                errors_by_rj[rj].append(f"{domain}: {exc}")
            continue
        except ValueError as exc:
            if len(pending) > 1:
                for rj in pending:
                    completed[rj] = fetch_metrics(
                        rj,
                        timeout=timeout,
                        proxy=proxy,
                        pacer=pacer,
                        max_retries=max_retries,
                        cancel_event=cancel_event,
                    )
                pending = []
                break
            for rj in pending:
                errors_by_rj[rj].append(f"{domain}: {exc}")
            continue
        except Exception as exc:
            for rj in pending:
                errors_by_rj[rj].append(f"{domain}: {exc}")
            continue

        next_pending: list[str] = []
        now = utc_now_iso()
        for rj in pending:
            if rj in per_rj_errors:
                errors_by_rj[rj].append(f"{domain}: {per_rj_errors[rj]}")
                next_pending.append(rj)
                continue
            metrics = parsed[rj]
            metrics.metrics_last_fetched_at = now
            missing = _missing_metrics(metrics)
            if not missing:
                completed[rj] = metrics
                continue
            reason = f"指标缺失：{', '.join(missing)}"
            metrics.metrics_failure_reason = reason
            errors_by_rj[rj].append(f"{domain}: {reason}")
            prev = best.get(rj)
            if prev is None or _metric_value_count(metrics) > _metric_value_count(prev):
                best[rj] = metrics
            next_pending.append(rj)
        pending = next_pending

    now = utc_now_iso()
    for rj in pending:
        item = best.get(rj) or Work(rj=rj)
        item.metrics_failure_reason = "；".join(errors_by_rj[rj])
        item.metrics_last_fetched_at = now
        completed[rj] = item

    return {rj: completed[rj] for rj in ordered}


def parse_metrics_json(rj: str, body: str) -> Work:
    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise ValueError("指标接口返回的不是有效 JSON") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get(rj), dict):
        raise ValueError("指标接口未返回对应作品")

    return _parse_product_metrics(rj, payload[rj])


def parse_metrics_batch_json(
    rjs: Sequence[str],
    body: str,
) -> tuple[dict[str, Work], dict[str, str]]:
    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise ValueError("指标接口返回的不是有效 JSON") from exc
    if payload == []:
        payload = {}
    if not isinstance(payload, dict):
        raise ValueError("指标接口返回的不是有效 JSON 对象")

    parsed: dict[str, Work] = {}
    errors: dict[str, str] = {}
    for rj in rjs:
        product = payload.get(rj)
        if not isinstance(product, dict):
            errors[rj] = "指标接口未返回对应作品"
            continue
        try:
            parsed[rj] = _parse_product_metrics(rj, product)
        except ValueError as exc:
            errors[rj] = str(exc)
    return parsed, errors


def _parse_product_metrics(rj: str, product: dict[str, object]) -> Work:
    sales_raw = product.get("dl_count_total", product.get("dl_count"))
    rating_count = _optional_nonnegative_int(product.get("rate_count"), "评价人数")
    rating_average = _optional_rating(product.get("rate_average_2dp"))
    if rating_count == 0:
        rating_average = None

    return Work(
        rj=rj,
        sales_count=_optional_nonnegative_int(sales_raw, "总售出数"),
        rating_average=rating_average,
        rating_count=rating_count,
    )


def _wait_interruptible(
    seconds: float,
    cancel_event: threading.Event | None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> None:
    if seconds <= 0:
        return
    if cancel_event is not None and sleep_fn is time.sleep:
        if cancel_event.wait(seconds):
            raise JobCancelledError("任务已取消")
        return
    sleep_fn(seconds)
    if cancel_event is not None and cancel_event.is_set():
        raise JobCancelledError("任务已取消")


def _download_managed(
    url: str,
    timeout: int,
    proxy: str = "",
    *,
    pacer: RequestPacer | None = None,
    max_retries: int = 0,
    cancel_event: threading.Event | None = None,
) -> tuple[str, str]:
    attempt = 0
    while True:
        if cancel_event is not None and cancel_event.is_set():
            raise JobCancelledError("任务已取消")
        if pacer is not None:
            pacer.acquire(cancel_event)
        try:
            result = _download(url, timeout, proxy)
        except HttpStatusError as exc:
            if exc.is_rate_limit:
                if pacer is not None:
                    pacer.record_rate_limit(str(exc), exc.retry_after)
                    if pacer.tripped:
                        raise RateLimitCircuitOpen(pacer.trip_reason) from exc
                if attempt < max_retries:
                    attempt += 1
                    if pacer is None:
                        _wait_interruptible(min(2.0 * attempt, 8.0), cancel_event)
                    continue
                raise
            if exc.code in (500, 502, 504) and attempt < max_retries:
                attempt += 1
                _wait_interruptible(min(1.0 * attempt, 4.0), cancel_event)
                continue
            raise
        except (RateLimitCircuitOpen, JobCancelledError):
            raise
        except (RuntimeError, TimeoutError, OSError):
            if attempt < max_retries:
                attempt += 1
                _wait_interruptible(min(1.0 * attempt, 4.0), cancel_event)
                continue
            raise
        if pacer is not None:
            pacer.record_success()
        return result


def _parse_retry_after(value: str | None) -> float | None:
    if not value:
        return None
    try:
        parsed = float(value.strip())
    except ValueError:
        return None
    return parsed if parsed >= 0 else None


def _is_waf_challenge(exc: urllib.error.HTTPError) -> bool:
    if exc.code in (429, 503):
        return True
    if exc.code != 403:
        return False
    try:
        snippet = exc.read(2048).decode("utf-8", errors="ignore").lower()
    except OSError:
        return False
    return any(marker in snippet for marker in _WAF_MARKERS)


def _download(url: str, timeout: int, proxy: str = "") -> tuple[str, str]:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 DLsiteTool/1.0",
            "Accept-Language": "ja-JP,ja;q=0.9",
            "Referer": "https://www.dlsite.com/",
            "Cookie": "locale=ja_JP; adultchecked=1; age_check_done=1",
        },
    )
    opener = urllib.request.build_opener()
    if proxy:
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy, "https": proxy})
        )
    try:
        with opener.open(request, timeout=timeout) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            body = response.read().decode(charset, errors="replace")
            return body, response.geturl()
    except urllib.error.HTTPError as exc:
        retry_after = _parse_retry_after(exc.headers.get("Retry-After") if exc.headers else None)
        raise HttpStatusError(
            exc.code,
            retry_after=retry_after,
            is_rate_limit=_is_waf_challenge(exc),
        ) from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(str(exc.reason)) from exc


def _detail_value(body: str, labels: tuple[str, ...]) -> str:
    for label in labels:
        pattern = rf"<tr[^>]*>\s*<t[hd][^>]*>\s*{re.escape(label)}\s*</t[hd]>\s*<td[^>]*>(.*?)</td>\s*</tr>"
        match = re.search(pattern, body, flags=re.I | re.S)
        if match:
            return _clean_html(match.group(1))
        pattern = rf"<dt\b[^>]*>\s*{re.escape(label)}\s*</dt>\s*<dd\b[^>]*>(.*?)</dd>"
        match = re.search(pattern, body, flags=re.I | re.S)
        if match:
            value = match.group(1)
            if label == "声優":
                actors = [
                    _clean_html(link)
                    for link in re.findall(r"<a\b[^>]*>(.*?)</a>", value, flags=re.I | re.S)
                ]
                if any(actors):
                    return " / ".join(actor for actor in actors if actor)
            return _clean_html(value)
    return ""


def _first_match(body: str, patterns: list[str]) -> str:
    for pattern in patterns:
        match = re.search(pattern, body, flags=re.I | re.S)
        if match:
            return _clean_html(match.group(1))
    return ""


def _clean_html(value: str) -> str:
    value = re.sub(r"<br\s*/?>", " / ", value, flags=re.I)
    value = re.sub(r"<[^>]+>", " ", value)
    value = html.unescape(value)
    value = re.sub(r"\s+", " ", value)
    return value.strip()


def _missing_fields(work: Work) -> list[str]:
    checks = {
        "官网标题": work.official_title,
        "社团": work.circle,
        "发售日": work.release_date,
        "标签": work.tags,
    }
    return [name for name, value in checks.items() if not value]


def _missing_metrics(work: Work) -> list[str]:
    missing: list[str] = []
    if work.sales_count is None:
        missing.append("总售出数")
    if work.rating_count is None:
        missing.append("评价人数")
    elif work.rating_count > 0 and work.rating_average is None:
        missing.append("平均评分")
    return missing


def _metric_value_count(work: Work) -> int:
    return int(work.sales_count is not None) + int(work.rating_count is not None)


def _optional_nonnegative_int(value: object, label: str) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValueError(f"{label}格式无效")
    try:
        parsed = int(str(value).replace(",", ""))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label}格式无效") from exc
    if parsed < 0:
        raise ValueError(f"{label}不能为负数")
    return parsed


def _optional_rating(value: object) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValueError("平均评分格式无效")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError("平均评分格式无效") from exc
    if not 0 <= parsed <= 5:
        raise ValueError("平均评分超出 0 到 5 的范围")
    return parsed
