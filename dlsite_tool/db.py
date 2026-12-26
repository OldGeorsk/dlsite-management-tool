from __future__ import annotations

import json
import os
import sqlite3
import stat
from pathlib import Path
from typing import Iterable

from .models import STATUS_UNFETCHED, Work
from .scanner import extract_rj


DB_PATH = Path("data/dlsite_tool.sqlite3")


def local_path_key(path: str) -> str:
    return os.path.normcase(os.path.abspath(path))


def is_path_under_root(path: str, root: str) -> bool:
    """Return True if path equals or is inside root without matching sibling prefixes."""
    if not path or not root:
        return False
    path_key = local_path_key(path)
    root_key = local_path_key(root)
    if path_key == root_key:
        return True
    prefix = root_key.rstrip("\\/") + os.sep
    return path_key.startswith(prefix)


def _directory_state(path: Path) -> str:
    # Missing children are only conclusive when the parent or its parent is online.
    try:
        try:
            path.lstat()
        except FileNotFoundError:
            try:
                path.parent.lstat()
            except FileNotFoundError:
                ancestor = path.parent.parent
            else:
                ancestor = path.parent
            return "missing" if ancestor.is_dir() else "unknown"
        return "valid" if stat.S_ISDIR(path.stat().st_mode) else "unknown"
    except OSError:
        return "unknown"


class Store:
    def __init__(self, db_path: Path | str = DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path, timeout=15.0)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA busy_timeout = 5000")
        self.init_schema()

    def __enter__(self) -> Store:
        return self

    def __exit__(self, *_args: object) -> None:
        self.close()

    def close(self) -> None:
        self.conn.close()

    def init_schema(self) -> None:
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS works (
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
                last_fetched_at TEXT NOT NULL DEFAULT '',
                sales_count INTEGER,
                rating_average REAL,
                rating_count INTEGER,
                metrics_failure_reason TEXT NOT NULL DEFAULT '',
                metrics_last_fetched_at TEXT NOT NULL DEFAULT ''
            )
            """
        )
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS work_paths (
                rj TEXT NOT NULL,
                path TEXT NOT NULL,
                PRIMARY KEY (rj, path),
                FOREIGN KEY (rj) REFERENCES works(rj) ON DELETE CASCADE
            )
            """
        )
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS subtitle_bindings (
                rj TEXT NOT NULL, source TEXT NOT NULL, track TEXT NOT NULL,
                subtitle TEXT NOT NULL, PRIMARY KEY (rj, source, track)
            )
            """
        )
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scan_roots (
                path_key TEXT PRIMARY KEY,
                path TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
                scanned INTEGER NOT NULL DEFAULT 0 CHECK (scanned IN (0, 1)),
                last_scanned_at TEXT NOT NULL DEFAULT '',
                last_error TEXT NOT NULL DEFAULT ''
            )
            """
        )
        self._migrate_works_columns()
        self._migrate_scan_roots_columns()
        from . import covers, listening
        covers.init_schema(self.conn)
        listening.init_schema(self.conn)
        self.conn.commit()

    def _migrate_works_columns(self) -> None:
        existing = {
            row["name"]
            for row in self.conn.execute("PRAGMA table_info(works)").fetchall()
        }
        additions = {
            "sales_count": "INTEGER",
            "rating_average": "REAL",
            "rating_count": "INTEGER",
            "metrics_failure_reason": "TEXT NOT NULL DEFAULT ''",
            "metrics_last_fetched_at": "TEXT NOT NULL DEFAULT ''",
        }
        for name, definition in additions.items():
            if name not in existing:
                self.conn.execute(f"ALTER TABLE works ADD COLUMN {name} {definition}")

    def _migrate_scan_roots_columns(self) -> None:
        existing = {
            row["name"]
            for row in self.conn.execute("PRAGMA table_info(scan_roots)").fetchall()
        }
        # Pre-existing roots in legacy DBs are treated as already scanned so upgrades do not force a full rescan.
        additions = {
            "scanned": "INTEGER NOT NULL DEFAULT 1 CHECK (scanned IN (0, 1))",
            "last_scanned_at": "TEXT NOT NULL DEFAULT ''",
            "last_error": "TEXT NOT NULL DEFAULT ''",
        }
        for name, definition in additions.items():
            if name not in existing:
                self.conn.execute(f"ALTER TABLE scan_roots ADD COLUMN {name} {definition}")

    def list_scan_roots(self) -> list[tuple[str, bool]]:
        rows = self.conn.execute("SELECT path, enabled FROM scan_roots ORDER BY path_key")
        return [(row["path"], bool(row["enabled"])) for row in rows]

    def list_scan_root_records(self) -> list[dict[str, object]]:
        rows = self.conn.execute(
            "SELECT path, enabled, scanned, last_scanned_at, last_error FROM scan_roots ORDER BY path_key"
        )
        return [
            {
                "path": row["path"],
                "enabled": bool(row["enabled"]),
                "scanned": bool(row["scanned"]),
                "last_scanned_at": row["last_scanned_at"],
                "last_error": row["last_error"],
            }
            for row in rows
        ]

    def add_scan_root(self, path: str) -> bool:
        with self.conn:
            cursor = self.conn.execute(
                """
                INSERT OR IGNORE INTO scan_roots (path_key, path, enabled, scanned, last_scanned_at, last_error)
                VALUES (?, ?, 1, 0, '', '')
                """,
                (local_path_key(path), path),
            )
            return cursor.rowcount == 1

    def record_scan_root_result(
        self,
        path: str,
        *,
        scanned: bool | None = None,
        last_scanned_at: str = "",
        last_error: str = "",
    ) -> None:
        with self.conn:
            if scanned is None:
                self.conn.execute(
                    "UPDATE scan_roots SET last_scanned_at = ?, last_error = ? WHERE path_key = ?",
                    (last_scanned_at, last_error, local_path_key(path)),
                )
            else:
                self.conn.execute(
                    "UPDATE scan_roots SET scanned = ?, last_scanned_at = ?, last_error = ? WHERE path_key = ?",
                    (int(bool(scanned)), last_scanned_at, last_error, local_path_key(path)),
                )

    def set_scan_root_enabled(self, path: str, enabled: bool) -> None:
        with self.conn:
            self.conn.execute(
                "UPDATE scan_roots SET enabled = ? WHERE path_key = ?",
                (enabled, local_path_key(path)),
            )

    def remove_scan_root(self, path: str) -> None:
        with self.conn:
            self.conn.execute("DELETE FROM scan_roots WHERE path_key = ?", (local_path_key(path),))

    def upsert_scanned(self, works: Iterable[Work]) -> None:
        for work in works:
            self.conn.execute(
                """
                INSERT INTO works (rj, local_title, fetch_status)
                VALUES (?, ?, ?)
                ON CONFLICT(rj) DO UPDATE SET
                    local_title = CASE
                        WHEN works.local_title = '' THEN excluded.local_title
                        ELSE works.local_title
                    END
                """,
                (work.rj, work.local_title, STATUS_UNFETCHED),
            )
            saved_keys = {
                local_path_key(row["path"])
                for row in self.conn.execute("SELECT path FROM work_paths WHERE rj = ?", (work.rj,))
            }
            for path in work.local_paths:
                key = local_path_key(path)
                if key in saved_keys:
                    continue
                self.conn.execute(
                    "INSERT OR IGNORE INTO work_paths (rj, path) VALUES (?, ?)",
                    (work.rj, path),
                )
                saved_keys.add(key)
        self.conn.commit()

    def update_metadata(self, work: Work) -> None:
        existing = self.get_work(work.rj)
        if existing:
            merged = _merge_missing(existing, work)
        else:
            merged = work

        self.conn.execute(
            """
            INSERT INTO works (
                rj, local_title, official_title, circle, voice_actors, release_date,
                tags, cover_url, work_url, fetch_status, failure_reason, last_fetched_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(rj) DO UPDATE SET
                local_title = excluded.local_title,
                official_title = excluded.official_title,
                circle = excluded.circle,
                voice_actors = excluded.voice_actors,
                release_date = excluded.release_date,
                tags = excluded.tags,
                cover_url = excluded.cover_url,
                work_url = excluded.work_url,
                fetch_status = excluded.fetch_status,
                failure_reason = excluded.failure_reason,
                last_fetched_at = excluded.last_fetched_at
            """,
            (
                merged.rj,
                merged.local_title,
                merged.official_title,
                merged.circle,
                merged.voice_actors,
                merged.release_date,
                merged.tags,
                merged.cover_url,
                merged.work_url,
                merged.fetch_status,
                merged.failure_reason,
                merged.last_fetched_at,
            ),
        )
        self.conn.commit()

    def update_metrics(self, work: Work) -> None:
        with self.conn:
            self._write_metrics(work)

    def update_metrics_batch(self, works: Iterable[Work]) -> None:
        items = list(works)
        if not items:
            return
        with self.conn:
            for work in items:
                self._write_metrics(work)

    def _write_metrics(self, work: Work) -> None:
        self.conn.execute(
            "INSERT OR IGNORE INTO works (rj) VALUES (?)",
            (work.rj,),
        )
        self.conn.execute(
            """
            UPDATE works SET
                sales_count = COALESCE(?, sales_count),
                rating_average = CASE
                    WHEN ? IS NULL THEN rating_average
                    ELSE ?
                END,
                rating_count = COALESCE(?, rating_count),
                metrics_failure_reason = ?,
                metrics_last_fetched_at = ?
            WHERE rj = ?
            """,
            (
                work.sales_count,
                work.rating_count,
                work.rating_average,
                work.rating_count,
                work.metrics_failure_reason,
                work.metrics_last_fetched_at,
                work.rj,
            ),
        )

    def list_works(self) -> list[Work]:
        rows = self.conn.execute("SELECT * FROM works ORDER BY rj").fetchall()
        paths_by_rj: dict[str, list[str]] = {}
        for item in self.conn.execute("SELECT rj, path FROM work_paths ORDER BY rj, path"):
            paths_by_rj.setdefault(item["rj"], []).append(item["path"])
        return [self._row_to_work(row, paths_by_rj.get(row["rj"], [])) for row in rows]

    def get_work(self, rj: str) -> Work | None:
        row = self.conn.execute("SELECT * FROM works WHERE rj = ?", (rj,)).fetchone()
        return self._row_to_work(row) if row else None

    def stale_paths(self, parent: str) -> tuple[list[tuple[str, str]], set[str]]:
        roots = self.list_scan_roots()
        key = local_path_key(parent)
        paths: dict[str, list[str]] = {}
        for rj, path in self.conn.execute("SELECT rj, path FROM work_paths ORDER BY rj, path"):
            paths.setdefault(rj, []).append(path)
        removable = []
        protected = set()
        for rj, entries in paths.items():
            targets = [p for p in entries if os.path.isabs(p)
                       and local_path_key(os.path.dirname(os.path.normpath(p))) == key
                       and not any(is_path_under_root(p, root) for root, _ in roots)]
            if not targets:
                continue
            states = {p: _directory_state(Path(p)) for p in targets}
            if "unknown" in states.values():
                protected.add(rj)
            missing = [p for p in targets if states[p] == "missing"]
            if not missing:
                continue
            if any(os.path.isabs(p) and extract_rj(Path(p).name) == rj
                   and (states.get(p) or _directory_state(Path(p))) == "valid" for p in entries):
                removable.extend((rj, p) for p in missing)
            else:
                protected.add(rj)
        return removable, protected

    def add_path(self, rj: str, path: str) -> bool:
        before = self.conn.total_changes
        self.conn.execute(
            "INSERT OR IGNORE INTO work_paths (rj, path) VALUES (?, ?)",
            (rj, path),
        )
        self.conn.commit()
        return self.conn.total_changes > before

    def _row_to_work(self, row: sqlite3.Row, local_paths: list[str] | None = None) -> Work:
        if local_paths is None:
            path_rows = self.conn.execute(
                "SELECT path FROM work_paths WHERE rj = ? ORDER BY path",
                (row["rj"],),
            ).fetchall()
            local_paths = [item["path"] for item in path_rows]
        return Work(
            rj=row["rj"],
            local_title=row["local_title"],
            official_title=row["official_title"],
            circle=row["circle"],
            voice_actors=row["voice_actors"],
            release_date=row["release_date"],
            tags=row["tags"],
            cover_url=row["cover_url"],
            work_url=row["work_url"],
            fetch_status=row["fetch_status"],
            failure_reason=row["failure_reason"],
            last_fetched_at=row["last_fetched_at"],
            sales_count=row["sales_count"],
            rating_average=row["rating_average"],
            rating_count=row["rating_count"],
            metrics_failure_reason=row["metrics_failure_reason"],
            metrics_last_fetched_at=row["metrics_last_fetched_at"],
            local_paths=list(local_paths),
        )

    def to_json(self) -> str:
        return json.dumps([work.to_dict() for work in self.list_works()], ensure_ascii=False)


def _merge_missing(existing: Work, incoming: Work) -> Work:
    return Work(
        rj=existing.rj,
        local_title=existing.local_title or incoming.local_title,
        official_title=existing.official_title or incoming.official_title,
        circle=existing.circle or incoming.circle,
        voice_actors=existing.voice_actors or incoming.voice_actors,
        release_date=existing.release_date or incoming.release_date,
        tags=existing.tags or incoming.tags,
        cover_url=existing.cover_url or incoming.cover_url,
        work_url=existing.work_url or incoming.work_url,
        fetch_status=incoming.fetch_status or existing.fetch_status,
        failure_reason=incoming.failure_reason,
        last_fetched_at=incoming.last_fetched_at or existing.last_fetched_at,
        sales_count=existing.sales_count,
        rating_average=existing.rating_average,
        rating_count=existing.rating_count,
        metrics_failure_reason=existing.metrics_failure_reason,
        metrics_last_fetched_at=existing.metrics_last_fetched_at,
        local_paths=existing.local_paths,
    )
