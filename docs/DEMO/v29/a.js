(() => {
  window.variants.a = ({dock, act}) => {
    const bar = document.createElement("section");
    bar.className = "a-dock";
    bar.setAttribute("aria-label", "停靠播放器");
    const icon = path => `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
    bar.innerHTML = `
      <style>
        .a-dock {container-type:inline-size;position:relative;background:var(--ink);color:var(--surface)}
        .a-dock .a-grip {position:absolute;inset:0 0 auto;height:13px;cursor:ns-resize;touch-action:none;display:grid;place-items:center;user-select:none}
        .a-dock .a-grip::before {content:"";width:48px;height:3px;background:var(--rule-strong)}
        .a-dock .a-grip:is(:hover,:focus-visible,.dragging)::before {background:var(--primary)}
        .a-dock .a-row {display:grid;grid-template-columns:1fr minmax(0,2.6fr) 1fr;align-items:center;gap:8px;padding:14px 16px 10px;min-height:var(--height,86px)}
        .a-dock .a-left,.a-dock .a-right {display:flex;align-items:center;min-width:0;gap:3px}
        .a-dock .a-right {justify-content:flex-end}
        .a-dock button {display:grid;place-items:center;flex:none;width:32px;height:36px;font:bold 14px var(--font-ui);border-radius:2px}
        .a-dock button:hover {background:var(--surface-inverse-control-hover)}
        .a-dock button:active {background:var(--surface-inverse-control)}
        .a-dock button:disabled {opacity:.4;cursor:default}
        .a-dock .a-row {cursor:pointer}
        .a-dock [data-do=expand] {color:var(--rule)}
        .a-dock .a-row:is(:hover:not(:has(button:not([data-do=expand]):hover)),:has([data-do=expand]:focus-visible)) {
          background:var(--surface-inverse-control-active);
        }
        .a-dock .a-row:is(:hover:not(:has(button:not([data-do=expand]):hover)),:has([data-do=expand]:focus-visible)) [data-do=expand] svg {
          color:var(--primary);transform:translate(2px,-2px)
        }
        @media(prefers-reduced-motion:no-preference){
          .a-dock .a-row,.a-dock [data-do=expand] svg {transition:background-color 160ms var(--ease-snap),color 160ms var(--ease-snap),transform 160ms var(--ease-snap)}
        }
        .a-dock button[data-do=toggle] {width:38px;height:38px;margin-right:9px;color:var(--ink);background:var(--primary)}
        .a-dock button[data-do=toggle]:hover {background:var(--surface)}
        .a-dock button[data-do=toggle]:active {background:var(--primary-press)}
        .a-dock .a-id {min-width:0}
        .a-dock .a-id b {display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px}
        .a-dock time {font:12px var(--font-mono);color:var(--rule)}
        .a-dock .a-lines {text-align:center;font:bold var(--size,18px)/1.38 var(--font-text);overflow-wrap:anywhere}
        .a-dock .a-main {color:var(--primary)}
        .a-dock .a-sub {font-size:max(14px,.8em);font-weight:500}
        .a-dock .a-sub:empty {display:none}
        .a-dock [data-do=mode] {font-size:12px;color:var(--primary);margin-right:5px}
        .a-dock .a-seek {position:absolute;bottom:0;left:0;margin:0;width:100%;height:12px;padding:0;appearance:none;background:linear-gradient(to right,var(--primary) var(--p),var(--rule-strong) var(--p)) bottom/100% 3px no-repeat;cursor:pointer}
        .a-dock .a-seek::-webkit-slider-thumb {appearance:none;width:8px;height:10px;background:transparent}
        .a-dock .a-seek:is(:hover,:focus-visible)::-webkit-slider-thumb {background:var(--primary)}
        .a-dock .a-seek::-moz-range-thumb {background:var(--primary);border:none;width:6px;height:10px;border-radius:0}
        .a-dock.minimal .a-row {min-height:var(--height,66px)}
        .a-dock.minimal .a-main {font-size:15px;color:var(--surface)}
        .a-dock.minimal .a-size {display:none}
        @media(prefers-reduced-motion:no-preference){.a-dock button {transition:background 160ms var(--ease-snap)}}
        @container (max-width:860px){
          .a-dock .a-row {grid-template-columns:120px minmax(0,1fr) auto;padding-inline:10px}
          .a-dock .a-total {display:none}
          .a-dock button {width:28px}
        }
        @container (max-width:650px){
          .a-dock .a-row {grid-template-columns:minmax(0,1fr) auto;gap:4px;padding:14px 9px 10px}
          .a-dock .a-lines {grid-row:1;grid-column:1/-1}
          .a-dock button[data-do=toggle] {margin-right:4px;width:32px;height:32px}
          .a-dock .a-id b {display:none}
        }
        @container (max-width:260px){.a-dock .a-id{display:none}}
      </style>
      <div class="a-grip" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="字幕栏高度" title="拖动或用方向键调整高度，双击复原"></div>
      <div class="a-row">
        <div class="a-left">
          <button data-do="toggle"></button>
          <div class="a-id"><b></b><time><span></span><span class="a-total"></span></time></div>
        </div>
        <div class="a-lines"><div class="a-main"></div><div class="a-sub"></div></div>
        <div class="a-right">
          <button class="a-size" data-do="smaller" title="缩小字幕" aria-label="缩小字幕">A−</button>
          <button class="a-size" data-do="bigger" title="放大字幕" aria-label="放大字幕">A+</button>
          <button data-do="mode"></button>
          <button data-do="expand" title="展开播放器" aria-label="展开播放器">${icon("M5 4h11v11h-2V7.4l-9 9L3.6 15l9-9H5z")}</button>
          <button data-do="stop" title="停止并关闭" aria-label="停止并关闭">${icon("M4 5.4 5.4 4 10 8.6 14.6 4 16 5.4 11.4 10 16 14.6 14.6 16 10 11.4 5.4 16 4 14.6 8.6 10z")}</button>
        </div>
      </div>
      <input class="a-seek" type="range" min="0" step="0.1" aria-label="播放进度">
    `;
    dock.append(bar);
    const find = selector => bar.querySelector(selector);
    const grip = find(".a-grip"), seek = find(".a-seek");
    const play = find("[data-do=toggle]"), mode = find("[data-do=mode]");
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
      grip.setAttribute("aria-valuemax", Math.max(240, bar.offsetHeight));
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

    const stamp = time => [Math.floor(time / 60), Math.floor(time % 60)].map(x => String(x).padStart(2, "0")).join(":");
    const update = (selector, value) => {
      const el = find(selector);
      if (el.textContent !== value) el.textContent = value;
    };
    return s => {
      const label = s.playing ? "暂停" : "继续播放";
      if (play.title !== label) {
        play.title = label;
        play.setAttribute("aria-label", label);
        play.innerHTML = icon(s.playing ? "M4 3h4v14H4zM12 3h4v14h-4z" : "M5 2v16l12-8z");
      }
      const caption = {dual:"双语", zh:"中", ja:"日", off:"关"}[s.mode];
      update("[data-do=mode]", caption);
      mode.title = "切换字幕 · " + caption;
      mode.setAttribute("aria-label", mode.title);
      find("[data-do=smaller]").disabled = s.size <= 14;
      find("[data-do=bigger]").disabled = s.size >= 26;
      update(".a-id b", s.track);
      find(".a-id").title = s.title + " / " + s.track;
      update("time span", stamp(s.time));
      update(".a-total", " / " + stamp(s.duration));
      bar.classList.toggle("minimal", s.mode === "off");
      bar.style.setProperty("--size", s.size + "px");
      update(".a-main", s.ja || s.zh || (s.mode === "off" ? s.title : ""));
      update(".a-sub", s.ja && s.zh ? s.zh : "");
      seek.max = s.duration;
      seek.value = s.time;
      seek.style.setProperty("--p", (s.duration ? s.time / s.duration * 100 : 0) + "%");
    };
  };
})();
