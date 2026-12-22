function createPlayerDock(act, tr, stamp) {
  const bar = document.createElement("section");
  bar.className = "a-dock";
  const icon = path => `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
  bar.innerHTML = `
    <div class="a-grip" role="separator" tabindex="0" aria-orientation="horizontal"></div>
    <div class="a-row">
      <div class="a-left">
        <button data-do="toggle"></button>
        <div class="a-id"><b></b><time><span></span><span class="a-total"></span></time></div>
      </div>
      <div class="a-lines"><div class="a-main"></div><div class="a-sub"></div></div>
      <div class="a-right">
        <button class="a-size" data-do="smaller">A−</button>
        <button class="a-size" data-do="bigger">A+</button>
        <button data-do="mode"></button>
        <button data-do="expand">${icon("M5 4h11v11h-2V7.4l-9 9L3.6 15l9-9H5z")}</button>
        <button data-do="stop">${icon("M4 5.4 5.4 4 10 8.6 14.6 4 16 5.4 11.4 10 16 14.6 14.6 16 10 11.4 5.4 16 4 14.6 8.6 10z")}</button>
      </div>
    </div>
    <input class="a-seek" type="range" min="0" step="0.1">
  `;
  bar.hidden = true;
  const footer = document.querySelector(".works-footer");
  const folders = document.querySelector("#folderPane");
  // An open modal makes everything outside it inert.
  function place() {
    if (el.details.matches(":modal")) el.details.append(bar);
    else if (!folders.hidden) folders.after(bar);
    else footer.before(bar);
  }
  place();
  const placement = new MutationObserver(place);
  placement.observe(el.details, {attributes:true, attributeFilter:["open"]});
  placement.observe(folders, {attributes:true, attributeFilter:["hidden"]});
  const find = selector => bar.querySelector(selector);
  const grip = find(".a-grip"), seek = find(".a-seek");
  const play = find("[data-do=toggle]"), mode = find("[data-do=mode]");
  const expand = find("[data-do=expand]");
  function localize() {
    bar.setAttribute("aria-label", tr("停靠播放器","Docked player"));
    grip.setAttribute("aria-label", tr("字幕栏高度","Subtitle bar height"));
    grip.title = tr("拖动或用方向键调整高度，双击复原","Drag or use arrows to resize. Double-click to reset");
    seek.setAttribute("aria-label", tr("播放进度","Seek"));
    for (const [name, label] of Object.entries({
      smaller:tr("缩小字幕","Smaller subtitles"), bigger:tr("放大字幕","Larger subtitles"),
      expand:tr("展开播放器","Expand player"), stop:tr("停止并关闭","Stop and close")
    })) {
      const button = find("[data-do=" + name + "]");
      button.title = label;
      button.setAttribute("aria-label", label);
    }
  }
  localize();
  window.addEventListener("localechange", () => {
    localize();
    act("refresh");
  });
  bar.querySelectorAll("[data-do]").forEach(button => {
    button.onclick = () => act(button.dataset.do);
  });
  seek.oninput = () => act("seek", seek.valueAsNumber);

  // A drag can finish on blank space after starting over a control or text.
  const row = find(".a-row");
  let start;
  row.onpointerdown = e => {
    start = e.button === 0 && !e.target.closest("button") ? e : null;
  };
  row.onpointermove = e => {
    if (start && Math.hypot(e.clientX-start.clientX, e.clientY-start.clientY) > 5) start = null;
  };
  row.onpointercancel = () => start = null;
  row.onclick = e => {
    const tap = start;
    start = null;
    if (!tap || e.target.closest("button") || !window.getSelection().isCollapsed) return;
    act("expand");
  };

  const resize = height => {
    const limit = Math.max(120, Math.min(240, innerHeight * .35));
    const value = Math.max(56, Math.min(limit, Math.round(height)));
    bar.style.setProperty("--height", value + "px");
  };
  new ResizeObserver(() => {
    grip.setAttribute("aria-valuenow", Math.round(bar.offsetHeight));
    grip.setAttribute("aria-valuemax", Math.max(bar.offsetHeight, Math.min(240, innerHeight * .35)));
  }).observe(bar);
  let origin;
  grip.onpointerdown = e => {
    if (e.button !== 0) return;
    grip.setPointerCapture(e.pointerId);
    origin = bar.offsetHeight + e.clientY;
    grip.classList.add("dragging");
  };
  grip.onpointermove = e => {
    if (grip.hasPointerCapture(e.pointerId)) resize(origin - e.clientY);
  };
  grip.onlostpointercapture = () => grip.classList.remove("dragging");
  grip.ondblclick = () => bar.style.removeProperty("--height");
  grip.onkeydown = e => {
    if (!["ArrowUp", "ArrowDown", "Home"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Home") grip.ondblclick();
    else resize(bar.offsetHeight + (e.key === "ArrowUp" ? 10 : -10));
  };

  const update = (selector, value) => {
    const item = find(selector);
    if (item.textContent === value) return false;
    item.textContent = value;
    return true;
  };
  let size = 18;
  function adjust(delta) {
    size = Math.min(26, Math.max(14, size + delta));
    find("[data-do=smaller]").disabled = size <= 14;
    find("[data-do=bigger]").disabled = size >= 26;
    bar.style.setProperty("--size", size + "px");
  }
  adjust(0);
  function draw(audio, title, track, line, modeName, hasCues, message) {
    const label = audio.paused ? tr("继续播放","Resume") : tr("暂停","Pause");
    if (play.title !== label) {
      play.title = label;
      play.setAttribute("aria-label", label);
      play.innerHTML = icon(audio.paused ? "M5 2v16l12-8z" : "M4 3h4v14H4zM12 3h4v14h-4z");
    }
    update("[data-do=mode]", modeName);
    mode.title = tr("切换字幕","Switch subtitles") + " · " + modeName;
    mode.setAttribute("aria-label", mode.title);
    update(".a-id b", track);
    find(".a-id").title = title + " / " + track;
    update("time span", stamp(audio.currentTime));
    update(".a-total", " / " + stamp(audio.duration));
    bar.classList.toggle("minimal", !hasCues);
    if (update(".a-main", hasCues ? line?.firstElementChild?.textContent || "" : message || track)) find(".a-lines").scrollTop = 0;
    update(".a-sub", line?.children[1]?.textContent || "");
    seek.max = audio.duration;
    seek.value = audio.currentTime;
    seek.style.setProperty("--p", (audio.currentTime / (audio.duration || 1) * 100) + "%");
  }
  return {bar, expand, adjust, draw};
}
