(() => {
  const modal = document.querySelector("#player");
  const trigger = document.querySelector("#openPlayer");
  const $ = id => modal.querySelector("#" + id);
  const tr = (zh, en) => I18n.locale === "en" ? en : zh;
  const api = body => sensitivePost("/api/player", body);
  const glyph = path => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="${path}"/></svg>`;
  const playIcon = glyph("M6 3v18l14-9z");
  const pauseIcon = glyph("M5 4h5v16H5zM14 4h5v16h-5z");
  const stamp = t => [Math.floor(t / 60), Math.floor(t % 60)].map(n => String(n).padStart(2,"0")).join(":");
  const node = (tag, text) => {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  };

  function tree(container, paths, select, openDir = null) {
    const dirs = new Map([["", container]]);
    for (const path of paths) {
      const parts = path.split("/");
      const name = parts.pop();
      let parent = container, dir = "";
      for (const part of parts) {
        dir = dir ? dir + "/" + part : part;
        if (!dirs.has(dir)) {
          const folder = document.createElement("details");
          folder.open = openDir === null || (openDir + "/").startsWith(dir + "/");
          folder.append(node("summary", part));
          parent.append(folder);
          dirs.set(dir, folder);
        }
        parent = dirs.get(dir);
      }
      const button = node("button", name);
      button.className = "track";
      button.title = path;
      button.onclick = () => select(path, button);
      parent.append(button);
    }
    if (openDir !== null) (dirs.get(openDir) || container).querySelector("button")?.focus();
  }

  trigger.onclick = async () => {
    const work = state.detailWork;
    const audio = new Audio();
    const browse = tr("文件浏览","Files"), immersive = tr("沉浸聆听","Immersive");
    const choose = tr("选择字幕文件…","Choose subtitles…"), off = tr("关闭字幕","Subtitles off");
    const auto = tr("自动匹配","Auto"), dual = tr("双语字幕","Bilingual");
    const invalid = tr("无法读取字幕或没有有效时间戳","Unreadable subtitles or no valid timestamps");
    const unavailable = tr("音频不可用或浏览器无法解码，请换轨","Audio unavailable or unsupported. Choose another track.");
    const prompt = tr("请选择音轨","Select a track");
    modal.className = "c";
    modal.setAttribute("aria-label", tr("音声播放器","Audio player"));
    modal.innerHTML = `
      <header><b>AUDIO / 27</b><span id="viewName"></span>
        <button id="exitPlayer" autofocus aria-label="${tr("关闭播放器","Close player")}">${glyph("M5 6l1-1 6 6 6-6 1 1-6 6 6 6-1 1-6-6-6 6-1-1 6-6z")}</button></header>
      <div class="stage">
        <div class="album"><button id="cover">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10V3h7M14 3h7v7M3 14v7h7M14 21h7v-7"/></svg>
          <i>${glyph("M9 5l12-3v14a4 3 0 1 1-2-2.6V7L11 9v10a4 3 0 1 1-2-2.6z")}</i>
          <span>${glyph("M3 12l8-8 1.5 1.5L7 11h14v2H7l5.5 5.5L11 20z")}${browse}</span></button><h2 id="albumTitle"></h2><small id="credits"></small></div>
        <div class="tracks" id="tracks"></div>
        <div class="reading"><div class="lyrics" id="lyrics"></div>
          <button id="follow" hidden>${tr("回到当前","Back to current")}</button>
        </div>
      </div>
      <footer>
        <section><b id="current"></b><small id="notice" role="status"></small>
          <button id="swap" hidden aria-label="${tr("互换双语顺序","Swap languages")}">${glyph("M7 2l6 6h-5v12H6V8H1zM17 22l-6-6h5V4h2v12h5z")}</button>
          <select id="subs" disabled aria-label="${tr("字幕","Subtitles")}"></select></section>
        <section><time id="elapsed">00:00</time><input type="range" id="seek" disabled value="0" step=".01" aria-label="${tr("播放进度","Seek")}"><time id="duration">--:--</time></section>
        <section><select id="speed" aria-label="${tr("倍速","Speed")}"><option>1×</option><option>0.75×</option><option>1.25×</option><option>1.5×</option><option>2×</option></select>
          <div><button id="prev" aria-label="${tr("上一轨","Previous track")}">${glyph("M4 4h2v16H4zM20 4v16L7 12z")}</button><button id="back">−10s</button>
          <button id="play" aria-label="${tr("播放或暂停","Play or pause")}">${playIcon}</button>
          <button id="forward">+10s</button><button id="next" aria-label="${tr("下一轨","Next track")}">${glyph("M18 4h2v16h-2zM4 4v16l13-8z")}</button></div>
          <label>${tr("音量","Volume")} <input type="range" id="volume" value="35"></label></section>
      </footer>`;
    const cover = $("cover"), panel = $("lyrics"), menu = $("subs"), tracks = $("tracks");
    const all = [];
    let current, binding, rows = [], reversed = false, scroll = 0, revision = 0;
    const notice = text => $("notice").textContent = text;
    const valid = () => modal.open && modal.contains(panel);
    const request = (action, sub = "") => api({action, rj: work.rj, source: current.source, track: current.path, sub});
    $("albumTitle").textContent = workTitle(work);
    $("credits").textContent = [work.circle, work.rj].filter(Boolean).join(" / ");
    $("current").textContent = prompt;
    $("viewName").textContent = browse;
    cover.setAttribute("aria-label", immersive);
    const url = webUrl(work.cover_url);
    if (url) {
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      img.onerror = () => img.remove();
      img.src = url;
      cover.prepend(img);
    }
    cover.onclick = () => {
      const expand = modal.className === "c";
      if (expand) scroll = tracks.scrollTop;
      modal.className = expand ? "a" : "c";
      if (!expand) tracks.scrollTop = scroll;
      $("viewName").textContent = expand ? immersive : browse;
      cover.setAttribute("aria-label", expand ? browse : immersive);
      sync(true);
    };
    modal.oncancel = event => event.preventDefault();
    modal.onkeydown = event => {
      event.stopPropagation();
      if (event.key === "Escape") event.preventDefault();
    };
    $("exitPlayer").onclick = () => {
      revision++;
      observer.disconnect();
      clearLines();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      modal.close();
      trigger.focus({preventScroll: true});
    };

    function options(value) {
      menu.replaceChildren(new Option(binding ? tr("已绑定字幕","Bound subtitles") : auto, "default"));
      if (rows.some(r => r.ja || r.zh)) {
        for (const [key, label] of [["dual",dual],["ja","日本語"],["zh","中文"]]) menu.add(new Option(label,key));
      }
      menu.add(new Option(choose,"pick"));
      if (binding) menu.add(new Option(tr("解除绑定并自动匹配","Unbind and match"),"unbind"));
      menu.add(new Option(off,"off"));
      menu.value = value;
      $("swap").hidden = value !== "dual";
      $("swap").title = $("swap").ariaLabel;
      menu.title = binding || menu.selectedOptions[0]?.textContent || "";
    }

    const follow = $("follow");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let cues = [], focus = -1, active = -1, motion, clock;
    function center(animate) {
      cancelAnimationFrame(motion);
      const line = panel.children[focus];
      if (!line || !follow.hidden) return;
      const from = panel.scrollTop;
      const delta = line.offsetTop + (line.offsetHeight - panel.clientHeight) / 2 - from;
      if (!animate || reduced.matches || Math.abs(delta) > panel.clientHeight) {
        panel.scrollTop = from + delta;
        return;
      }
      const start = performance.now();
      function frame(now) {
        const fraction = Math.max(0, Math.min(1, (now - start) / 240));
        panel.scrollTop = from + delta * (1 - (1 - fraction) ** 3);
        if (fraction < 1) motion = requestAnimationFrame(frame);
      }
      motion = requestAnimationFrame(frame);
    }
    function layout() {
      if (!cues.length) return;
      // Reserve enough scroll space to center even the first and last cues.
      const inset = line => Math.max(0, (panel.clientHeight - line.offsetHeight) / 2) + "px";
      panel.style.paddingTop = inset(panel.firstElementChild);
      panel.style.paddingBottom = inset(panel.lastElementChild);
      center(false);
    }
    const observer = new ResizeObserver(layout);
    observer.observe(panel, {box:"border-box"});

    function startBrowsing() {
      if (!cues.length) return;
      cancelAnimationFrame(motion);
      follow.hidden = false;
      panel.classList.add("free");
    }
    function resume() {
      follow.hidden = true;
      panel.classList.remove("free");
    }
    panel.addEventListener("wheel", startBrowsing, {passive:true});
    panel.addEventListener("touchmove", startBrowsing, {passive:true});
    panel.onpointerdown = e => { if (e.target === panel) startBrowsing(); };
    panel.onkeydown = e => {
      if (["ArrowUp","ArrowDown","PageUp","PageDown","Home","End","Tab"].includes(e.key)) startBrowsing();
    };
    follow.onclick = () => {
      resume();
      center(true);
      panel.children[focus]?.focus({preventScroll:true});
    };
    function clearLines() {
      cancelAnimationFrame(motion);
      cancelAnimationFrame(clock);
      resume();
      focus = active = -1;
      cues = [];
      panel.style.paddingTop = panel.style.paddingBottom = "";
      panel.classList.remove("timed");
      panel.replaceChildren();
      panel.scrollTop = 0;
    }
    function sync(force = false, animate = !force) {
      if (!valid()) return;
      const t = audio.currentTime;
      $("seek").value = t;
      $("elapsed").textContent = stamp(t);
      syncCue(t, force, animate);
    }
    function syncCue(t, force = false, animate = true) {
      if (!cues.length) return;
      let lo = 0, hi = cues.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].start <= t) lo = mid + 1;
        else hi = mid;
      }
      const next = Math.max(0, lo - 1);
      const playing = lo && t < cues[next].end ? next : -1;
      if (!force && focus === next && active === playing) return;
      const previous = focus;
      focus = next;
      active = playing;
      const indices = new Set();
      for (let d = -2; d <= 2; d++) {
        indices.add(previous + d);
        indices.add(focus + d);
      }
      for (const i of indices) {
        const line = panel.children[i];
        if (!line) continue;
        const level = ["center","near1","near2"][Math.abs(i - focus)] || "";
        line.className = "line " + level + (i === active ? " active" : "");
      }
      if (force || previous !== focus) center(animate);
    }
    function tick() {
      cancelAnimationFrame(clock);
      if (audio.paused || !valid() || !cues.length) return;
      syncCue(audio.currentTime);
      clock = requestAnimationFrame(tick);
    }

    function render(value) {
      options(value);
      clearLines();
      if (value === "off") return;
      const order = reversed ? ["zh","ja"] : ["ja","zh"];
      for (const row of rows) {
        const line = node("button","");
        line.className = "line";
        const texts = value === "dual" ? order.map(key => row[key]).filter(Boolean)
          : [value === "default" ? row.text : row[value]].filter(Boolean);
        if (!texts.length) continue;
        cues.push(row);
        texts.forEach((text,i) => line.append(node(i ? "span" : "strong", text)));
        line.onclick = () => jump(row.start, true);
        panel.append(line);
      }
      panel.classList.add("timed");
      layout();
      sync(true);
      tick();
    }

    let retryDuration, pendingSeek;
    function conflict(message, files) {
      panel.append(node("p",message));
      for (const {path,lang} of files) {
        const button = node("button", (lang ? (lang === "ja" ? "日本語 · " : "中文 · ") : "") + path);
        button.className = "track";
        button.onclick = () => load("bind", path);
        panel.append(button);
      }
      const pick = node("button", choose);
      pick.onclick = () => load("pick");
      const close = node("button", off);
      close.onclick = () => load("off");
      panel.append(pick,close);
    }

    async function load(action, path, confirmed = false) {
      retryDuration = null;
      const id = ++revision;
      const live = () => valid() && id === revision;
      const inputs = [];
      const read = async sub => {
        const {text} = await request("read", sub);
        const parsed = Subtitles.parse(sub, text);
        inputs.push({sub, parsed});
        return parsed;
      };
      rows = [];
      clearLines();
      options(action === "off" ? "off" : "default");
      notice("");
      if (action === "off") return;
      if (action === "pick") {
        const dir = current.path.split("/").slice(0,-1).join("/");
        if (!current.subs.length) panel.textContent = tr("此目录来源中没有字幕","No subtitles in this source");
        tree(panel, current.subs, file => load("bind", file), dir);
        const back = node("button",tr("返回","Back"));
        back.onclick = () => load("default");
        panel.prepend(back);
        options("pick");
        return;
      }
      const matches = Subtitles.candidates(current.path, current.subs, current.paths);
      let result;
      try {
        if (action === "unbind") {
          await request("bind");
          if (!live()) return;
          binding = "";
          options("default");
        }
        if (action === "bind") {
          result = Subtitles.single(await read(path));
        } else if (binding) {
          try { result = Subtitles.single(await read(binding)); }
          catch {
            if (!live()) return;
            notice(tr("绑定失效，已回退自动匹配","Binding unavailable. Using auto match."));
          }
        }
        if (!result) {
          if (!matches.length) {
            panel.textContent = tr("未找到同名字幕","No matching subtitles");
            return;
          }
          if (matches.length === 1) result = Subtitles.single(await read(matches[0].path));
          else {
            const ja = matches.find(s => s.lang === "ja"), zh = matches.find(s => s.lang === "zh");
            if (matches.length !== 2 || !ja || !zh)
              return conflict(tr("有多份候选字幕，请选择","Multiple matches. Choose a file."), matches);
            result = Subtitles.pair(...await Promise.all([read(ja.path),read(zh.path)]));
            if (!live()) return;
            if (!result) return conflict(tr("时间轴不一致，请选择一份字幕","Timelines differ. Choose one file."), matches);
          }
        }
        if (!live()) return;
        const suspect = () => inputs.some(input => Subtitles.mismatch(input.parsed, audio.duration));
        if (!confirmed && suspect()) {
          const message = tr("字幕时间与音轨可能不匹配", "Subtitle timing may not match this track");
          conflict(message + "\n" + inputs.map(input => input.sub).join("\n"), []);
          const use = node("button", tr("仍然使用", "Use anyway"));
          use.onclick = () => load(action, path, true);
          panel.querySelector("p").after(use);
          retryDuration = () => {
            if (live() && !suspect()) load(action, path);
          };
          return;
        }
        if (action === "bind") {
          await request("bind", path);
          if (!live()) return;
          binding = path;
        }
        rows = result;
        render(rows.some(r => r.ja || r.zh) ? "dual" : "default");
      } catch (err) {
        if (live()) conflict(invalid, matches);
      }
    }

    menu.onchange = () => {
      const value = menu.value;
      if (["dual","ja","zh"].includes(value)) render(value);
      else load(value);
    };
    $("swap").onclick = () => { reversed = !reversed; render("dual"); };

    function controls(ready) {
      for (const id of ["play","seek","back","forward","subs"]) $(id).disabled = !ready;
      $("prev").disabled = !current || current === all[0];
      $("next").disabled = !current || current === all.at(-1);
    }
    async function select(item) {
      retryDuration = null;
      pendingSeek = null;
      const id = ++revision;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      current?.button.classList.remove("active");
      current = item;
      item.button.classList.add("active");
      rows = [];
      binding = "";
      clearLines();
      options("default");
      controls(false);
      $("current").textContent = $("current").title = item.path.split("/").pop();
      $("duration").textContent = "--:--";
      notice(tr("正在读取…","Loading…"));
      sync();
      try {
        const result = await request("play");
        if (!valid() || id !== revision) return;
        binding = result.binding;
        audio.src = result.url;
        audio.playbackRate = parseFloat($("speed").value);
        await audio.play();
      } catch (err) {
        if (valid() && id === revision && err.name !== "AbortError") notice(unavailable);
      }
    }
    function jump(t, subtitle = false) {
      // A seek to the provisional end can reveal a longer MP3 timeline.
      pendingSeek = subtitle && t > audio.duration && t <= audio.duration + 5 ? t : null;
      audio.currentTime = Math.max(0, Math.min(audio.duration,t));
      resume();
      sync(true, subtitle);
    }
    audio.ondurationchange = () => {
      if (!valid() || !Number.isFinite(audio.duration)) return;
      $("seek").max = audio.duration;
      $("duration").textContent = stamp(audio.duration);
      if (pendingSeek != null && pendingSeek <= audio.duration) {
        if (Math.abs(audio.currentTime - pendingSeek) <= 5) jump(pendingSeek);
        pendingSeek = null;
      }
      retryDuration?.();
      sync();
    };
    audio.onloadedmetadata = () => {
      if (!valid() || !Number.isFinite(audio.duration)) return;
      controls(true);
      audio.ondurationchange();
      load("default");
    };
    audio.onerror = () => { if (valid() && audio.hasAttribute("src")) notice(unavailable); };
    audio.ontimeupdate = () => sync();
    audio.onplay = () => { if (valid()) { $("play").innerHTML = pauseIcon; tick(); } };
    audio.onpause = () => { if (valid()) $("play").innerHTML = playIcon; };
    audio.volume = .35;
    $("volume").oninput = e => audio.volume = e.target.value / 100;
    $("speed").onchange = e => { audio.playbackRate = parseFloat(e.target.value); sync(true); };
    $("seek").oninput = e => jump(Number(e.target.value));
    $("play").onclick = () => audio.paused ? audio.play().catch(() => valid() && notice(unavailable)) : audio.pause();
    $("back").onclick = () => jump(audio.currentTime - 10);
    $("forward").onclick = () => jump(audio.currentTime + 10);
    $("prev").onclick = () => select(all[all.indexOf(current)-1]);
    $("next").onclick = () => select(all[all.indexOf(current)+1]);
    controls(false);
    options("default");
    tracks.textContent = tr("正在读取目录…","Reading folders…");
    modal.showModal();
    try {
      const {sources} = await api({action:"list", rj:work.rj});
      if (!valid()) return;
      tracks.replaceChildren();
      for (const {source, files} of sources) {
        const group = document.createElement("details");
        group.open = true;
        const summary = node("summary", "");
        const parts = source.split(/[\\/]/).filter(Boolean);
        const name = parts.pop();
        summary.append(node("span", parts.join("/") + "/"), node("b",name));
        summary.title = source;
        group.append(summary);
        tracks.append(group);
        const paths = files?.filter(p => /\.(mp3|wav|flac)$/i.test(p)) || [];
        const subs = files?.filter(p => /\.(srt|lrc|vtt)$/i.test(p)) || [];
        if (!paths.length) group.append(node("p", files ? tr("没有支持的音轨","No supported audio") : tr("目录不可用","Folder unavailable")));
        tree(group,paths,path => select(all.find(item => item.source === source && item.path === path)));
        group.querySelectorAll("button").forEach(button => all.push({source, path:button.title, button, subs, paths}));
      }
      if (all.length) panel.textContent = prompt;
    } catch {
      if (valid()) tracks.textContent = tr("无法读取作品目录，请刷新后重试","Cannot read folders. Refresh and try again.");
    }
  };
})();
