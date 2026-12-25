// Measure media progress, not open tabs or byte-range requests.
function trackListening(audio) {
  let grant, play, revision, enabled, pending, previous, pausedAt, startedAt;
  let played, covered, skip, lastSave, warned;
  function hourStart(ms) {
    const local = new Date(ms);
    return ms - ((local.getMinutes()*60 + local.getSeconds())*1000 + local.getMilliseconds());
  }
  const channel = window.BroadcastChannel && new BroadcastChannel("listening-settings");

  function reset() {
    play = crypto.randomUUID();
    pending = new Map();
    played = covered = lastSave = 0;
    startedAt = pausedAt = previous = null;
    skip = audio.currentTime > .05;
  }
  function settings(next) {
    if (next.revision <= revision) return;
    revision = next.revision;
    enabled = next.enabled;
    reset();
    if (grant && !audio.paused) baseline();
  }
  if (channel) channel.onmessage = e => settings(e.data);

  function flush(complete = false) {
    if (!grant || !enabled || (Math.round(played) < 30000 && !complete)) return;
    lastSave = Math.round(played);
    for (const [bucket, part] of pending) {
      if (part.saved === part.elapsed) continue;
      const {started, ended, elapsed} = part;
      part.saved = elapsed;
      const body = {action:"checkpoint", ticket:grant, play, revision, started, ended,
        elapsed:Math.round(elapsed), first:startedAt};
      fetch("/api/listening", {method:"POST", keepalive:true,
        headers:{"Content-Type":"application/json","X-Local-Session":state.localSession},
        body:JSON.stringify(body)
      }).then(response => {
        if (!response.ok) throw Error();
        return response.json();
      }).then(data => {
        if (data.stale) settings(data);
        if (part.saved === elapsed && pending.get(bucket) === part && bucket < hourStart(Date.now()))
          pending.delete(bucket);
      }).catch(() => {
        part.saved = 0;
        if (!warned) toast(I18n.locale === "en" ? "Could not save listening history" : "聆听记录保存失败");
        warned = true;
      });
    }
  }

  function baseline() {
    previous = {wall:Date.now(), media:audio.currentTime, rate:audio.playbackRate};
  }
  function sample() {
    if (!grant || !enabled || !previous || audio.seeking) return;
    const old = previous;
    baseline();
    const delta = previous.media - old.media;
    if (delta <= 0) return;
    const ms = delta * 1000 / old.rate;
    if (ms > previous.wall - old.wall + 350) { skip = true; return; }
    covered += delta;
    played += ms;
    let from = previous.wall - Math.round(ms);
    if (startedAt === null) startedAt = from;
    while (from < previous.wall) {
      const bucket = hourStart(from);
      const end = Math.min(previous.wall, bucket+3600000);
      const part = pending.get(bucket) || {started:from, elapsed:0};
      part.elapsed += end-from;
      part.ended = end;
      pending.set(bucket, part);
      from = end;
    }
    if (Math.round(played)-lastSave >= 10000) flush();
  }
  function pause() {
    sample();
    previous = null;
    pausedAt ??= Date.now();
    flush();
  }
  function detach() {
    pause();
    grant = null;
  }
  function playing() {
    if (pausedAt && Date.now()-pausedAt >= 1800000) reset();
    pausedAt = null;
    baseline();
  }
  function ended() {
    sample();
    flush(!skip && audio.duration < 30 && covered >= audio.duration-.05);
    reset();
    skip = false;
  }
  function seeking() {
    if (played || audio.currentTime > .05) skip = true;
    previous = null;
  }
  const events = {playing, timeupdate:sample, ratechange:sample, pause, waiting:pause,
    seeking, seeked:()=>{if (!audio.paused) playing();}, ended, error:pause};
  for (const [event, fn] of Object.entries(events)) audio.addEventListener(event, fn);
  window.addEventListener("pagehide", pause);
  return {
    attach(result) {
      grant = new URL(result.url, location.href).searchParams.get("id");
      revision = result.listening.revision;
      enabled = result.listening.enabled;
      reset();
    },
    detach,
    stop() {
      detach();
      window.removeEventListener("pagehide", pause);
      channel?.close();
      for (const [event, fn] of Object.entries(events)) audio.removeEventListener(event, fn);
    }
  };
}
