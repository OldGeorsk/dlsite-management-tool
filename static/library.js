function syncAccessibleChromeLabels() {
  for (const node of document.querySelectorAll("#toggleFolders, #scanOptions summary, .detail-step")) {
    if (node.dataset.i18nAria) node.title = I18n.t(node.dataset.i18nAria);
  }
  document.querySelectorAll(".page-nav a").forEach((link) => {
    const labelNode = link.querySelector("span");
    if (!labelNode) return;
    link.title = I18n.t(labelNode.dataset.i18n);
    link.setAttribute("aria-label", link.title);
  });
}

syncAccessibleChromeLabels();
window.addEventListener("localechange", () => {
  syncAccessibleChromeLabels();
  window.EndfieldUI?.syncAllSelects();
});

const divider = document.querySelector(".sidebar-divider");
const narrowLayout = matchMedia("(max-width: 760px)");
let sidebarWidth = parseInt(getComputedStyle(document.body).getPropertyValue("--sidebar-width"), 10);
let dragOffset = 0;
let isDraggingSidebar = false;

function resizeSidebar(width) {
  if (narrowLayout.matches) return;
  const max = Math.floor(document.documentElement.clientWidth * 0.30);
  sidebarWidth = Math.min(max, Math.max(188, Math.round(width)));
  document.body.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
  divider.setAttribute("aria-valuemin", "188");
  divider.setAttribute("aria-valuemax", String(max));
  divider.setAttribute("aria-valuenow", String(sidebarWidth));
}

divider.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  isDraggingSidebar = true;
  document.body.classList.remove("nav-expanded");
  dragOffset = sidebarWidth - event.clientX;
  divider.setPointerCapture(event.pointerId);
});
divider.addEventListener("pointermove", (event) => {
  if (divider.hasPointerCapture(event.pointerId)) resizeSidebar(event.clientX + dragOffset);
});
divider.addEventListener("pointerup", () => { isDraggingSidebar = false; });
divider.addEventListener("pointercancel", () => { isDraggingSidebar = false; });
divider.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  resizeSidebar(sidebarWidth + (event.key === "ArrowLeft" ? -12 : 12));
});

new ResizeObserver(() => resizeSidebar(sidebarWidth)).observe(document.documentElement);
narrowLayout.addEventListener("change", () => resizeSidebar(sidebarWidth));
resizeSidebar(sidebarWidth);

/* ============================================================================
   COORDINATED IN-FLOW NAVIGATION RAIL (Hover-Intent + Keyboard + Drag Guard)
   ============================================================================ */
(() => {
  const nav = document.querySelector(".works-page .page-nav");
  if (!nav) return;
  nav.querySelectorAll("a").forEach((link, idx) => link.style.setProperty("--nav-i", String(idx)));
  let enterTimer = null;
  let leaveTimer = null;

  function setExpanded(on) {
    if (isDraggingSidebar) return;
    document.body.classList.toggle("nav-expanded", Boolean(on));
  }

  nav.addEventListener("mouseenter", () => {
    clearTimeout(leaveTimer);
    if (isDraggingSidebar) return;
    enterTimer = setTimeout(() => setExpanded(true), 90);
  });
  nav.addEventListener("mouseleave", () => {
    clearTimeout(enterTimer);
    leaveTimer = setTimeout(() => {
      if (!nav.contains(document.activeElement)) setExpanded(false);
    }, 150);
  });
  nav.addEventListener("focusin", () => {
    clearTimeout(leaveTimer);
    setExpanded(true);
  });
  nav.addEventListener("focusout", (event) => {
    if (!nav.contains(event.relatedTarget)) setExpanded(false);
  });
  nav.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setExpanded(false);
  });
})();

/* ============================================================================
   UNIFIED ENDFIELD WHITE DROPDOWN ENHANCER + FLIP DETENT HELPER
   ============================================================================ */
(() => {
  const enhanced = new WeakMap();
  const CHEVRON_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`;

  function closeAllPopovers(exceptPopover = null) {
    document.querySelectorAll(".ef-popover.open").forEach((pop) => {
      if (pop === exceptPopover) return;
      pop.classList.remove("open");
      const wrap = pop.closest(".ef-dropdown");
      const trig = wrap?.querySelector(".ef-dd-trigger");
      if (trig) trig.setAttribute("aria-expanded", "false");
    });
  }

  function closeOtherDetails(exceptDetails = null) {
    document.querySelectorAll("details.toolbar-menu[open], details.facet-panel[open]").forEach((det) => {
      if (det !== exceptDetails) det.open = false;
    });
  }

  function buildOptions(select, popover, trigger, markActive) {
    const options = [...select.options];
    const currentVal = select.value;
    const selectedOpt = options.find((opt) => opt.value === currentVal) || options[0];

    trigger.querySelector(".ef-dd-val").textContent = selectedOpt ? selectedOpt.textContent : "";
    const firstVal = options[0]?.value ?? "";
    trigger.classList.toggle("has-active", Boolean(markActive && currentVal !== "" && currentVal !== firstVal));

    popover.replaceChildren();
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ef-dd-opt";
      btn.setAttribute("role", "option");
      btn.dataset.value = opt.value;
      const isSelected = opt.value === currentVal;
      btn.setAttribute("aria-selected", String(isSelected));
      const labelSpan = document.createElement("span");
      labelSpan.textContent = opt.textContent;
      btn.appendChild(labelSpan);
      if (isSelected) {
        const mark = document.createElement("span");
        mark.className = "ef-dd-opt-mark";
        mark.setAttribute("aria-hidden", "true");
        btn.appendChild(mark);
      }
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        closeAllPopovers(null);
        if (select.value !== opt.value) {
          select.value = opt.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          syncSelect(select);
        }
        trigger.focus({ preventScroll: true });
      });
      popover.appendChild(btn);
    });
  }

  function syncSelect(select) {
    if (!select) return;
    const rec = enhanced.get(select);
    if (!rec) return;
    buildOptions(select, rec.popover, rec.trigger, rec.markActive);
  }

  function enhanceSelect(select) {
    if (!select || enhanced.has(select)) return;

    const wrap = document.createElement("div");
    wrap.className = "ef-dropdown";
    const compact = select.hasAttribute("data-ef-compact");
    const upward = select.hasAttribute("data-ef-upward");
    const alignRight = select.hasAttribute("data-ef-align-right");
    const markActive = select.hasAttribute("data-ef-mark-active");

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add("ef-native-select");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "ef-dd-trigger" + (compact ? " compact" : "");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-haspopup", "listbox");
    const ariaLabel = select.getAttribute("aria-label") || select.closest("label")?.querySelector("span")?.textContent || "";
    if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);
    trigger.innerHTML = `<span class="ef-dd-val"></span><span class="ef-dd-right" aria-hidden="true"><span class="ef-dd-sep"></span><span class="ef-dd-chev">${CHEVRON_SVG}</span></span>`;

    const popover = document.createElement("div");
    popover.className = "ef-popover" + (upward ? " upward" : "") + (alignRight ? " align-right" : "");
    popover.setAttribute("role", "listbox");

    wrap.appendChild(trigger);
    wrap.appendChild(popover);

    enhanced.set(select, { wrap, trigger, popover, markActive });
    buildOptions(select, popover, trigger, markActive);

    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const willOpen = !popover.classList.contains("open");
      closeAllPopovers(willOpen ? popover : null);
      if (willOpen) closeOtherDetails(null);
      popover.classList.toggle("open", willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) {
        const selectedBtn = popover.querySelector('[aria-selected="true"]') || popover.querySelector(".ef-dd-opt");
        selectedBtn?.focus({ preventScroll: true });
      }
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!popover.classList.contains("open")) trigger.click();
      }
    });

    popover.addEventListener("keydown", (event) => {
      const items = [...popover.querySelectorAll(".ef-dd-opt")];
      const idx = items.indexOf(document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeAllPopovers(null);
        trigger.focus({ preventScroll: true });
      }
    });

    select.addEventListener("change", () => syncSelect(select));
    const observer = new MutationObserver(() => syncSelect(select));
    observer.observe(select, { childList: true, subtree: true, characterData: true });
  }

  function syncAllSelects() {
    document.querySelectorAll("select[data-ef-select]").forEach(syncSelect);
  }

  function moveIndicator(container, activeEl, indicatorEl) {
    if (!container || !activeEl || !indicatorEl) return;
    const x = activeEl.offsetLeft;
    const w = activeEl.offsetWidth;
    indicatorEl.style.width = `${w}px`;
    indicatorEl.style.transform = `translateX(${x}px)`;
    indicatorEl.style.opacity = "1";
  }

  document.querySelectorAll("select[data-ef-select]").forEach(enhanceSelect);

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".ef-dropdown")) closeAllPopovers(null);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllPopovers(null);
  });
  document.addEventListener("toggle", (event) => {
    if (event.target.matches("details.toolbar-menu, details.facet-panel") && event.target.open) {
      closeAllPopovers(null);
    }
  }, true);

  window.EndfieldUI = { enhanceSelect, syncSelect, syncAllSelects, closeAllPopovers, moveIndicator };
})();

requestAnimationFrame(() => {
  document.querySelectorAll(".ef-lockup").forEach((node) => node.classList.add("revealed"));
});

let webUIConnection;
window.addEventListener("pageshow", () => {
  webUIConnection = new EventSource("/api/web-ui");
});
window.addEventListener("pagehide", () => webUIConnection?.close());
