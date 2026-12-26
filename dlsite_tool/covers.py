"""Read-only cover discovery and a disposable, size-limited WebP cache."""
from __future__ import annotations

import base64
import concurrent.futures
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
from collections import OrderedDict
from contextlib import closing, contextmanager
from pathlib import Path

from PIL import Image, ImageChops, ImageOps, ImageStat

from . import media
from .db import Store
from .models import Work
from .scraper import JobCancelledError, RateLimitCircuitOpen, RequestPacer, _parse_retry_after

EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
MAX_BYTES = 32 * 1024**2
LIMITS = (256, 512, 1024, 2048, 5120, 0)
DEFAULT_FILL_WORKERS = 4
DEFAULT_COVER_RATE_LIMIT = 5.0
DEFAULT_COVER_JITTER = 0.05
DEFER_PREFIX = "defer:"
FILL_TRIM_INTERVAL = 25
PACER = RequestPacer(rate_limit=DEFAULT_COVER_RATE_LIMIT, jitter=DEFAULT_COVER_JITTER)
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
    with _cache_lock, closing(sqlite3.connect(path, timeout=15.0)) as db, db:
        db.execute("PRAGMA busy_timeout = 5000")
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


def cached(store, rj, kind, stamp=None, *, rebuild_thumb=False):
    with cache(store) as db:
        # Check both sizes in one connection, without loading an HD blob on a thumbnail hit.
        row = db.execute(
            "SELECT kind,data,touched FROM images WHERE rj=? AND kind=? AND (? IS NULL OR stamp=?)",
            (rj, kind, stamp, stamp),
        ).fetchone()
        if not row and rebuild_thumb:
            row = db.execute(
                "SELECT kind,data,touched FROM images WHERE rj=? AND kind='hd' AND stamp=?",
                (rj, stamp),
            ).fetchone()
        if not row:
            return None
        # Avoid a disk sync on every scroll or re-render of the same cover.
        now = time.time_ns()
        if now - row[2] >= 60_000_000_000:
            db.execute("UPDATE images SET touched=? WHERE rj=? AND kind=?", (now, rj, row[0]))
    if row[0] == kind:
        return row[1]
    thumb = thumbnail_from_hd(row[1])
    if thumb:
        save(store, rj, stamp, {"thumb": thumb})
    return thumb


def _save_images(store, rj, stamp, images, *, do_trim=True):
    with cache(store) as db:
        db.execute("DELETE FROM images WHERE rj=? AND stamp<>?", (rj, stamp))
        db.executemany("INSERT OR REPLACE INTO images VALUES(?,?,?,?,?)",
                       [(rj, k, stamp, time.time_ns(), v) for k, v in images.items()])
        if do_trim:
            trim(db, capacity(store) * 1024**2)


def save(store, rj, stamp, images):
    _save_images(store, rj, stamp, images, do_trim=True)


def _decode_image(image):
    if image.width * image.height > 40000000 or max(image.size) > 20000:
        raise ValueError
    ImageOps.exif_transpose(image, in_place=True)
    if "A" in image.getbands() or "transparency" in image.info:
        rgba = image.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, "white")
        canvas.paste(rgba, mask=rgba.getchannel("A"))
        return canvas
    return image.convert("RGB")


def decode(data):
    if len(data) > MAX_BYTES:
        raise ValueError
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "BMP")) as image:
        return _decode_image(image)


def _probe_and_decode(path, ref, min_pixels, min_side):
    with path.open("rb") as src:
        if os.fstat(src.fileno()).st_size > MAX_BYTES:
            raise ValueError
        with Image.open(src, formats=("JPEG", "PNG", "WEBP", "BMP")) as image:
            w, h = image.size
            if image.getexif().get(0x0112, 1) in (5, 6, 7, 8):
                w, h = h, w
            if w * h > 40000000 or max(w, h) > 20000:
                raise ValueError
            if w * h <= min_pixels or min(w, h) < min_side:
                return None
            if abs(ref.width * h / (ref.height * w) - 1) > .015:
                return None
            return _decode_image(image)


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


class KeepAliveHTTPSHandler(urllib.request.HTTPSHandler):
    """Thread-local HTTPS connection pool with one-shot retry on stale sockets."""

    def __init__(self, debuglevel=0, context=None, check_hostname=None, max_per_thread=4):
        super().__init__(debuglevel=debuglevel, context=context, check_hostname=check_hostname)
        self._max_per_thread = max_per_thread
        self._local = threading.local()
        self._conn_lock = threading.Lock()
        self._all_conns = set()

    def _pool(self):
        pool = getattr(self._local, "pool", None)
        if pool is None:
            pool = OrderedDict()
            self._local.pool = pool
        return pool

    def _track(self, conn):
        with self._conn_lock:
            self._all_conns.add(conn)

    def _discard(self, conn):
        with self._conn_lock:
            self._all_conns.discard(conn)
        try:
            conn.close()
        except OSError:
            pass

    def https_open(self, req):
        host = req.host
        if not host:
            raise urllib.error.URLError("no host given")
        headers = dict(req.unredirected_hdrs)
        headers.update({k: v for k, v in req.headers.items() if k not in headers})
        headers["Connection"] = "keep-alive"
        headers = {name.title(): val for name, val in headers.items()}

        tunnel_headers = {}
        if req._tunnel_host:
            proxy_auth_hdr = "Proxy-Authorization"
            if proxy_auth_hdr in headers:
                tunnel_headers[proxy_auth_hdr] = headers[proxy_auth_hdr]
                del headers[proxy_auth_hdr]
        key = (host, req._tunnel_host or "", tuple(sorted(tunnel_headers.items())))

        pool = self._pool()
        h = pool.pop(key, None)
        reused = h is not None and h.sock is not None
        if h is not None and not reused:
            self._discard(h)
            h = None

        for attempt in range(2):
            if h is None:
                h = http.client.HTTPSConnection(host, timeout=req.timeout, context=self._context)
                if req._tunnel_host:
                    h.set_tunnel(req._tunnel_host, headers=tunnel_headers)
                self._track(h)
            try:
                h.request(
                    req.get_method(),
                    req.selector,
                    req.data,
                    headers,
                    encode_chunked=req.has_header("Transfer-encoding"),
                )
                r = h.getresponse()
                break
            except (http.client.HTTPException, OSError) as err:
                self._discard(h)
                h = None
                if reused and attempt == 0:
                    reused = False
                    continue
                if isinstance(err, OSError):
                    raise urllib.error.URLError(err) from err
                raise

        if r.status == 200 and not r.will_close:
            r._keepalive_entry = (key, h)
        else:
            r._keepalive_entry = None
            with self._conn_lock:
                self._all_conns.discard(h)
            if h.sock:
                h.sock.close()
                h.sock = None

        r.url = req.get_full_url()
        r.msg = r.reason
        return r

    def release(self, response, raw_len):
        entry = getattr(response, "_keepalive_entry", None)
        if not entry:
            return
        response._keepalive_entry = None
        key, conn = entry
        if raw_len <= MAX_BYTES and response.isclosed() and not response.will_close and conn.sock is not None:
            pool = self._pool()
            if len(pool) >= self._max_per_thread and key not in pool:
                _, oldest = pool.popitem(last=False)
                self._discard(oldest)
            pool[key] = conn
            pool.move_to_end(key)
        else:
            self._discard(conn)

    def close_all(self):
        with self._conn_lock:
            conns = list(self._all_conns)
            self._all_conns.clear()
        for conn in conns:
            try:
                conn.close()
            except OSError:
                pass


_keepalive_handler = KeepAliveHTTPSHandler()


def _get_pacer():
    global PACER
    with _pacer_lock:
        if PACER.tripped and time.monotonic() >= _pacer_reset_at:
            PACER = RequestPacer(rate_limit=DEFAULT_COVER_RATE_LIMIT, jitter=DEFAULT_COVER_JITTER)
        return PACER


def _download_managed(url, proxy, cancel=None, *, pacer=None, handler=None):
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
    active_handler = handler or _keepalive_handler
    opener = urllib.request.build_opener(
        NoRedirect(),
        urllib.request.ProxyHandler({"https": proxy} if proxy else None),
        active_handler,
    )
    active_pacer = pacer or _get_pacer()
    active_pacer.acquire(cancel)
    try:
        request = urllib.request.Request(parts._replace(scheme="https").geturl(),
                                         headers={"User-Agent": "DLsiteTool/1.0", "Accept": "image/*"})
        with opener.open(request, timeout=10) as response:
            raw = response.read(MAX_BYTES + 1)
            active_handler.release(response, len(raw))
    except IMAGE_ERRORS as exc:
        if isinstance(exc, urllib.error.HTTPError) and exc.code in (403, 429, 503):
            retry_after = _parse_retry_after(exc.headers.get("Retry-After") if exc.headers else None)
            active_pacer.record_rate_limit(f"HTTP {exc.code}", retry_after)
            if active_pacer is PACER and active_pacer.tripped:
                with _pacer_lock:
                    _pacer_reset_at = time.monotonic() + 60.0
        with _cooldown_lock:
            _cooldown[key] = time.monotonic() + 30
        raise
    active_pacer.record_success()
    with _cooldown_lock:
        _cooldown.pop(key, None)
    with _decodes:
        return decode(raw)


def download(url, proxy, cancel=None):
    return _download_managed(url, proxy, cancel)


_DEFAULT_DOWNLOAD = download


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
    min_side = min(720, min(ref.size))
    for source, name, path in candidates(work):
        if cancel and cancel.is_set():
            raise JobCancelledError()
        try:
            candidate = _probe_and_decode(path, ref, pixels, min_side)
            if candidate is None:
                continue
            area = candidate.width * candidate.height
            sufficient = min(candidate.size) >= min_side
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


def thumbnail_from_hd(data):
    try:
        with _decodes:
            return encode(decode(data), "thumb")
    except IMAGE_ERRORS:
        # A damaged cache entry should not block the normal download path.
        return None


def resolve(store, work, kind, proxy, cancel=None, *, match_local=True):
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
    if not compare or kind == "thumb":
        cache_stamp = DEFER_PREFIX + stamp if compare else stamp
        hit = cached(store, rj, kind, cache_stamp, rebuild_thumb=kind == "thumb")
        if hit:
            return hit

    defer_stamp = DEFER_PREFIX + stamp
    if compare:
        if kind == "hd" and match_local:
            deferred_hd = cached(store, rj, "hd", defer_stamp)
            if deferred_hd:
                with _decodes:
                    ref = decode(deferred_hd)
                    match = best_match(work, ref, cancel)
                    if match:
                        path = local_path(store, work, *match)
                        mark = json.dumps([stamp, signature(path)])
                        local = read_image(path)
                        bind(store, rj, "auto", *match, stamp=mark)
                        return local_render(store, rj, mark, kind, local)
                with store.conn:
                    store.conn.execute(
                        "INSERT OR REPLACE INTO cover_choices VALUES(?,?,?,?,?,?)",
                        (rj, "auto", "", "", None, stamp),
                    )
                with cache(store) as db:
                    db.execute("UPDATE images SET stamp=?, touched=? WHERE rj=? AND stamp=?",
                               (stamp, time.time_ns(), rj, defer_stamp))
                    has_thumb = db.execute("SELECT 1 FROM images WHERE rj=? AND kind='thumb' AND stamp=?",
                                           (rj, stamp)).fetchone()
                if not has_thumb:
                    with _decodes:
                        thumb = encode(ref, "thumb")
                    with cache(store) as db:
                        db.execute("INSERT OR REPLACE INTO images VALUES(?,?,?,?,?)",
                                   (rj, "thumb", stamp, time.time_ns(), thumb))
                return deferred_hd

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
        if compare and not match_local:
            images = {"hd": encode(ref, "hd"), "thumb": encode(ref, "thumb")}
            save(store, rj, defer_stamp, images)
            return images[kind]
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


def _prepare_fill_item(
    work,
    choice,
    imported_blob,
    cached_hd,
    proxy,
    cancel_event,
    *,
    match_local,
    pacer,
    handler,
):
    expected_choice = (
        (choice["mode"], choice["source"], choice["name"], choice["stamp"])
        if choice
        else None
    )
    mode = choice["mode"] if choice else "auto"
    if mode == "import":
        if not imported_blob:
            return ("missing", None, None, None, None)
        with _decodes:
            thumb = encode(decode(imported_blob), "thumb")
        return ("write", expected_choice, None, mode, {"thumb": thumb})

    stamp = root_stamp(work) if mode == "auto" else mode
    compare = mode == "auto" and (not choice or choice["stamp"] != stamp)
    if choice and choice["source"]:
        try:
            source, name = choice["source"], choice["name"]
            if source not in work.local_paths or Path(name).suffix.lower() not in EXTENSIONS:
                raise PermissionError
            path = media.checked(source, name, EXTENSIONS)
            current = json.dumps([stamp, signature(path)])
            if mode == "local" or choice["stamp"] == current:
                with _decodes:
                    thumb = encode(read_image(path), "thumb")
                return ("write", expected_choice, None, current, {"thumb": thumb})
        except (RuntimeError, *IMAGE_ERRORS):
            pass
        if mode == "local" or not Path(choice["source"]).is_dir():
            return ("missing", None, None, None, None)

    defer_stamp = DEFER_PREFIX + stamp
    cache_stamp = defer_stamp if compare else stamp
    hd = cached_hd[1] if cached_hd and cached_hd[0] == cache_stamp else None
    if hd and not (compare and match_local):
        thumb = thumbnail_from_hd(hd)
        if thumb:
            return ("write", expected_choice, None, cache_stamp, {"thumb": thumb})
        hd = None
    if hd:
        try:
            with _decodes:
                ref = decode(hd)
        except IMAGE_ERRORS:
            hd = None
    if not hd:
        if not work.cover_url:
            return ("missing", None, None, None, None)
        if download is _DEFAULT_DOWNLOAD:
            ref = _download_managed(work.cover_url, proxy, cancel_event, pacer=pacer, handler=handler)
        else:
            ref = download(work.cover_url, proxy, cancel_event)

    with _decodes:
        if compare and not match_local:
            images = {"hd": encode(ref, "hd"), "thumb": encode(ref, "thumb")}
            return ("write", expected_choice, None, defer_stamp, images)
        if compare:
            match = best_match(work, ref, cancel_event)
            if match:
                source, name = match
                path = media.checked(source, name, EXTENSIONS)
                mark = json.dumps([stamp, signature(path)])
                local = read_image(path)
                return ("write", expected_choice, ("auto", source, name, mark), mark, {"thumb": encode(local, "thumb")})
            images = {"hd": hd or encode(ref, "hd"), "thumb": encode(ref, "thumb")}
            return ("write", expected_choice, ("auto", "", "", stamp), stamp, images)
        images = {"hd": encode(ref, "hd"), "thumb": encode(ref, "thumb")}
        return ("write", expected_choice, None, stamp, images)


def fill(
    path,
    reporter,
    proxy,
    *,
    workers=DEFAULT_FILL_WORKERS,
    match_local=False,
    rate_limit=DEFAULT_COVER_RATE_LIMIT,
):
    with Store(path) as store:
        # Filling gaps must not promote every old thumbnail in the LRU.
        with cache(store) as db:
            if not match_local:
                present = {r[0] for r in db.execute("SELECT rj FROM images WHERE kind='thumb'")}
            else:
                present = {
                    r[0]
                    for r in db.execute(
                        "SELECT rj FROM images WHERE kind='thumb' AND stamp NOT LIKE ?",
                        (DEFER_PREFIX + "%",),
                    )
                }
        targets = {
            rj: Work(rj, cover_url=url)
            for rj, url in store.conn.execute("SELECT rj, cover_url FROM works ORDER BY rj")
            if rj not in present
        }
        total = len(targets)
        reporter.update(total=total, completed=0, stage_code="covers.fill", message_code="covers.filling")
        if total == 0 or reporter.is_cancelled():
            if reporter.is_cancelled() and hasattr(reporter, "finish_cancelled"):
                reporter.finish_cancelled(message_params={"completed": 0, "total": total})
            return

        with cache(store) as db:
            hd_rjs = {r[0] for r in db.execute("SELECT rj FROM images WHERE kind='hd'") if r[0] in targets}
        for rj, source in store.conn.execute("SELECT rj, path FROM work_paths ORDER BY rj, path"):
            if rj in targets:
                targets[rj].local_paths.append(source)
        choices = {
            row["rj"]: dict(row)
            for row in store.conn.execute("SELECT rj,mode,source,name,stamp FROM cover_choices")
            if row["rj"] in targets
        }

        def on_cooldown(wait_sec, _reason):
            if not reporter.is_cancelled():
                reporter.update(
                    message=f"触发官网限流，等待 {max(1, round(wait_sec))} 秒后继续",
                    message_code="job.message.rate_limited",
                    message_params={"seconds": max(1, round(wait_sec))},
                )

        pacer = RequestPacer(rate_limit=rate_limit, jitter=DEFAULT_COVER_JITTER, on_cooldown=on_cooldown)
        job_handler = KeepAliveHTTPSHandler()
        max_workers = max(1, min(workers, total))
        max_in_flight = max_workers * 2
        work_iter = iter(targets.values())
        in_flight: dict[concurrent.futures.Future, str] = {}
        completed = 0
        failed = 0
        writes = 0
        rate_limited = False

        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
                while True:
                    while len(in_flight) < max_in_flight and not reporter.is_cancelled() and not pacer.tripped:
                        try:
                            work = next(work_iter)
                        except StopIteration:
                            break
                        choice = choices.get(work.rj)
                        imported_blob = None
                        cached_hd = None
                        if choice and choice["mode"] == "import":
                            row = store.conn.execute(
                                "SELECT imported FROM cover_choices WHERE rj=?", (work.rj,)
                            ).fetchone()
                            imported_blob = row[0] if row else None
                        elif work.rj in hd_rjs and (not choice or choice["mode"] != "local"):
                            with cache(store) as db:
                                row = db.execute(
                                    "SELECT stamp,data FROM images WHERE rj=? AND kind='hd'",
                                    (work.rj,),
                                ).fetchone()
                                if row:
                                    cached_hd = (row[0], row[1])
                        fut = pool.submit(
                            _prepare_fill_item,
                            work,
                            choice,
                            imported_blob,
                            cached_hd,
                            proxy,
                            reporter.cancel_event,
                            match_local=match_local,
                            pacer=pacer,
                            handler=job_handler,
                        )
                        in_flight[fut] = work.rj

                    if not in_flight:
                        break

                    done, _ = concurrent.futures.wait(
                        in_flight,
                        return_when=concurrent.futures.FIRST_COMPLETED,
                    )
                    for fut in done:
                        rj = in_flight.pop(fut)
                        try:
                            kind_res, expected_choice, new_binding, stamp, images = fut.result()
                        except JobCancelledError:
                            continue
                        except RateLimitCircuitOpen:
                            rate_limited = True
                            continue
                        except (RuntimeError, *IMAGE_ERRORS):
                            failed += 1
                            completed += 1
                            if not reporter.is_cancelled():
                                reporter.update(
                                    completed=completed,
                                    current_rj=rj,
                                    message_code="covers.progress",
                                    message_params={"failed": failed},
                                )
                            continue

                        if kind_res == "missing":
                            failed += 1
                        else:
                            with _locks[hash(rj) % len(_locks)]:
                                live = selected(store, rj)
                                live_tuple = (
                                    (live["mode"], live["source"], live["name"], live["stamp"])
                                    if live
                                    else None
                                )
                                if live_tuple == expected_choice:
                                    if new_binding is not None:
                                        b_mode, b_source, b_name, b_stamp = new_binding
                                        with store.conn:
                                            store.conn.execute(
                                                "INSERT OR REPLACE INTO cover_choices VALUES(?,?,?,?,?,?)",
                                                (rj, b_mode, b_source, b_name, None, b_stamp),
                                            )
                                    writes += 1
                                    _save_images(
                                        store,
                                        rj,
                                        stamp,
                                        images,
                                        do_trim=(writes % FILL_TRIM_INTERVAL == 0),
                                    )
                        completed += 1
                        if not reporter.is_cancelled():
                            reporter.update(
                                completed=completed,
                                current_rj=rj,
                                message_code="covers.progress",
                                message_params={"failed": failed},
                            )
        finally:
            job_handler.close_all()
            if writes and writes % FILL_TRIM_INTERVAL != 0:
                with cache(store) as db:
                    trim(db, capacity(store) * 1024**2)

        if reporter.is_cancelled():
            if hasattr(reporter, "finish_cancelled"):
                reporter.finish_cancelled(message_params={"completed": completed, "total": total})
            return
        if rate_limited or pacer.tripped:
            reporter.finish_partial(
                message="封面请求受限",
                message_code="covers.rate",
                last_error=pacer.trip_reason,
            )
            return
        if failed:
            reporter.finish_partial(
                message="部分封面不可用",
                message_code="covers.partial",
                message_params={"failed": failed},
            )
