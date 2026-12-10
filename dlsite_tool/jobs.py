from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass, field
from typing import Callable

from .models import utc_now_iso


JOB_RUNNING = "running"
JOB_SUCCESS = "success"
JOB_FAILED = "failed"
JOB_PARTIAL = "partial"

STAGE_SCAN = "扫描目录"
STAGE_WRITE = "写入缓存"
STAGE_FETCH = "抓取官网信息"
STAGE_DONE = "完成"


@dataclass
class Job:
    id: str
    type: str
    status: str = JOB_RUNNING
    stage: str = ""
    total: int = 0
    completed: int = 0
    current_rj: str = ""
    current_root: str = ""
    scan_total: int = 0
    scan_roots: list[str] = field(default_factory=list)
    scan_errors: dict[str, str] = field(default_factory=dict)
    scanned_works: int = 0
    message: str = ""
    stage_code: str = ""
    message_code: str = ""
    message_params: dict[str, object] | None = None
    last_error: str = ""
    started_at: str = ""
    finished_at: str = ""

    def to_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "type": self.type,
            "status": self.status,
            "stage": self.stage,
            "total": self.total,
            "completed": self.completed,
            "current_rj": self.current_rj,
            "current_root": self.current_root,
            "scan_total": self.scan_total,
            "scan_roots": list(self.scan_roots),
            "scan_errors": self.scan_errors.copy(),
            "scanned_works": self.scanned_works,
            "message": self.message,
            "stage_code": self.stage_code,
            "message_code": self.message_code,
            "message_params": self.message_params or {},
            "last_error": self.last_error,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
        }


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._active_job_id = ""

    def start(self, job_type: str, target: Callable[[JobReporter], None]) -> Job:
        with self._lock:
            active = self._active_job()
            if active:
                raise RuntimeError(f"已有任务正在运行：{active.stage or active.type}")

            job = Job(
                id=uuid.uuid4().hex,
                type=job_type,
                stage="准备中",
                message="任务已创建",
                stage_code="job.stage.preparing",
                message_code="job.message.created",
                message_params={},
                started_at=utc_now_iso(),
            )
            self._jobs[job.id] = job
            self._active_job_id = job.id

        thread = threading.Thread(
            target=self._run,
            args=(job.id, target),
            daemon=True,
        )
        thread.start()
        return job

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            job = self._jobs.get(job_id)
            return _copy_job(job) if job else None

    def is_running(self) -> bool:
        with self._lock:
            return self._active_job() is not None

    def _run(self, job_id: str, target: Callable[[JobReporter], None]) -> None:
        reporter = JobReporter(self, job_id)
        try:
            target(reporter)
            reporter.succeed()
        except Exception as exc:
            reporter.fail(str(exc))

    def _update(self, job_id: str, **changes: object) -> None:
        with self._lock:
            job = self._jobs[job_id]
            for key, value in changes.items():
                setattr(job, key, value)
            if job.status != JOB_RUNNING and self._active_job_id == job_id:
                self._active_job_id = ""

    def _active_job(self) -> Job | None:
        job = self._jobs.get(self._active_job_id)
        if job and job.status == JOB_RUNNING:
            return job
        return None


class JobReporter:
    def __init__(self, manager: JobManager, job_id: str) -> None:
        self._manager = manager
        self._job_id = job_id

    def update(
        self,
        *,
        stage: str | None = None,
        total: int | None = None,
        completed: int | None = None,
        current_rj: str | None = None,
        current_root: str | None = None,
        scan_total: int | None = None,
        scan_roots: list[str] | None = None,
        scan_errors: dict[str, str] | None = None,
        scanned_works: int | None = None,
        message: str | None = None,
        stage_code: str | None = None,
        message_code: str | None = None,
        message_params: dict[str, object] | None = None,
        last_error: str | None = None,
    ) -> None:
        changes: dict[str, object] = {}
        if stage is not None:
            changes["stage"] = stage
        if total is not None:
            changes["total"] = total
        if completed is not None:
            changes["completed"] = completed
        if current_rj is not None:
            changes["current_rj"] = current_rj
        if current_root is not None:
            changes["current_root"] = current_root
        if scan_total is not None:
            changes["scan_total"] = scan_total
        if scan_roots is not None:
            changes["scan_roots"] = list(scan_roots)
        if scan_errors is not None:
            changes["scan_errors"] = scan_errors.copy()
        if scanned_works is not None:
            changes["scanned_works"] = scanned_works
        if message is not None:
            changes["message"] = message
        if stage_code is not None:
            changes["stage_code"] = stage_code
        if message_code is not None:
            changes["message_code"] = message_code
        if message_params is not None:
            changes["message_params"] = message_params
        if last_error is not None:
            changes["last_error"] = last_error
        self._manager._update(self._job_id, **changes)

    def succeed(self) -> None:
        job = self._manager.get(self._job_id)
        partial = bool(job and job.scan_errors)
        self._manager._update(
            self._job_id,
            status=JOB_PARTIAL if partial else JOB_SUCCESS,
            stage=STAGE_DONE,
            stage_code="job.stage.done",
            current_rj="",
            current_root="",
            message="部分目录扫描失败" if partial else "任务完成",
            message_code="job.message.scan_partial" if partial else "job.message.completed",
            message_params={},
            finished_at=utc_now_iso(),
        )

    def fail(self, error: str) -> None:
        self._manager._update(
            self._job_id,
            status=JOB_FAILED,
            current_rj="",
            current_root="",
            message="任务失败",
            message_code="job.message.failed",
            message_params={},
            last_error=error,
            finished_at=utc_now_iso(),
        )


def _copy_job(job: Job | None) -> Job | None:
    if job is None:
        return None
    return Job(**job.to_dict())
