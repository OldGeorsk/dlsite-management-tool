"""Private local listening history. One cumulative checkpoint per play and hour."""
import time
from datetime import datetime, timedelta
from uuid import UUID

from . import media
from .stats import split_circles, split_tags, split_voice_actors


def init_schema(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS listening_settings (
        id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL, revision INTEGER NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS listening (
        play TEXT NOT NULL, bucket INTEGER NOT NULL, session_id TEXT NOT NULL,
        rj TEXT NOT NULL, track TEXT NOT NULL, started INTEGER NOT NULL,
        ended INTEGER NOT NULL, elapsed INTEGER NOT NULL, first INTEGER NOT NULL,
        PRIMARY KEY(play, bucket)
    )""")
    conn.execute("CREATE INDEX IF NOT EXISTS listening_end ON listening(ended)")


def settings(conn):
    row = conn.execute("SELECT enabled, revision FROM listening_settings WHERE id=1").fetchone()
    return {"enabled": bool(row[0]) if row else True, "revision": row[1] if row else 0}


def overview(store):
    # Avoid loading local paths (and one path query per work) for the dashboard.
    catalog = store.conn.execute("""
        SELECT rj,official_title,local_title,release_date,voice_actors,circle,
               tags,rating_average,fetch_status FROM works ORDER BY rj
    """)
    works = [{
        "rj": w["rj"], "name": w["official_title"] or w["local_title"] or w["rj"],
        "title": bool(w["official_title"].strip()), "date": w["release_date"],
        "va": split_voice_actors(w["voice_actors"]), "circle": split_circles(w["circle"]),
        "tags": split_tags(w["tags"]), "rating": w["rating_average"], "status": w["fetch_status"],
    } for w in catalog]
    cutoff = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=29)
    rows = store.conn.execute("""
        SELECT play,session_id,rj,track,started,elapsed,first,
            (SELECT min(first) FROM listening s WHERE s.play=l.session_id) AS session_start
        FROM listening l WHERE ended>? ORDER BY started, bucket
    """, (int(cutoff.timestamp()*1000),))
    return {**settings(store.conn), "works": works, "history": [dict(row) for row in rows]}


def request(store, body, token):
    conn = store.conn
    action = body.get("action")
    if action == "overview":
        return overview(store)
    with conn:
        # Serialize settings changes and late checkpoints across tabs.
        conn.execute("BEGIN IMMEDIATE")
        state = settings(conn)
        if body.get("revision") != state["revision"]:
            return {**state, "stale": True}
        if action in ("enable", "disable", "clear"):
            if action == "clear":
                conn.execute("DELETE FROM listening")
            enabled = state["enabled"] if action == "clear" else action == "enable"
            conn.execute("INSERT OR REPLACE INTO listening_settings VALUES(1, ?, ?)",
                         (enabled, state["revision"] + 1))
            return settings(conn)
        if action != "checkpoint":
            raise ValueError
        if state["enabled"]:
            checkpoint(conn, body, token)
        return state


def checkpoint(conn, body, token):
    rj, track = media.play_identity(body.get("ticket"), token)
    play = str(UUID(str(body.get("play"))))
    start, end, elapsed = (body.get(k) for k in ("started", "ended", "elapsed"))
    if any(type(x) is not int for x in (start, end, elapsed)):
        raise ValueError
    now = int(time.time()*1000)
    if not (now-86400000 <= start <= end <= now+5000 and 0 < elapsed <= end-start+1000):
        raise ValueError
    first = body.get("first")
    if type(first) is not int or not 0 < first <= start:
        raise ValueError
    local = datetime.fromtimestamp(start / 1000)
    bucket = int(local.replace(minute=0, second=0, microsecond=0).timestamp())
    prior = conn.execute("SELECT session_id,rj,track FROM listening WHERE play=? LIMIT 1",
                         (play,)).fetchone()
    if prior and (prior["rj"], prior["track"]) != (rj, track):
        raise ValueError
    last = conn.execute("SELECT session_id,rj,ended FROM listening ORDER BY ended DESC LIMIT 1").fetchone()
    session_id = play
    if prior:
        session_id = prior["session_id"]
    elif last and last["rj"] == rj and first-last["ended"] < 1800000:
        session_id = last["session_id"]
    conn.execute("""
        INSERT INTO listening VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(play,bucket) DO UPDATE SET
            ended=max(ended,excluded.ended), elapsed=max(elapsed,excluded.elapsed)
    """, (play, bucket, session_id, rj, track, start, end, elapsed, first))
