(() => {
  window.variants.b = ({ stage, act }) => {
    const style = document.createElement('style');
    style.textContent = `
      .mini-b {
        position:absolute; z-index:5; background:var(--ink); color:var(--surface);
        border:1px solid var(--on-surface-pure); box-shadow:0 0 14px var(--glow-card);
        container-type:inline-size; user-select:none;
      }
      .mini-b button {display:grid; place-items:center; min-width:30px; height:32px; border-radius:2px; font-weight:600}
      .mini-b button:hover {background:var(--surface-inverse-control-hover)}
      .mini-b button:active {background:var(--surface-inverse-control)}
      .mini-b :focus-visible {outline:2px solid var(--primary); outline-offset:-2px; box-shadow:none}
      .mini-b .caption-row {display:flex; align-items:center; gap:5px; padding:9px 10px 9px 5px}
      .mini-b .move {cursor:grab; touch-action:none; color:var(--rule)}
      .mini-b .move:active {cursor:grabbing}
      .mini-b .words {
        text-align:center; flex:1; min-width:0; font-size:var(--size); line-height:1.45;
        font-weight:650; overflow-wrap:anywhere; text-wrap:balance; padding:2px 0;
        max-height:var(--limit); overflow:auto;
      }
      .mini-b .words div:not(:empty) + div {font-weight:400; font-size:.85em; color:var(--rule)}
      .mini-b .words div:empty {display:none}
      .mini-b .words small {display:block; font-size:14px; font-weight:500; text-overflow:ellipsis; overflow:hidden; white-space:nowrap}
      .mini-b button[data-op="toggle"] {color:var(--primary); width:32px}
      .mini-b .tools {
        position:absolute; left:-1px; right:-1px; bottom:100%; padding:4px 8px;
        background:var(--ink); opacity:0; pointer-events:none; border-bottom:1px solid var(--surface-inverse-control);
      }
      .mini-b.below .tools {bottom:auto; top:100%}
      .mini-b:is(:hover,:focus-within,.dragging) .tools {opacity:1; pointer-events:auto}
      .mini-b .tools > div {display:flex; align-items:center; gap:3px; font-size:13px}
      .mini-b .song {flex:1; min-width:0; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; padding-left:4px}
      .mini-b .clock {font:12px var(--font-mono); margin-right:auto; padding-left:4px; color:var(--rule)}
      .mini-b [data-op=mode] {color:var(--primary); width:42px}
      .mini-b .seek {
        display:block; width:100%; height:12px; margin:-5px 0 0; cursor:pointer; appearance:none;
        background:linear-gradient(to right,var(--primary) var(--played),var(--surface-inverse-control-hover) var(--played)) bottom/100% 3px no-repeat;
      }
      .mini-b .seek::-webkit-slider-thumb {appearance:none; width:8px; height:8px; background:transparent; transform:translateY(3px)}
      .mini-b .seek:is(:hover,:focus-visible)::-webkit-slider-thumb {background:var(--primary)}
      .mini-b .seek::-moz-range-thumb {background:var(--primary); border:0; border-radius:0; width:6px; height:10px}
      .mini-b .edge {position:absolute; top:0; bottom:8px; width:9px; cursor:ew-resize; touch-action:none}
      .mini-b .edge:hover {background:var(--surface-inverse-control-hover)}
      .mini-b .west {left:-4px}
      .mini-b .east {right:-4px}
      @container (max-width:330px) {
        .mini-b .clock span {display:none}
        .mini-b .tools > div {gap:0}
      }
      @container (max-width:245px) {
        .mini-b .clock {display:none}
        .mini-b .tools > div {justify-content:space-between}
        .mini-b .caption-row {padding-inline:4px; gap:0}
      }
      @media (prefers-reduced-motion:no-preference) {
        .mini-b .tools, .mini-b button {transition:opacity 160ms var(--ease-snap), background-color 160ms var(--ease-snap)}
      }`;
    document.head.append(style);
    const box = document.createElement('div');
    box.className = 'mini-b';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', '悬浮播放器');
    const svg = path => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;
    const button = (op, label, content) => `<button data-op="${op}" title="${label}" aria-label="${label}">${content}</button>`;
    box.innerHTML = `
      <div class="caption-row">
        <button class="move" title="拖动悬浮窗 · 方向键移动 · Shift + 左右键调宽" aria-label="移动悬浮窗">
          ${svg('M5 3h2v2H5z M11 3h2v2h-2z M5 8h2v2H5z M11 8h2v2h-2z M5 13h2v2H5z M11 13h2v2h-2z')}
        </button>
        <div class="words"><div lang="ja"></div><div></div><small></small></div>
        ${button('toggle','播放','')}
      </div>
      <input class="seek" type="range" min="0" step="0.1" aria-label="播放进度">
      <div class="tools">
        <div><span class="song"></span>${button('expand','展开播放器','↗')}${button('stop','停止播放','×')}</div>
        <div><span class="clock"></span>
          ${button('back','后退 10 秒','−10')}${button('forward','前进 10 秒','+10')}
          ${button('mode','切换字幕','双语')}${button('smaller','减小字号','A−')}${button('bigger','增大字号','A+')}
        </div>
      </div>
      <div class="edge west" title="调整宽度"></div><div class="edge east" title="调整宽度"></div>`;
    stage.append(box);
    const find = selector => box.querySelector(selector);
    const seek = find('.seek'), move = find('.move'), play = find('[data-op=toggle]');
    const [ja, zh, fallback] = find('.words').children;
    const stamp = t => [Math.floor(t/60), Math.floor(t%60)].map(n => String(n).padStart(2,'0')).join(':');
    let current, draggingSeek = false;
    seek.oninput = () => act('seek', Number(seek.value));
    seek.onpointerdown = () => { draggingSeek = true; };
    seek.onlostpointercapture = seek.onpointerup = seek.onpointercancel = () => { draggingSeek = false; };
    box.onclick = e => {
      const op = e.target.closest('button')?.dataset.op;
      if (op === 'back' || op === 'forward') act('seek', Math.max(0, Math.min(current.duration, current.time + (op === 'back' ? -10 : 10))));
      else if (op) act(op);
    };

    // Keep the chosen edge anchored when captions wrap or the detail pane opens.
    const margin = 14;
    const clamp = (v, max) => Math.max(margin, Math.min(v, max - margin));
    let width = 412, x = Infinity, y = Infinity;
    function layout() {
      if (!box.offsetWidth) return;
      const w = stage.clientWidth, h = stage.clientHeight;
      box.style.width = Math.min(width, Math.max(0,w - 2*margin)) + 'px';
      box.style.setProperty('--limit', Math.max(36, h - 200) + 'px');
      const top = clamp(y, h - box.offsetHeight);
      box.style.top = top + 'px';
      box.style.left = clamp(x, w - box.offsetWidth) + 'px';
      box.classList.toggle('below', top < 76);
    }
    const observer = new ResizeObserver(layout);
    observer.observe(stage);
    observer.observe(box);
    function snap() {
      const near = (v, max) => v < 32 ? margin : max - v < 32 ? Infinity : v;
      x = near(box.offsetLeft, stage.clientWidth - box.offsetWidth);
      y = near(box.offsetTop, stage.clientHeight - box.offsetHeight);
      layout();
    }
    function resize(w, right) {
      width = Math.max(260, Math.min(w, stage.clientWidth - 2*margin));
      if (right != null) x = right - width;
      layout();
    }
    for (const handle of box.querySelectorAll('.move,.edge')) {
      handle.onpointerdown = e => {
        if (e.button !== 0) return;
        handle.setPointerCapture(e.pointerId);
        box.classList.add('dragging');
        const left = box.offsetLeft, top = box.offsetTop, start = box.offsetWidth;
        handle.onpointermove = event => {
          const dx = event.clientX - e.clientX;
          if (handle === move) {
            x = left + dx;
            y = top + event.clientY - e.clientY;
            layout();
          } else if (handle.classList.contains('west')) resize(Math.min(start - dx, left + start - margin), left + start);
          else {
            x = left;
            resize(Math.min(start + dx, stage.clientWidth - margin - left));
          }
        };
        handle.onlostpointercapture = () => {
          handle.onpointermove = null;
          box.classList.remove('dragging');
          snap();
        };
      };
    }
    move.onkeydown = e => {
      const delta = {ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]}[e.key];
      if (!delta) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) return resize(box.offsetWidth + delta[0]);
      x = box.offsetLeft + delta[0];
      y = box.offsetTop + delta[1];
      layout();
      snap();
    };

    return s => {
      current = s;
      const song = s.title + '  /  ' + s.track;
      const label = s.playing ? '暂停' : '播放';
      if (!play.firstChild || play.title !== label) {
        play.title = play.ariaLabel = label;
        play.innerHTML = svg(s.playing ? 'M4 2h3.5v14H4z M10.5 2H14v14h-3.5z' : 'M4 2v14L16 9z');
      }
      find('.song').title = find('.song').textContent = song;
      find('.clock').innerHTML = stamp(s.time) + '<span> / ' + stamp(s.duration) + '</span>';
      find('[data-op=mode]').textContent = {dual:'双语',zh:'中文',ja:'日文',off:'字幕关'}[s.mode];
      box.style.setProperty('--size', s.size + 'px');
      ja.textContent = s.ja;
      zh.textContent = s.zh;
      fallback.hidden = !!(s.ja || s.zh);
      fallback.title = fallback.textContent = song;
      seek.max = s.duration;
      if (!draggingSeek) seek.value = s.time;
      seek.style.setProperty('--played', (100 * seek.value / (s.duration || 1)) + '%');
    };
  };
})();
