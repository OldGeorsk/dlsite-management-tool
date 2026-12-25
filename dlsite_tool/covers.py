"""Read-only cover discovery and a disposable, size-limited WebP cache."""
from __future__ import annotations

import base64
import http.client
import io
import json
import os
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import closing, contextmanager
from pathlib import Path

from PIL import Image, ImageChops, ImageOps, ImageStat

from . import media
from .db import Store
from .scraper import JobCancelledError, RateLimitCircuitOpen, RequestPacer

EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
MAX_BYTES = 32 * 1024**2
LIMITS = (256, 512, 1024, 2048, 5120, 0)
PACER = RequestPacer()
# Keep concurrent decodes bounded without making cached hits wait for a download.
_decodes = threading.BoundedSemaphore(2)
_locks = [threading.RLock() for _ in range(64)]
_cache_lock = threading.Lock()
_cooldown_lock = threading.Lock()
_pacer_lock = threading.Lock()
_pacer_reset_at = 0.0
_cooldown = {}
IMAGE_ERRORS = (OSError, ValueError, SyntaxError, Image.DecompressionBombError, http.client.HTTPException)


def init_schema(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS cover_choices (
        rj TEXT PRIMARY KEY, mode TEXT NOT NULL, source TEXT, name TEXT,
        imported BLOB, stamp TEXT NOT NULL DEFAULT ''
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS cover_settings (
        id INTEGER PRIMARY KEY CHECK(id=1), capacity INTEGER NOT NULL
    )""")


@contextmanager
def cache(store):
    # Never delete user files by path. FULL auto-vacuum returns freed pages to disk.
    path = store.db_path.with_name(store.db_path.stem + ".covers.sqlite3")
    with _cache_lock, closing(sqlite3.connect(path)) as db, db:
        db.execute("PRAGMA auto_vacuum=FULL")
        db.execute("""CREATE TABLE IF NOT EXISTS images (
            rj TEXT, kind TEXT, stamp TEXT, touched INTEGER, data BLOB,
            PRIMARY KEY(rj,kind)
        )""")
        yield db


def capacity(store):
    row = store.conn.execute("SELECT capacity FROM cover_settings WHERE id=1").fetchone()
    return row[0] if row else 1024


def trim(db, limit):
    if not limit:
        return
    size = db.execute("SELECT coalesce(sum(length(data)),0) FROM images").fetchone()[0]
    if size <= limit:
        return
    for rowid, amount in db.execute("""
        SELECT rowid,length(data) FROM images ORDER BY kind='thumb', touched
    """).fetchall():
        db.execute("DELETE FROM images WHERE rowid=?", (rowid,))
        size -= amount
        if size <= limit * .8:
            break


def storage(store, body):
    action = body["action"]
    if action == "limit":
        limit = body.get("limit")
        if type(limit) is not int or limit not in LIMITS:
            raise ValueError
        with store.conn:
            store.conn.execute("INSERT OR REPLACE INTO cover_settings VALUES(1,?)", (limit,))
    with cache(store) as db:
        limit = capacity(store)
        if action == "clear":
            kinds = body.get("kinds")
            if not isinstance(kinds, list) or not kinds or any(k not in ("thumb", "hd") for k in kinds):
                raise ValueError
            db.executemany("DELETE FROM images WHERE kind=?", [(k,) for k in kinds])
        elif action == "limit":
            trim(db, limit * 1024**2)
        totals = {k: {"count": n, "bytes": size} for k, n, size in db.execute(
            "SELECT kind,count(*),sum(length(data)) FROM images GROUP BY kind")}
    protected = store.conn.execute("SELECT coalesce(sum(length(imported)),0) FROM cover_choices").fetchone()[0]
    return {"limit": limit, "usage": totals, "protected": protected}


def cached(store, rj, kind, stamp=None):
    with cache(store) as db:
        row = db.execute("SELECT stamp,data,touched FROM images WHERE rj=? AND kind=?", (rj, kind)).fetchone()
        if not row or (stamp is not None and stamp != row[0]):
            return None
        # Avoid a disk sync on every scroll or re-render of the same cover.
        now = time.time_ns()
        if now - row[2] >= 60_000_000_000:
            db.execute("UPDATE images SET touched=? WHERE rj=? AND kind=?", (now, rj, kind))
        return row[1]


def save(store, rj, stamp, images):
    with cache(store) as db:
        db.execute("DELETE FROM images WHERE rj=? AND stamp<>?", (rj, stamp))
        db.executemany("INSERT OR REPLACE INTO images VALUES(?,?,?,?,?)",
                       [(rj, k, stamp, time.time_ns(), v) for k, v in images.items()])
        trim(db, capacity(store) * 1024**2)


def decode(data):
    if len(data) > MAX_BYTES:
        raise ValueError
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "BMP")) as image:
        if image.width * image.height > 40000000 or max(image.size) > 20000:
            raise ValueError
        ImageOps.exif_transpose(image, in_place=True)
        if "A" in image.getbands() or "transparency" in image.info:
            rgba = image.convert("RGBA")
            canvas = Image.new("RGB", rgba.size, "white")
            canvas.paste(rgba, mask=rgba.getchannel("A"))
            return canvas
        return image.convert("RGB")


def read_image(path):
    with path.open("rb") as src:
        return decode(src.read(MAX_BYTES + 1))


def encode(image, kind):
    if kind == "thumb":
        scale = 320 / max(image.size)
    else:
        scale = min(720 / min(image.size), 4096 / max(image.size))
    if scale < 1:
        image = image.resize(tuple(max(1, round(x * scale)) for x in image.size), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    image.save(buf, "WEBP", quality=85, method=4)
    return buf.getvalue()


def same_picture(ref, candidate):
    if abs(ref.width * candidate.height / (ref.height * candidate.width) - 1) > .015:
        return False
    # Compare overall colour and local changes such as removed lettering.
    a, b = (im.resize((128, 128), Image.Resampling.LANCZOS) for im in (ref, candidate))
    diff = ImageChops.difference(a, b)
    return max(ImageStat.Stat(diff).rms) <= 6 and max(
        high for _, high in diff.resize((16, 16), Image.Resampling.BOX).getextrema()
    ) <= 16


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _get_pacer():
    global PACER
    with _pacer_lock:
        if PACER.tripped and time.monotonic() >= _pacer_reset_at:
            PACER = RequestPacer()
        return PACER


def download(url, proxy, cancel=None):
    global _pacer_reset_at
    if url.startswith("//"):
        url = "https:" + url
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https") or parts.netloc.lower() not in (
            "img.dlsite.jp", "img.dlsite.com", "www.dlsite.com"):
        raise ValueError
    key = (url, proxy or "")
    with _cooldown_lock:
        if _cooldown.get(key, 0) > time.monotonic():
            raise OSError
    opener = urllib.request.build_opener(NoRedirect(), urllib.request.ProxyHandler(
        {"https": proxy} if proxy else None))
    pacer = _get_pacer()
    pacer.acquire(cancel)
    try:
        request = urllib.request.Request(parts._replace(scheme="https").geturl(),
                                         headers={"User-Agent": "DLsiteTool/1.0", "Accept": "image/*"})
        with opener.open(request, timeout=10) as response:
            raw = response.read(MAX_BYTES + 1)
    except IMAGE_ERRORS as exc:
        if isinstance(exc, urllib.error.HTTPError) and exc.code in (403, 429):
            pacer.record_rate_limit("cover")
            if pacer.tripped:
                with _pacer_lock:
                    _pacer_reset_at = time.monotonic() + 60.0
        with _cooldown_lock:
            _cooldown[key] = time.monotonic() + 30
        raise
    pacer.record_success()
    with _cooldown_lock:
        _cooldown.pop(key, None)
    with _decodes:
        return decode(raw)


def candidates(work):
    for source in work.local_paths:
        try:
            root = media.root_path(source)
        except (OSError, RuntimeError):
            continue
        for folder, dirs, files in os.walk(root):
            base = Path(folder)
            safe_dirs = []
            for name in sorted(dirs):
                try:
                    if not media.linked(base / name):
                        safe_dirs.append(name)
                except OSError:
                    continue
            dirs[:] = safe_dirs
            for name in sorted(files):
                if Path(name).suffix.lower() not in EXTENSIONS:
                    continue
                relative = (base / name).relative_to(root).as_posix()
                try:
                    path = media.checked(source, relative, EXTENSIONS)
                    if path.stat().st_size <= MAX_BYTES:
                        yield source, relative, path
                except (OSError, RuntimeError):
                    continue


def best_match(work, ref, cancel):
    best = None
    pixels = 0
    for source, name, path in candidates(work):
        if cancel and cancel.is_set():
            raise JobCancelledError()
        try:
            candidate = read_image(path)
            area = candidate.width * candidate.height
            sufficient = min(candidate.size) >= min(720, min(ref.size))
            if sufficient and area > pixels and same_picture(ref, candidate):
                best = (source, name)
                pixels = area
        except IMAGE_ERRORS:
            continue
    return best


def bind(store, rj, mode, source="", name="", imported=None, stamp=""):
    with store.conn:
        store.conn.execute("INSERT OR REPLACE INTO cover_choices VALUES(?,?,?,?,?,?)",
                           (rj, mode, source, name, imported, stamp))
    with cache(store) as db:
        db.execute("DELETE FROM images WHERE rj=?", (rj,))


def local_path(store, work, source, name):
    if Path(name).suffix.lower() not in EXTENSIONS:
        raise PermissionError
    media.authorize(store.conn, work.rj, source)
    return media.checked(source, name, EXTENSIONS)


def signature(path):
    st = path.stat()
    return [st.st_mtime_ns, st.st_size]


def root_stamp(work):
    roots = []
    for source in work.local_paths:
        try:
            roots.append([source, media.root_path(source).stat().st_mtime_ns])
        except (OSError, RuntimeError):
            roots.append([source, None])
    return json.dumps([work.cover_url, roots])


def selected(store, rj):
    return store.conn.execute(
        "SELECT mode,source,name,stamp FROM cover_choices WHERE rj=?", (rj,)).fetchone()


def local_render(store, rj, stamp, kind, image):
    thumb = encode(image, "thumb")
    save(store, rj, stamp, {"thumb": thumb})
    return thumb if kind == "thumb" else encode(image, "hd")


def resolve(store, work, kind, proxy, cancel=None):
    rj = work.rj
    choice = selected(store, rj)
    mode = choice["mode"] if choice else "auto"
    if mode == "import":
        hit = cached(store, rj, kind, mode)
        if hit:
            return hit
        with _decodes:
            raw = store.conn.execute("SELECT imported FROM cover_choices WHERE rj=?", (rj,)).fetchone()
            return local_render(store, rj, mode, kind, decode(raw[0]))

    stamp = root_stamp(work) if mode == "auto" else mode
    compare = mode == "auto" and (not choice or choice["stamp"] != stamp)
    if choice and choice["source"]:
        try:
            path = local_path(store, work, choice["source"], choice["name"])
            current = json.dumps([stamp, signature(path)])
            if mode == "local" or choice["stamp"] == current:
                hit = cached(store, rj, kind, current)
                if hit:
                    return hit
                with _decodes:
                    return local_render(store, rj, current, kind, read_image(path))
        except (RuntimeError, *IMAGE_ERRORS):
            pass
        # Never replace the binding just because a disk is offline.
        if mode == "local" or not Path(choice["source"]).is_dir():
            hit = cached(store, rj, kind) or cached(store, rj, "thumb")
            if hit:
                return hit
            compare = False
            stamp = "fallback"
    elif not compare:
        hit = cached(store, rj, kind, stamp)
        if hit:
            return hit
        if kind == "thumb":
            hd = cached(store, rj, "hd", stamp)
            if hd:
                with _decodes:
                    thumb = encode(decode(hd), "thumb")
                save(store, rj, stamp, {"thumb": thumb})
                return thumb

    if not work.cover_url:
        return None
    try:
        ref = download(work.cover_url, proxy, cancel)
    except (RateLimitCircuitOpen, *IMAGE_ERRORS):
        # A cached thumbnail is preferable to an empty preview offline.
        hit = cached(store, rj, kind) or cached(store, rj, "thumb")
        if hit:
            return hit
        raise
    with _decodes:
        if compare:
            match = best_match(work, ref, cancel)
            if match:
                path = local_path(store, work, *match)
                mark = json.dumps([stamp, signature(path)])
                local = read_image(path)
                bind(store, rj, "auto", *match, stamp=mark)
                return local_render(store, rj, mark, kind, local)
            bind(store, rj, "auto", stamp=stamp)
        images = {"hd": encode(ref, "hd"), "thumb": encode(ref, "thumb")}
        save(store, rj, stamp, images)
        return images[kind]


def request(store, body, cancel=None):
    action = body.get("action")
    if action in ("storage", "limit", "clear"):
        return storage(store, body)
    rj = str(body.get("rj", ""))
    proxy = str(body.get("proxy", "")).strip()
    with _locks[hash(rj) % len(_locks)]:
        work = store.get_work(rj)
        if not work:
            raise ValueError
        if action == "options":
            choice = selected(store, rj)
            return {
                "mode": choice["mode"] if choice else "auto",
                "source": choice["source"] if choice else "",
                "name": choice["name"] if choice else "",
                "official": bool(work.cover_url),
                "paths": [{"source": source, "name": name} for source, name, _ in candidates(work)],
            }
        if action == "select":
            mode = body.get("mode")
            if mode == "local":
                source, name = str(body.get("source", "")), str(body.get("name", ""))
                with _decodes:
                    read_image(local_path(store, work, source, name))
                bind(store, rj, mode, source, name)
            elif mode == "import":
                data = base64.b64decode(str(body.get("data", "")), validate=True)
                with _decodes:
                    decode(data)
                bind(store, rj, mode, imported=data)
            elif mode == "auto" or (mode == "official" and work.cover_url):
                bind(store, rj, mode)
            else:
                raise ValueError
            return {"mode": mode}
        if action == "preview":
            if body.get("mode") == "official":
                choice = selected(store, rj)
                if choice and not choice["source"] and choice["mode"] in ("auto", "official"):
                    hit = cached(store, rj, "thumb")
                    if hit:
                        return hit
                image = download(work.cover_url, proxy)
                with _decodes:
                    return encode(image, "thumb")
            with _decodes:
                path = local_path(store, work, str(body.get("source", "")), str(body.get("name", "")))
                return encode(read_image(path), "thumb")
        kind = body.get("kind")
        if action == "image" and kind in ("thumb", "hd"):
            return resolve(store, work, kind, proxy, cancel)
        raise ValueError


def fill(path, reporter, proxy):
    with Store(path) as store:
        # Filling gaps must not promote every old thumbnail in the LRU.
        with cache(store) as db:
            present = {r[0] for r in db.execute("SELECT rj FROM images WHERE kind='thumb'")}
        ids = [row[0] for row in store.conn.execute("SELECT rj FROM works ORDER BY rj")
               if row[0] not in present]
        failed = 0
        reporter.update(total=len(ids), stage_code="covers.fill", message_code="covers.filling")
        for i, rj in enumerate(ids):
            if reporter.is_cancelled():
                return
            reporter.update(current_rj=rj)
            try:
                result = request(store, {"action":"image", "kind":"thumb", "rj":rj, "proxy":proxy},
                                 reporter.cancel_event)
                failed += int(not result)
            except JobCancelledError:
                return
            except RateLimitCircuitOpen:
                reporter.finish_partial(message="封面请求受限", message_code="covers.rate")
                return
            except (RuntimeError, *IMAGE_ERRORS):
                failed += 1
            reporter.update(completed=i+1, message_code="covers.progress",
                            message_params={"failed": failed})
        if failed and not reporter.is_cancelled():
            reporter.finish_partial(message="部分封面不可用", message_code="covers.partial",
                                    message_params={"failed": failed})
