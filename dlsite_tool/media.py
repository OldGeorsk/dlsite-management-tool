"""Read-only work media and bounded in-memory playback grants."""
import os
import re
import secrets
import sqlite3
import stat
import threading
from collections import OrderedDict
from contextlib import closing
from pathlib import Path

AUDIO = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".m4a": "audio/mp4"}
SUBS = {".srt", ".vtt", ".lrc"}
_grants = OrderedDict()
_lock = threading.Lock()


def linked(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT


def root_path(source):
    path = Path(source)
    if not path.is_absolute() or not path.is_dir() or linked(path):
        raise PermissionError
    return path.resolve(strict=True)


def checked(source, name, extensions):
    root = root_path(source)
    path = root
    for part in name.split("/"):
        if part in ("", ".", "..") or any(c in part for c in "\\:\0"):
            raise PermissionError
        path /= part
        if linked(path):
            raise PermissionError
    real = path.resolve(strict=True)
    if not real.is_relative_to(root) or not real.is_file() or real.suffix.lower() not in extensions:
        raise PermissionError
    return real


def inventory(source):
    files = []
    try:
        root = root_path(source)
        with os.scandir(root):
            pass
        for folder, dirs, names in os.walk(root):
            for name in dirs[:] + names:
                path = Path(folder) / name
                try:
                    if not linked(path):
                        if path.suffix.lower() in AUDIO.keys() | SUBS and path.is_file():
                            files.append(path.relative_to(root).as_posix())
                        continue
                except OSError:
                    pass
                if name in dirs:
                    dirs.remove(name)
        return sorted(files, key=str.casefold)
    except (OSError, RuntimeError):
        return None


def authorize(conn, rj, source):
    if not conn.execute("SELECT 1 FROM work_paths WHERE rj=? AND path=?", (rj, source)).fetchone():
        raise PermissionError


def request(store, body, session):
    conn = store.conn
    rj, source, track, sub, action = (str(body.get(k, "")) for k in ("rj", "source", "track", "sub", "action"))
    if action == "list":
        work = store.get_work(rj)
        if not work:
            raise PermissionError
        return {"sources": [{"source": p, "files": inventory(p)} for p in work.local_paths]}
    authorize(conn, rj, source)
    checked(source, track, AUDIO)
    key = rj, source, track
    if action == "play":
        row = conn.execute("SELECT subtitle FROM subtitle_bindings WHERE rj=? AND source=? AND track=?", key).fetchone()
        ticket = secrets.token_urlsafe(32)
        with _lock:
            _grants[ticket] = (session, *key)
            if len(_grants) > 128:
                _grants.popitem(last=False)
        return {"url": "/api/audio?id=" + ticket, "binding": row[0] if row else ""}
    if action == "bind":
        with conn:
            if sub:
                checked(source, sub, SUBS)
                conn.execute("INSERT OR REPLACE INTO subtitle_bindings VALUES (?,?,?,?)", (*key, sub))
            else:
                conn.execute("DELETE FROM subtitle_bindings WHERE rj=? AND source=? AND track=?", key)
        return {}
    if action == "read":
        with checked(source, sub, SUBS).open("rb") as file:
            raw = file.read(8 * 1024 * 1024 + 1)
        if len(raw) > 8 * 1024 * 1024:
            raise ValueError
        return {"text": raw.decode("utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")}
    raise ValueError


def play_identity(ticket, token):
    with _lock:
        grant = _grants.get(str(ticket))
    if not grant or grant[0] != token:
        raise ValueError
    return grant[1], grant[3]


def byte_range(header, size):
    if header is None:
        return 0, size - 1
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header)
    if not match or not any(match.groups()):
        raise ValueError
    left, right = match.groups()
    start = int(left) if left else max(0, size - int(right))
    end = min(size - 1, int(right)) if left and right else size - 1
    if start > end:
        raise ValueError
    return start, end


def stream(handler, ticket, db, sessions):
    with _lock:
        grant = _grants.get(ticket)
    headers = handler.headers
    if (not grant or not sessions.valid(grant[0]) or headers.get("Sec-Fetch-Site") != "same-origin"
            or headers.get("Host") != f"127.0.0.1:{handler.server.server_port}"):
        handler.send_error(403)
        return
    _, rj, source, track = grant
    try:
        with closing(sqlite3.connect(db)) as conn:
            authorize(conn, rj, source)
        path = checked(source, track, AUDIO)
        file = path.open("rb")
    except (OSError, RuntimeError, sqlite3.Error):
        handler.send_error(404)
        return
    with file:
        size = os.fstat(file.fileno()).st_size
        header = headers.get("Range")
        try:
            start, end = byte_range(header, size)
        except ValueError:
            handler.send_response(416)
            handler.send_header("Content-Range", f"bytes */{size}")
            handler.end_headers()
            return
        remaining = end - start + 1
        handler.send_response(206 if header else 200)
        if header:
            handler.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        handler.send_header("Accept-Ranges", "bytes")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Type", AUDIO[path.suffix.lower()])
        handler.send_header("Content-Length", str(remaining))
        handler.end_headers()
        try:
            file.seek(start)
            while remaining and (chunk := file.read(min(remaining, 65536))):
                handler.wfile.write(chunk)
                remaining -= len(chunk)
        except OSError:
            return  # Seeking or switching tracks cancels the previous request.
