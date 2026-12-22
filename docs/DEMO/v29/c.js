(() => {
  const icon = path => `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="${path}"/></svg>`;
  const pause = icon("M5 4h5v16H5zM14 4h5v16h-5z");
  const play = icon("M6 3v18l14-9z");
  const expand = icon("M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zM5 14h2v3h3v2H5zm12 0h2v5h-5v-2h3z");
  const stop = icon("M6 6h12v12H6z");
  const stamp = t => [Math.floor(t / 60), Math.floor(t % 60)].map(v => String(v).padStart(2, "0")).join(":");
  const modes = {dual: "双语", zh: "中文", ja: "日文", off: "关闭"};
  const button = (action, label, content) =>
    `<button type="button" data-q="${action}" title="${label}" aria-label="${label}">${content}</button>`;

  window.variants.c = ({dock, side, act}) => {
    const style = document.createElement("style");
    style.textContent = `
      .quiet-player {min-width:0;border-top:2px solid var(--ink);padding:10px 0 6px;color:var(--ink)}
      .quiet-player .q-head,.quiet-player .q-controls,.quiet-player .q-time,.quiet-cue .q-tools {
        display:flex;align-items:center;justify-content:space-between;
      }
      .quiet-player .q-head {font:700 11px/1 var(--font-ui)}
      .quiet-player .q-head strong {display:flex;align-items:center;gap:6px}
      .quiet-player .q-head strong:before {content:"";width:6px;height:6px;border:1px solid;background:var(--primary)}
      .quiet-player .q-track,.quiet-player .q-title {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .quiet-player .q-title {margin-top:7px;font-weight:700}
      .quiet-player .q-track {font-size:12px;color:var(--muted)}
      .quiet-player .q-time {font:11px/1.2 var(--font-mono);color:var(--rule-strong);margin-bottom:8px}
      .quiet-player input[type=range] {
        display:block;appearance:none;cursor:pointer;margin:4px 0 0;width:100%;height:18px;
        background:linear-gradient(to right,var(--ink) var(--progress),var(--rule) var(--progress)) center/100% 3px no-repeat;
      }
      .quiet-player input::-webkit-slider-thumb {appearance:none;width:8px;height:12px;background:var(--ink)}
      .quiet-player input::-moz-range-thumb {width:8px;height:12px;background:var(--ink);border-radius:0;border:none}
      .quiet-player button,.quiet-cue button {
        display:grid;place-items:center;min-width:0;width:32px;height:34px;font:700 12px/1 var(--font-ui);border-radius:2px;
      }
      .quiet-player [data-q=mode] {width:auto;height:26px;padding:0 5px;border:1px solid var(--rule-strong);font-size:11px}
      .quiet-player [data-q=toggle] {width:36px;height:36px;background:var(--ink);color:var(--primary)}
      .quiet-player button:hover,.quiet-cue button:hover {color:var(--ink);background:var(--primary)}
      .quiet-cue button:disabled {color:var(--disabled-ink);opacity:.45;cursor:default;background:none}
      .quiet-cue {
        position:relative;display:grid;align-content:center;text-align:center;min-height:var(--height,0px);
        background:var(--surface-quiet);border-top:1px solid var(--rule);padding:14px 12px 10px;overflow-wrap:anywhere;
        font:700 var(--size)/1.4 var(--font-text);
      }
      .quiet-cue .q-sub {font-size:max(13px,.82em);color:var(--rule-strong);font-weight:500}
      .quiet-cue .q-resize {position:absolute;top:-4px;left:0;width:100%;height:16px;cursor:ns-resize;touch-action:none}
      .quiet-cue .q-resize:after {content:"";width:36px;height:3px;background:var(--rule)}
      .quiet-cue .q-resize:hover {background:transparent}
      .quiet-cue .q-resize:hover:after {background:var(--ink)}
      .quiet-cue .q-tools {
        position:absolute;right:6px;bottom:calc(100% - 6px);z-index:3;
        background:var(--surface);border:1px solid var(--rule);font:12px/1 var(--font-mono);
        opacity:0;pointer-events:none;
      }
      .quiet-cue:hover .q-tools,.quiet-cue:focus-within .q-tools {opacity:1;pointer-events:auto}
      @media (prefers-reduced-motion:no-preference) {
        .quiet-cue .q-tools,.quiet-player button,.quiet-cue button {transition:opacity 160ms var(--ease-snap),background-color 160ms var(--ease-snap)}
      }
    `;
    document.head.append(style);
    side.innerHTML = `
      <section class="quiet-player" aria-label="伴随播放">
        <div class="q-head"><strong></strong>${button("mode", "切换字幕", "双语")}</div>
        <div class="q-title"></div><div class="q-track"></div>
        <input type="range" aria-label="播放进度" min="0" step="0.1">
        <div class="q-time"><span></span><span></span></div>
        <div class="q-controls">
          ${button("stop", "停止播放", stop)}
          ${button("back", "后退 10 秒", "−10")}
          ${button("toggle", "暂停", pause)}
          ${button("ahead", "前进 10 秒", "+10")}
          ${button("expand", "展开播放器", expand)}
        </div>
      </section>`;
    dock.innerHTML = `
      <section class="quiet-cue" aria-label="当前字幕">
        <button class="q-resize" type="button" aria-label="调整字幕区高度" title="拖动或按 ↑ ↓ 调整高度，双击还原"></button>
        <div class="q-main"></div><div class="q-sub"></div>
        <div class="q-tools">
          ${button("smaller", "缩小字幕", "A−")}<span></span>${button("bigger", "放大字幕", "A+")}
        </div>
      </section>`;
    const panel = dock.querySelector(".quiet-cue");
    const grip = panel.querySelector(".q-resize");
    const seek = side.querySelector("input");
    const toggle = side.querySelector("[data-q=toggle]");
    for (const root of [side, dock]) {
      root.querySelectorAll("[data-q]").forEach(b => b.onclick = () => {
        const action = b.dataset.q;
        if (action === "back" || action === "ahead") {
          act("seek", Math.max(0, Math.min(+seek.max, +seek.value + (action === "back" ? -10 : 10))));
        } else act(action);
      });
    }
    seek.oninput = () => act("seek", +seek.value);
    const resize = h => panel.style.setProperty("--height", Math.min(Math.max(0,h), 200, innerHeight * .3) + "px");
    grip.onpointerdown = e => {
      const base = panel.offsetHeight + e.clientY;
      grip.setPointerCapture(e.pointerId);
      grip.onpointermove = event => resize(base - event.clientY);
    };
    grip.onlostpointercapture = () => grip.onpointermove = null;
    grip.ondblclick = () => resize(0);
    grip.onkeydown = e => {
      if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      resize(panel.offsetHeight + (e.key === "ArrowUp" ? 10 : -10));
    };
    const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    let playing;
    return s => {
      if (playing !== s.playing) {
        playing = s.playing;
        toggle.innerHTML = playing ? pause : play;
        toggle.title = playing ? "暂停" : "继续播放";
        toggle.setAttribute("aria-label", toggle.title);
        write(side.querySelector("strong"), playing ? "正在播放" : "已暂停");
      }
      for (const key of ["title","track"]) {
        const el = side.querySelector(".q-" + key);
        write(el, s[key]);
        el.title = s[key];
      }
      write(side.querySelector("[data-q=mode]"), "字幕 · " + modes[s.mode]);
      write(side.querySelector(".q-time span"), stamp(s.time));
      write(side.querySelector(".q-time span:last-child"), stamp(s.duration));
      seek.max = s.duration;
      seek.value = s.time;
      seek.style.setProperty("--progress", (100 * s.time / (s.duration || 1)) + "%");
      panel.hidden = s.mode === "off";
      panel.style.setProperty("--size", s.size + "px");
      write(panel.querySelector(".q-main"), s.ja || s.zh || " ");
      write(panel.querySelector(".q-sub"), s.mode === "dual" ? s.zh || " " : "");
      write(panel.querySelector(".q-tools span"), String(s.size));
      panel.querySelector("[data-q=smaller]").disabled = s.size <= 14;
      panel.querySelector("[data-q=bigger]").disabled = s.size >= 26;
    };
  };
})();
