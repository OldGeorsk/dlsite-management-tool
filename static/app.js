const ROOTS_SORT_STORAGE_KEY = "dlsite-tool.roots-sort";
function loadRootsSort() {
  try {
    const raw = JSON.parse(localStorage.getItem(ROOTS_SORT_STORAGE_KEY) || "{}");
    const field = raw.field === "created" ? "created" : "name";
    const dir = raw.dir === "desc" ? "desc" : "asc";
    return { field, dir };
  } catch {
    return { field: "name", dir: "asc" };
  }
}
function saveRootsSort(field, dir) {
  try { localStorage.setItem(ROOTS_SORT_STORAGE_KEY, JSON.stringify({ field, dir })); } catch { /* ignore */ }
}
const initialRootsSort = loadRootsSort();

const state = {
  works: [],
  page: 1,
  pageSize: 12,
  view: "list",
  expandedTags: new Set(),
  loaded: false,
  textPending: false,
  detailWork: null,
  detailSession: 0,
  detailTrigger: null,
  detailScroll: 0,
  pathOpenId: 0,
  pathUpdated: false,
  totalWorks: 0,
  matchedWorks: 0,
  query: emptyQuery(),
  facets: {},
  facetSearch: {},
  jobId: null,
  pollTimer: null,
  jobPollFailed: false,
  requestController: null,
  localSession: "",
  pathController: null,
  pathRequestId: 0,
  roots: [],
  rootsPending: false,
  unownedWorkCount: 0,
  unownedGroups: [],
  collapsedRoots: new Set(),
  rescanOldStarted: false,
  scanningRoots: new Set(),
  pendingRemoveRoot: null,
  rootsSortField: initialRootsSort.field,
  rootsSortDir: initialRootsSort.dir,
  repairRj: "",
  repairMissingPath: "",
  repairCandidates: [],
  repairLocale: null,
  repairController: null,
  repairRequestId: 0,
  lastJob: null,
  busy: false,
};

const JOB_STORAGE_KEY = "dlsite-tool.active-job";
const t = (key, params = {}) => I18n.t(key, params);

const facetMeta = {
  circles: { titleKey: "facet.circles", param: "circle", mode: "or" },
  voice_actors: { titleKey: "facet.voice_actors", param: "voice_actor", mode: "or" },
  release_years: { titleKey: "facet.release_years", param: "release_year", mode: "or" },
  tags: { titleKey: "facet.tags", param: "tag", mode: "and" },
};

const el = {
  path: document.querySelector("#pathInput"),
  pathSuggestions: document.querySelector("#pathSuggestions"),
  pathHint: document.querySelector("#pathHint"),
  addRootTrigger: document.querySelector("#addRootTrigger"),
  addRootDialog: document.querySelector("#addRootDialog"),
  removeRootDialog: document.querySelector("#removeRootDialog"),
  removeRootPath: document.querySelector("#removeRootPath"),
  removeRootDesc: document.querySelector("#removeRootDesc"),
  confirmRemoveRoot: document.querySelector("#confirmRemoveRoot"),
  sidebarRootsList: document.querySelector("#sidebarRootsList"),
  worksWorkspace: document.querySelector("#worksWorkspace"),
  folderPane: document.querySelector("#folderPane"),
  worksLockup: document.querySelector("#worksLockup"),
  foldersLockup: document.querySelector("#foldersLockup"),
  navPendingBadge: document.querySelector("#navPendingBadge"),
  foldersSummaryLine: document.querySelector("#foldersSummaryLine"),
  foldersUnownedPanel: document.querySelector("#foldersUnownedPanel"),
  backToWorksBtn: document.querySelector("#backToWorksBtn"),
  rootsSortField: document.querySelector("#rootsSortField"),
  rootsSortDir: document.querySelector("#rootsSortDir"),
  rescanOldToggle: document.querySelector("#rescanOldToggle"),
  scanAfterAdd: document.querySelector("#scanAfterAdd"),
  rootOverlapNotice: document.querySelector("#rootOverlapNotice"),
  sidebarRootsError: document.querySelector("#sidebarRootsError"),
  rootContextBar: document.querySelector("#rootContextBar"),
  rootsEmpty: document.querySelector("#rootsEmpty"),
  rootsError: document.querySelector("#rootsError"),
  addRoot: document.querySelector("#addRoot"),
  proxy: document.querySelector("#proxyInput"),
  fetch: document.querySelector("#fetchInput"),
  scan: document.querySelector("#scanButton"),
  fetchButton: document.querySelector("#fetchButton"),
  forceMetrics: document.querySelector("#forceMetricsInput"),
  metricsButton: document.querySelector("#metricsButton"),
  search: document.querySelector("#searchInput"),
  status: document.querySelector("#statusFilter"),
  sort: document.querySelector("#sortFilter"),
  pathFilter: document.querySelector("#pathFilter"),
  facets: document.querySelector("#facetPanels"),
  clearAll: document.querySelector("#clearAll"),
  exportCurrent: document.querySelector("#exportCurrent"),
  exportAll: document.querySelector("#exportAll"),
  body: document.querySelector("#worksBody"),
  table: document.querySelector(".table-wrap"),
  gallery: document.querySelector("#worksGallery"),
  worksScroll: document.querySelector("#worksScroll"),
  viewSwitch: document.querySelector("#viewSwitch"),
  empty: document.querySelector("#emptyWorks"),
  pagination: document.querySelector("#pagination"),
  prev: document.querySelector("#prevPage"),
  next: document.querySelector("#nextPage"),
  pageCount: document.querySelector("#pageCount"),
  pageNumber: document.querySelector("#pageNumber"),
  pageSize: document.querySelector("#pageSize"),
  details: document.querySelector("#workDetails"),
  detailPaths: document.querySelector("#detailPaths"),
  detailRepair: document.querySelector("#detailRepair"),
  detailCover: document.querySelector("#detailCover"),
  detailMetrics: document.querySelector("#detailMetrics"),
  openFolder: document.querySelector("#openFolder"),
  pathChoice: document.querySelector("#pathChoiceHint"),
  preview: document.querySelector("#coverPreview"),
  viewer: document.querySelector("#coverViewer"),
  summary: document.querySelector("#summary"),
  searchError: document.querySelector("#searchError"),
  jobPanel: document.querySelector("#jobPanel"),
  jobControl: document.querySelector("#jobControl"),
  jobRing: document.querySelector("#jobRing"),
  jobIndicator: document.querySelector("#jobIndicator"),
  jobIdle: document.querySelector("#jobIdle"),
  jobResult: document.querySelector("#jobResult"),
  jobScanErrors: document.querySelector("#jobScanErrors"),
  jobTitle: document.querySelector("#jobTitle"),
  jobPercent: document.querySelector("#jobPercent"),
  jobBar: document.querySelector("#jobBar"),
  jobCount: document.querySelector("#jobCount"),
  jobCurrent: document.querySelector("#jobCurrent"),
  jobMessage: document.querySelector("#jobMessage"),
  jobError: document.querySelector("#jobError"),
  activeFilters: document.querySelector("#activeFilters"),
};

const toggleFolders = document.querySelector("#toggleFolders");
toggleFolders.addEventListener("click", () => {
  const collapsed = document.body.classList.toggle("folders-hidden");
  toggleFolders.setAttribute("aria-expanded", String(!collapsed));
  document.querySelector("#scanOptions").open = false;
});

function setActiveSection(section, { updateHash = true } = {}) {
  const isFolders = section === "folders";
  if (el.worksWorkspace) el.worksWorkspace.hidden = isFolders;
  if (el.folderPane) el.folderPane.hidden = !isFolders;
  if (el.worksLockup) {
    el.worksLockup.hidden = isFolders;
    if (!isFolders) el.worksLockup.classList.add("revealed");
  }
  if (el.foldersLockup) {
    el.foldersLockup.hidden = !isFolders;
    if (isFolders) el.foldersLockup.classList.add("revealed");
  }
  document.querySelectorAll(".page-nav a[data-nav-view]").forEach((link) => {
    const active = link.dataset.navView === (isFolders ? "folders" : "works");
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (isFolders && el.viewSwitch) {
    // Keep viewSwitch clean when returning
  } else if (!isFolders && el.viewSwitch) {
    requestAnimationFrame(() => {
      const activeTab = el.viewSwitch.querySelector('[aria-pressed="true"]');
      window.EndfieldUI?.moveIndicator(el.viewSwitch, activeTab, el.viewSwitch.querySelector(".ef-tab-indicator"));
    });
  }
  if (updateHash) {
    const nextUrl = isFolders ? `${window.location.pathname}${window.location.search}#folders` : `${window.location.pathname}${window.location.search}`;
    if (window.location.hash !== (isFolders ? "#folders" : "")) {
      history.replaceState(null, "", nextUrl);
    }
  }
}

document.querySelectorAll(".page-nav a[data-nav-view]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    setActiveSection(link.dataset.navView);
  });
});
el.backToWorksBtn?.addEventListener("click", () => setActiveSection("works"));
window.addEventListener("hashchange", () => {
  setActiveSection(window.location.hash === "#folders" ? "folders" : "works", { updateHash: false });
});

function emptyQuery() {
  return {
    q: "", release_years: [], status: "", path: "", root: "", unowned: false, tags: [],
    voice_actors: [], circles: [], sort_by: "", sort_dir: "",
  };
}

function queryFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const root = params.get("root") || "";
  const unownedParam = (params.get("unowned") || "").toLowerCase();
  return {
    q: params.get("q") || "",
    release_years: params.getAll("release_year"),
    status: params.get("status") || "",
    path: params.get("path") || "",
    root,
    unowned: !root && (unownedParam === "1" || unownedParam === "true"),
    tags: params.getAll("tag"),
    voice_actors: params.getAll("voice_actor"),
    circles: params.getAll("circle"),
    sort_by: params.get("sort_by") || "",
    sort_dir: params.get("sort_dir") || "",
  };
}

function paramsFromQuery(query) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  Object.entries(facetMeta).forEach(([key, meta]) => {
    (query[key] || []).forEach((value) => params.append(meta.param, value));
  });
  if (query.status) params.set("status", query.status);
  if (query.path) params.set("path", query.path);
  if (query.root) params.set("root", query.root);
  else if (query.unowned) params.set("unowned", "1");
  if (query.sort_by) {
    params.set("sort_by", query.sort_by);
    params.set("sort_dir", query.sort_dir);
  }
  return params;
}

async function loadWorks(query = queryFromUrl(), { updateHistory = false, replace = false, resetPage = updateHistory } = {}) {
  const params = paramsFromQuery(query);
  if (resetPage) {
    state.page = 1;
    el.worksScroll.scrollTop = 0;
  }
  if (updateHistory) {
    const url = `${window.location.pathname}${params.size ? `?${params}` : ""}`;
    window.history[replace ? "replaceState" : "pushState"]({}, "", url);
  }
  state.requestController?.abort();
  const controller = new AbortController();
  state.requestController = controller;
  setSearchLoading(true);
  try {
    const response = await fetch(`/api/works${params.size ? `?${params}` : ""}`, { signal: controller.signal });
    const data = await response.json();
    if (controller.signal.aborted) return false;
    if (!response.ok) throw apiError(data, "error.worksRead");
    state.works = data.works || [];
    state.totalWorks = Number(data.total_works || 0);
    state.matchedWorks = Number(data.matched_works || 0);
    state.query = data.query || emptyQuery();
    state.facets = data.facets || {};
    state.loaded = true;
    renderWorkbench();
    renderWorks();
    showSearchError("");
    return true;
  } catch (error) {
    if (!controller.signal.aborted) {
      showSearchError(error.message, error.detail);
      if (!state.loaded) el.summary.textContent = "";
    }
    return false;
  } finally {
    if (state.requestController === controller) setSearchLoading(false);
  }
}

function renderWorkbench() {
  if (!state.textPending && document.activeElement !== el.search) el.search.value = state.query.q;
  if (!state.textPending && document.activeElement !== el.pathFilter) el.pathFilter.value = state.query.path;
  el.status.value = state.query.status;
  el.sort.value = state.query.sort_by || "release_date";
  window.EndfieldUI?.syncSelect(el.status);
  window.EndfieldUI?.syncSelect(el.sort);
  const ascending = state.query.sort_dir === "asc";
  const direction = document.querySelector("#sortDirection");
  direction.classList.toggle("ascending", ascending);
  direction.title = el.sort.value === "release_date"
    ? t(ascending ? "sort.early" : "sort.late")
    : t(ascending ? "roots.sortAsc" : "roots.sortDesc");
  direction.setAttribute("aria-label", direction.title);
  const adv = document.querySelector(".advanced-filters");
  if (adv) adv.dataset.hasActive = state.query.path ? "true" : "false";
  const exportParams = paramsFromQuery(state.query); exportParams.set("lang", I18n.locale);
  el.exportCurrent.href = `/api/export?${exportParams}`;
  el.exportAll.href = `/api/export?lang=${encodeURIComponent(I18n.locale)}`;
  renderFacets();
  renderActiveFilters();
}

const prevFacetCounts = {};

function workFacetValues(work, key) {
  if (key === "circles") return work.circle ? new Set([work.circle]) : new Set();
  if (key === "voice_actors") return new Set(String(work.voice_actors || "").split(/\s+\/\s+/).map((s) => s.trim()).filter(Boolean));
  if (key === "release_years") {
    const m = String(work.release_date || "").match(/(\d{4})/);
    return m ? new Set([m[1]]) : new Set();
  }
  if (key === "tags") return new Set(String(work.tags || "").split(/\s+/).filter(Boolean));
  return new Set();
}

function renderFacets() {
  Object.entries(facetMeta).forEach(([key, meta]) => {
    const title = t(meta.titleKey);
    const items = state.facets[key] || [];
    const selectedCount = (state.query[key] || []).length;
    let panel = el.facets.querySelector(`[data-facet="${key}"]`);
    if (!panel) {
      panel = document.createElement("details");
      panel.className = "facet-panel";
      panel.dataset.facet = key;
      panel.innerHTML = `<summary></summary>
        <div class="facet-content">
          <div class="facet-status-bar">
            <span class="facet-status-match"></span>
            <button type="button" class="facet-clear-btn" data-facet-clear="${key}" hidden></button>
          </div>
          <p class="facet-rule-hint"></p>
          <input class="facet-search" data-facet-search="${key}">
          <div class="facet-options"></div>
        </div>`;
      el.facets.append(panel);
      const input = panel.querySelector("[data-facet-search]");
      bindTextInput(input, () => {
        state.facetSearch[key] = input.value;
        renderFacetOptions(key, panel);
      });
      panel.querySelector("[data-facet-clear]").addEventListener("click", (event) => {
        event.stopPropagation();
        const next = queryFromUrl();
        next[key] = [];
        loadWorks(next, { updateHistory: true });
      });
    }
    // Keep the focused input attached: replacing it cancels native IME composition.
    const count = selectedCount
      ? t("facet.selectedWithItems", { count: selectedCount, items: items.length })
      : t("facet.items", { count: items.length });
    const changed = prevFacetCounts[key] !== undefined && prevFacetCounts[key] !== items.length;
    prevFacetCounts[key] = items.length;
    panel.dataset.hasActive = selectedCount ? "true" : "false";
    panel.querySelector("summary").innerHTML = `<span>${title}</span><span class="facet-count${changed ? " ef-count-pulse" : ""}">${count}</span>`;
    const matchNode = panel.querySelector(".facet-status-match");
    if (matchNode) matchNode.textContent = t("facet.matched", { matched: state.matchedWorks, total: state.totalWorks });
    const ruleNode = panel.querySelector(".facet-rule-hint");
    if (ruleNode) ruleNode.textContent = t(meta.mode === "and" ? "search.helpTags" : "search.help");
    const clearBtn = panel.querySelector("[data-facet-clear]");
    if (clearBtn) {
      clearBtn.hidden = selectedCount === 0;
      clearBtn.textContent = t("facet.clearOne");
    }
    const input = panel.querySelector("[data-facet-search]");
    input.placeholder = t("facet.search", { title });
    if (document.activeElement !== input) input.value = state.facetSearch[key] || "";
    input.setAttribute("aria-label", input.placeholder);
    renderFacetOptions(key, panel);
  });
}

function renderFacetOptions(key, panel) {
  const term = (state.facetSearch[key] || "").toLocaleLowerCase();
  const visible = (state.facets[key] || []).filter((item) => !term || item.name.toLocaleLowerCase().includes(term));
  const options = panel.querySelector(".facet-options");
  const focusedValue = options.contains(document.activeElement) ? document.activeElement.value : null;
  const scroll = options.scrollTop;
  const isAnd = facetMeta[key]?.mode === "and";
  const selected = state.query[key] || [];
  const overlapMap = new Map();
  if (!isAnd && selected.length > 0) {
    for (const work of state.works) {
      for (const v of workFacetValues(work, key)) {
        overlapMap.set(v, (overlapMap.get(v) || 0) + 1);
      }
    }
  }
  options.innerHTML = visible.length ? visible.map((item) => {
    const isChecked = selected.includes(item.name);
    let deltaHtml = "";
    if (!isAnd && selected.length > 0 && !isChecked) {
      const delta = Math.max(0, item.count - (overlapMap.get(item.name) || 0));
      deltaHtml = `<span class="facet-delta${delta === 0 ? " is-zero" : ""}" aria-hidden="true">+${delta}</span>`;
    }
    return `
    <label class="facet-option">
      <input type="checkbox" data-facet-value="${key}" value="${escapeAttr(item.name)}"${isChecked ? " checked" : ""}>
      <span title="${escapeAttr(item.name)}">${escapeHtml(item.name)}</span>
      <span class="facet-nums">${deltaHtml}<strong>${item.count}</strong></span>
    </label>`;
  }).join("") : `<p class="facet-empty">${t("facet.empty")}</p>`;
  options.scrollTop = scroll;
  options.querySelectorAll("[data-facet-value]").forEach((input) => {
    if (input.value === focusedValue) input.focus({ preventScroll: true });
    input.addEventListener("change", () => {
      const next = queryFromUrl();
      const values = new Set(next[input.dataset.facetValue] || []);
      if (input.checked) values.add(input.value); else values.delete(input.value);
      next[input.dataset.facetValue] = [...values];
      loadWorks(next, { updateHistory: true });
    });
  });
}

function renderActiveFilters() {
  const chips = [];
  if (state.query.root) chips.push({ key: "root", label: t("filter.root", { value: rootShortName(state.query.root) }) });
  else if (state.query.unowned) chips.push({ key: "unowned", label: t("filter.unowned") });
  if (state.query.q) chips.push({ key: "q", label: t("filter.keyword", { value: state.query.q }) });
  if (state.query.status) chips.push({ key: "status", label: t("filter.status", { value: statusLabel(state.query.status) }) });
  if (state.query.path) chips.push({ key: "path", label: t("filter.path", { value: state.query.path }) });
  Object.entries(facetMeta).forEach(([key, meta]) => {
    state.query[key].forEach((value) => chips.push({ key, value, label: t("filter.value", { title: t(meta.titleKey), value }) }));
  });
  el.activeFilters.hidden = chips.length === 0;
  const expanded = el.activeFilters.querySelector("details")?.open;
  el.activeFilters.innerHTML = chips.length ? `
    <span class="active-result-pill">${state.matchedWorks} / ${state.totalWorks}</span>
    <div class="filter-chips">
      ${chips.slice(0, 6).map(chipHtml).join("")}
    </div>
    ${chips.length > 6 ? `<details ${expanded ? "open" : ""}><summary>${t("filter.more", { count: chips.length - 6 })}</summary>
      <div class="filter-chips">${chips.slice(6).map(chipHtml).join("")}</div></details>` : ""}
    <button type="button" class="active-clear-all" data-clear-all-inline>${escapeHtml(t("search.clear"))}</button>` : "";
  el.activeFilters.querySelectorAll("[data-chip-key]").forEach((button) => {
    button.addEventListener("click", () => removeCondition(button.dataset.chipKey, button.dataset.chipValue));
  });
  el.activeFilters.querySelector("[data-clear-all-inline]")?.addEventListener("click", () => el.clearAll.click());
}

function chipHtml(chip) {
  return `<button class="filter-chip" type="button" data-chip-key="${chip.key}" data-chip-value="${escapeAttr(chip.value || "")}">${escapeHtml(chip.label)} <span aria-hidden="true">×</span></button>`;
}

function removeCondition(key, value) {
  const next = queryFromUrl();
  if (facetMeta[key]) next[key] = next[key].filter((item) => item !== value);
  else if (key === "unowned") next.unowned = false;
  else next[key] = "";
  loadWorks(next, { updateHistory: true });
}

function renderWorks() {
  const totalPages = Math.max(1, Math.ceil(state.works.length / state.pageSize));
  state.page = Math.max(1, Math.min(state.page, totalPages));
  el.summary.textContent = state.loaded ? t("works.summary", { total: state.totalWorks, matched: state.matchedWorks }) : "";
  el.pagination.hidden = state.matchedWorks === 0;
  el.prev.disabled = state.page === 1;
  el.next.disabled = state.page === totalPages;
  el.pageCount.textContent = t("page.count", { page: state.page, total: totalPages });
  el.pageNumber.max = totalPages;
  el.pageNumber.value = state.page;
  const start = (state.page - 1) * state.pageSize;
  const focused = document.activeElement?.closest("[data-work-title], [data-cover], [data-tags-toggle]");
  const gallery = state.view === "gallery";
  const visible = gallery ? el.gallery : el.body;
  el.table.hidden = gallery || !state.works.length;
  el.gallery.hidden = !gallery || !state.works.length;
  el.empty.hidden = !state.loaded || state.works.length > 0;
  el.empty.textContent = t(state.totalWorks ? "works.empty" : "works.emptyLibrary");
  if (!el.empty.hidden) {
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "button secondary";
    reset.textContent = t(!state.totalWorks ? "roots.addShort" : state.query.q ? "search.reset" : "search.clear");
    reset.onclick = () => {
      if (!state.totalWorks) return el.addRootTrigger.click();
      if (!state.query.q) return el.clearAll.click();
      updateTextQuery.cancel();
      el.search.value = "";
      loadWorks({ ...queryFromUrl(), q: "" }, { updateHistory: true });
      el.search.focus();
    };
    el.empty.append(reset);
  }
  el.viewSwitch.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  });
  const activeTab = el.viewSwitch.querySelector('[aria-pressed="true"]');
  const tabInd = el.viewSwitch.querySelector(".ef-tab-indicator");
  window.EndfieldUI?.moveIndicator(el.viewSwitch, activeTab, tabInd);
  hideCoverPreview();
  (gallery ? el.body : el.gallery).replaceChildren();
  const current = state.works.slice(start, start + state.pageSize);
  visible.innerHTML = current.map((work, i) => (gallery ? cardHtml(work, i) : rowHtml(work, i))).join("");
  if (el.details.open) {
    const selected = current.find(item => item.rj === state.detailWork?.rj);
    if (selected) {
      state.detailWork = selected;
      renderDetails();
      highlightWork();
    } else if (current.length && isPinned()) {
      showDetails(current[0].rj);
    } else {
      el.details.close();
    }
  }
  if (focused) {
    const key = ["data-work-title", "data-cover", "data-tags-toggle"].find((name) => focused.hasAttribute(name));
    visible.querySelector(`[${key}="${CSS.escape(focused.getAttribute(key))}"]`)?.focus({ preventScroll: true });
  }
}

function workTitle(work) {
  return work.official_title || work.local_title || work.rj;
}

function webUrl(value) {
  if (!value) return "";
  const url = value.startsWith("//") ? `https:${value}` : value;
  return /^https?:\/\//i.test(url) ? url : "";
}

function coverHtml(work, { badge = true, score = false } = {}) {
  const title = workTitle(work);
  const cover = webUrl(work.cover_url);
  const placeholder = `<span class="cover-placeholder" aria-hidden="true"><svg viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M8 24h48M32 6v36" stroke="var(--rule)"/><rect x="1" y="1" width="62" height="46" stroke="var(--rule)"/></svg><small>${escapeHtml(work.rj)}</small></span>`;
  const image = cover ? `<img alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${escapeAttr(cover)}">` : "";
  const badges = `${badge ? `<span class="work-rj">${escapeHtml(work.rj)}</span>` : ""}
    ${score ? `<span class="cover-score" aria-label="${escapeAttr(t("table.average"))}">${formatRating(work.rating_average)}</span>` : ""}`;
  return cover
    ? `<button class="work-cover" type="button" data-cover="${escapeAttr(work.rj)}" aria-haspopup="dialog" aria-label="${escapeAttr(t("cover.open", { title: badge ? `${title} (${work.rj})` : title }))}">${placeholder}${image}${badges}</button>`
    : `<span class="work-cover">${placeholder}${badges}</span>`;
}

// Width (%) enclosing 0..50% of the star area, from vertical slices of the
// polygon below. Mirror the other half. Keep the outline behind the fill.
const starWidthByArea = [
  0, 8.55, 12.1, 14.81, 17.11, 19.12, 20.62, 21.77, 22.74, 23.59,
  24.36, 25.07, 25.76, 26.45, 27.14, 27.84, 28.54, 29.25, 29.96, 30.67,
  31.38, 32.1, 32.82, 33.55, 34.28, 35.01, 35.72, 36.42, 37.11, 37.79,
  38.45, 39.1, 39.75, 40.38, 41.01, 41.62, 42.23, 42.83, 43.42, 44.01,
  44.58, 45.15, 45.72, 46.27, 46.82, 47.37, 47.9, 48.44, 48.96, 49.48, 50,
];

function ratingMeterHtml(rating) {
  if (rating === null || rating === undefined || rating === "") return "";
  const val = Number(rating);
  if (!Number.isFinite(val)) return "";
  const star = "M10 1 12.8 6.8 19 7.7 14.5 12.1 15.6 18.4 10 15.4 4.4 18.4 5.5 12.1 1 7.7 7.2 6.8Z";
  let stars = "";
  for (let i = 0; i < 5; i++) {
    const percent = Math.round(Math.max(0, Math.min(1, val - i)) * 100);
    const inset = percent >= 50 ? starWidthByArea[100 - percent] : 100 - starWidthByArea[percent];
    stars += `<svg viewBox="0 0 20 20" width="16" height="16">
      <path d="${star}" fill="var(--on-surface-tertiary)" stroke="var(--rule-strong)" stroke-width="2" stroke-linejoin="round" paint-order="stroke"/>
      <path d="${star}" fill="var(--primary)" style="clip-path:inset(0 ${inset}% 0 0) fill-box"/>
    </svg>`;
  }
  return `<span class="rating-meter" aria-hidden="true">${stars}</span>`;
}

function tagsHtml(work, { expandable = false } = {}) {
  const tags = [...new Set((work.tags || "").split(/\s+/).filter(Boolean))];
  const expanded = expandable && state.expandedTags.has(work.rj);
  const visible = expandable && !expanded ? tags.slice(0, 5) : tags;
  const toggle = expanded ? t("tags.collapse") : t("tags.expand", { count: tags.length - 5 });
  return visible.map((tag) => `<button type="button" class="work-tag" data-pivot-tag="${escapeAttr(tag)}">${escapeHtml(tag)}</button>`).join("") +
    (expandable && tags.length > 5
      ? `<button class="tag-toggle" type="button" data-tags-toggle="${escapeAttr(work.rj)}" aria-expanded="${expanded}" aria-label="${escapeAttr(toggle)}" title="${escapeAttr(toggle)}">${expanded ? "−" : `+${tags.length - 5}`}</button>` : "");
}

function workTitleButton(work) {
  return `<button class="work-title" type="button" title="${escapeAttr(workTitle(work))}" data-work-title="${escapeAttr(work.rj)}" aria-haspopup="dialog">${escapeHtml(workTitle(work))}</button>`;
}

function rowHtml(work, pageIndex = 0) {
  const statusClass = { "成功": "ok", "部分成功": "partial", "失败": "fail" }[work.fetch_status] || "";
  const owners = workOwners(work);
  const ownersHtml = owners.length
    ? `<div class="work-owners">${owners.map((o) => `<span class="path-owner-badge${o.unowned ? " unowned" : ""}">${escapeHtml(o.label)}</span>`).join("")}</div>`
    : "";
  const idxBadge = `<span class="row-index" aria-hidden="true">${String(pageIndex + 1).padStart(2, "0")}</span>`;
  return `<tr data-work-row="${escapeAttr(work.rj)}">
    <td><div class="work-cell">${coverHtml(work, { badge: false })}<div>
      ${workTitleButton(work)}
      <div class="row-rj">${idxBadge}<span>${escapeHtml(work.rj)}</span></div>
      <div class="work-tags">${tagsHtml(work, { expandable: true })}</div>
      ${ownersHtml}
    </div></div></td>
    <td class="secondary-column">${escapeHtml(work.circle || "—")}</td>
    <td class="secondary-column">${escapeHtml(work.voice_actors || "—")}</td>
    <td class="secondary-column">${escapeHtml(work.release_date || "—")}</td>
    <td class="secondary-column metric"><div class="work-metrics">
      <span>${t("table.rating")}</span>
      <span>${formatRating(work.rating_average)}${ratingMeterHtml(work.rating_average)}</span>
      <span>${t("table.sales")}</span>
      <span>${formatCount(work.sales_count)}</span>
    </div></td>
    <td><span class="status ${statusClass}" title="${escapeAttr(statusLabel(work.fetch_status))}">${statusClass === "ok"
      ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg><span class="sr-only">${escapeHtml(statusLabel(work.fetch_status))}</span>`
      : escapeHtml(statusLabel(work.fetch_status))}</span></td>
  </tr>`;
}

function cardHtml(work) {
  const credits = [work.circle, work.voice_actors].filter(Boolean).join(" │ ");
  return `<li class="work-card" data-work-row="${escapeAttr(work.rj)}">
    ${coverHtml(work, { score: true })}
    <div class="card-copy">
      ${workTitleButton(work)}
      <p class="card-credits">${escapeHtml(credits || "—")}</p>
      <div class="work-tags">${tagsHtml(work)}</div>
    </div>
  </li>`;
}

const previousWork = document.querySelector("#previousWork");
const nextWork = document.querySelector("#nextWork");
const pinDetails = document.querySelector("#pinDetails");
const wideScreen = matchMedia("(min-width: 1080px)");

function isPinned() {
  return document.body.classList.contains("split");
}

function highlightWork() {
  for (const row of el.worksScroll.querySelectorAll("[data-work-row]")) {
    row.classList.toggle("selected-work", row.dataset.workRow === state.detailWork?.rj);
  }
}

function setPinned(pin) {
  // A native dialog must close before switching between modal and non-modal.
  el.details.close();
  document.body.classList.toggle("split", pin);
  pinDetails.setAttribute("aria-pressed", String(pin));
  pinDetails.dataset.i18n = pin ? "detail.unpin" : "detail.pin";
  pinDetails.textContent = t(pinDetails.dataset.i18n);
  if (pin) el.details.show();
  else el.details.showModal();
  pinDetails.focus({ preventScroll: true });
  revealWork();
}

function revealWork() {
  const title = el.worksScroll.querySelector(".selected-work [data-work-title]");
  if (!title) return;
  title.closest("[data-work-row]").scrollIntoView({ block: "nearest" });
  state.detailTrigger = title;
  state.detailScroll = el.worksScroll.scrollTop;
}

function stepWork(delta) {
  const index = state.works.indexOf(state.detailWork) + delta;
  const work = state.works[index];
  if (!work) return;
  const page = Math.floor(index / state.pageSize) + 1;
  if (page !== state.page) {
    el.worksScroll.scrollTop = 0;
    state.detailWork = work;
    state.page = page;
    renderWorks();
  }
  showDetails(work.rj);
  revealWork();
}

previousWork.addEventListener("click", () => stepWork(-1));
nextWork.addEventListener("click", () => stepWork(1));
pinDetails.addEventListener("click", () => setPinned(!isPinned()));
wideScreen.addEventListener("change", () => {
  if (!wideScreen.matches && el.details.open && isPinned()) setPinned(false);
});

function renderDetails() {
  const work = state.detailWork;
  if (!work) return;
  const index = state.works.indexOf(work);
  previousWork.disabled = index <= 0;
  nextWork.disabled = index >= state.works.length - 1;
  document.querySelector("#detailRj").textContent = work.rj;
  const posEl = document.querySelector("#detailPos");
  if (posEl) posEl.textContent = index >= 0 ? `${String(index + 1).padStart(2, "0")} / ${String(state.works.length).padStart(2, "0")}` : "";
  document.querySelector("#workDetailsTitle").textContent = workTitle(work);
  el.openFolder.disabled = !work.local_paths?.length;
  const cover = coverHtml(work, { badge: false });
  if (el.detailCover.dataset.coverMarkup !== cover) {
    el.detailCover.innerHTML = cover;
    el.detailCover.dataset.coverMarkup = cover;
  }
  const activePath = el.detailPaths.contains(document.activeElement) ? document.activeElement.dataset.path : null;
  const paths = pathButtons(work);
  if (el.detailPaths.innerHTML !== paths) {
    el.detailPaths.innerHTML = paths;
    [...el.detailPaths.querySelectorAll("[data-path]")].find((button) => button.dataset.path === activePath)?.focus({ preventScroll: true });
  }
  document.querySelector("#detailPathStatus").textContent = state.pathUpdated ? t("works.pathUpdated") : "";
  const metrics = [
    ["table.sales", formatCount(work.sales_count)],
    ["table.average", formatRating(work.rating_average)],
    ["table.ratingCount", formatCount(work.rating_count)],
  ];
  const fields = [
    ["table.localTitle", escapeHtml(work.local_title || "—")],
    ["table.officialTitle", linkOrText(work.official_title, webUrl(work.work_url)) || "—"],
    ["table.circle", escapeHtml(work.circle || "—")], ["table.voiceActors", escapeHtml(work.voice_actors || "—")],
    ["table.releaseDate", escapeHtml(work.release_date || "—")],
    ["table.tags", `<div class="work-tags">${tagsHtml(work) || "—"}</div>`],
    ["table.status", escapeHtml(statusLabel(work.fetch_status))],
  ];
  const metricNote = metricTitle(work);
  el.detailMetrics.innerHTML = `<dl class="detail-metrics">
      ${metrics.map(([label, value]) => `<div><dt>${t(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>
      ${metricNote ? `<p class="detail-note">${escapeHtml(metricNote)}</p>` : ""}`;
  document.querySelector("#detailMetadata").innerHTML = `
    <section><h3>${t("detail.metadata")}</h3><dl class="detail-fields">
      ${fields.map(([label, value]) => `<dt>${t(label)}</dt><dd>${value}</dd>`).join("")}</dl>
      ${work.failure_reason ? `<p class="detail-note">${escapeHtml(work.failure_reason)}</p>` : ""}
    </section>`;
}

function showDetails(rj, trigger) {
  const work = state.works.find((item) => item.rj === rj);
  if (!work) return;
  const wasOpen = el.details.open;
  hideCoverPreview();
  clearRepair();
  state.detailWork = work;
  state.detailTrigger = trigger;
  state.detailScroll = el.worksScroll.scrollTop;
  state.detailSession += 1;
  state.pathUpdated = false;
  el.pathChoice.hidden = true;
  renderDetails();
  const detailBody = el.details.querySelector(".detail-body");
  detailBody.scrollTop = 0;
  if (wasOpen) {
    detailBody.classList.remove("is-refreshing");
    void detailBody.offsetWidth;
    detailBody.classList.add("is-refreshing");
  }
  if (!wasOpen) el.details.showModal();
  highlightWork();
}

function pathButtons(work) {
  const paths = work.local_paths || [];
  if (!paths.length) return `<span class="path-empty">${t("works.noPath")}</span>`;
  return paths.map((path) => {
    const owner = resolvePathOwner(path);
    return `<div class="detail-path-row">
      <button class="path-link" type="button" data-open-saved data-rj="${escapeAttr(work.rj)}" data-path="${escapeAttr(path)}" title="${escapeAttr(t("works.openPath"))}">${escapeHtml(path)}</button>
      <span class="path-owner-badge${owner.unowned ? " unowned" : ""}">${escapeHtml(owner.label)}</span>
    </div>`;
  }).join("");
}

el.openFolder.addEventListener("click", () => {
  const work = state.detailWork;
  if (work.local_paths.length === 1) return openSavedPath(work.rj, work.local_paths[0]);
  el.pathChoice.hidden = false;
  el.detailPaths.querySelector("[data-open-saved]")?.focus();
});

function repairCandidatesHtml(work) {
  return state.repairCandidates.length ? state.repairCandidates.map((item) => `
    <li class="repair-candidate">
      <span title="${escapeAttr(item.path)}">${escapeHtml(item.path)}</span>
      <div>
        ${item.open_token ? `<button type="button" class="mini-button" data-open-candidate="${escapeAttr(item.open_token)}" data-rj="${escapeAttr(work.rj)}">${t("common.open")}</button>` : ""}
        ${item.save_token ? `<button type="button" class="mini-button primary" data-save-candidate="${escapeAttr(item.save_token)}" data-rj="${escapeAttr(work.rj)}">${t("common.addPath")}</button>` : ""}
      </div>
    </li>`).join("") : `<li class="repair-empty">${t("repair.empty")}</li>`;
}

function repairFormHtml(work) {
  return `<section class="path-repair">
      <div class="repair-heading"><div><strong>${t("repair.title", { rj: escapeHtml(work.rj) })}</strong><p>${t("repair.missing", { path: escapeHtml(state.repairMissingPath) })}</p></div><button type="button" class="text-button" data-close-repair>${t("common.close")}</button></div>
      <p class="repair-message" role="status"></p>
      <ul class="repair-candidates"></ul>
      <div class="repair-tools">
        <label><span>${t("repair.keyword")}</span><input data-repair-query placeholder="${escapeAttr(t("repair.keywordPlaceholder"))}"></label>
        <button type="button" class="button secondary" data-repair-search data-rj="${escapeAttr(work.rj)}">${t("repair.search")}</button>
        <label><span>${t("repair.manual")}</span><input data-manual-path placeholder="${escapeAttr(t("repair.manualPlaceholder", { rj: work.rj }))}"></label>
        <button type="button" class="button secondary" data-add-manual data-rj="${escapeAttr(work.rj)}">${t("common.addPath")}</button>
      </div>
    </section>`;
}

async function ensureLocalSession() {
  if (state.localSession) return state.localSession;
  const response = await fetch("/api/session", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok || !data.token) throw apiError(data, "error.session");
  state.localSession = data.token;
  return state.localSession;
}

async function sensitivePost(url, body, signal) {
  const token = await ensureLocalSession();
  const response = await fetch(url, { method: "POST", signal, headers: { "Content-Type": "application/json", "X-Local-Session": token }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) {
    const error = apiError(data, "error.localPath");
    error.status = response.status; error.data = data;
    throw error;
  }
  return data;
}

const pathConfirm = document.querySelector("#pathConfirm");
const pathError = document.querySelector("#pathError");
let pendingPath = null;

function cancelPathChange(restoreFocus = true) {
  pathConfirm.hidden = true;
  pathConfirm.querySelector("p").textContent = "";
  if (restoreFocus) pendingPath?.button.focus();
  pendingPath = null;
}

document.querySelector("#cancelPath").addEventListener("click", () => cancelPathChange());
el.detailRepair.addEventListener("input", () => cancelPathChange(false));

function clearRepair() {
  cancelPathChange(false);
  pathError.hidden = true;
  pathError.textContent = "";
  state.repairController?.abort();
  state.repairRequestId += 1;
  state.repairRj = "";
  state.repairMissingPath = "";
  state.repairCandidates = [];
  state.repairLocale = null;
  el.detailRepair.replaceChildren();
}

function renderRepair({ relabel = false } = {}) {
  cancelPathChange(false);
  const work = state.detailWork;
  if (!el.details.open || state.repairRj !== work?.rj) return;
  if (!el.detailRepair.firstElementChild || relabel) {
    const values = [...el.detailRepair.querySelectorAll("input")].map((input) => input.value);
    el.detailRepair.innerHTML = repairFormHtml(work);
    el.detailRepair.querySelectorAll("input").forEach((input, index) => { input.value = values[index] || ""; });
  }
  el.detailRepair.querySelector(".repair-message").textContent = t(...state.repairLocale);
  const list = el.detailRepair.querySelector(".repair-candidates");
  if (list.contains(document.activeElement)) el.detailRepair.querySelector("[data-repair-query]").focus();
  list.innerHTML = repairCandidatesHtml(work);
}

async function openSavedPath(rj, path) {
  const session = state.detailSession;
  const openId = ++state.pathOpenId;
  try {
    await sensitivePost("/api/paths/open-saved", { rj, path });
  } catch (error) {
    if (!el.details.open || session !== state.detailSession || openId !== state.pathOpenId) return;
    if (error.status === 404 && error.data?.status === "missing") {
      clearRepair();
      state.pathUpdated = false;
      document.querySelector("#detailPathStatus").textContent = "";
      state.repairRj = rj;
      state.repairMissingPath = path;
      const pending = searchRepairPaths(rj, rj, "rj");
      el.detailRepair.querySelector("[data-repair-query]")?.focus();
      await pending;
      return;
    }
    reportPathError(error.message);
  }
}

async function searchRepairPaths(rj, query, mode = "keyword", retried = false) {
  const requestId = ++state.repairRequestId;
  state.repairController?.abort();
  state.repairController = new AbortController();
  state.repairCandidates = [];
  state.repairLocale = ["repair.searching"];
  renderRepair();
  try {
    const data = await sensitivePost("/api/local-paths", { mode, query, rj }, state.repairController.signal);
    if (requestId !== state.repairRequestId) return;
    state.repairCandidates = data.candidates || [];
    state.repairLocale = state.repairCandidates.length ? ["repair.found", { count: state.repairCandidates.length }] : ["repair.none"];
  } catch (error) {
    if (error.name === "AbortError" || requestId !== state.repairRequestId) return;
    if (!retried && error.status === 503 && error.code === "error.everything_busy") {
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (requestId === state.repairRequestId) return searchRepairPaths(rj, query, mode, true);
      return;
    }
    state.repairCandidates = [];
    state.repairLocale = ["repair.fallback", { message: error.message }];
  }
  renderRepair();
}

function reportPathError(message) {
  pathError.hidden = false;
  pathError.textContent = message;
  pathError.scrollIntoView({ block: "nearest" });
}

el.details.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { rj, path, openCandidate, saveCandidate } = button.dataset;
  if (button.matches("[data-open-saved]")) return openSavedPath(rj, path);
  if (button.matches("[data-close-repair]")) {
    const missing = state.repairMissingPath;
    clearRepair();
    [...el.detailPaths.querySelectorAll("[data-path]")].find((item) => item.dataset.path === missing)?.focus();
    return;
  }
  if (button.matches("[data-repair-search]")) {
    cancelPathChange(false);
    pathError.hidden = true;
    const query = el.detailRepair.querySelector("[data-repair-query]").value.trim();
    if (query.length < 2) return reportPathError(t("path.minimum"));
    return searchRepairPaths(rj, query);
  }
  if (saveCandidate || button.matches("[data-add-manual]")) {
    const target = saveCandidate
      ? state.repairCandidates.find(item => item.save_token === saveCandidate)?.path
      : el.detailRepair.querySelector("[data-manual-path]").value.trim();
    if (!target) return el.detailRepair.querySelector("[data-manual-path]").focus();
    pathError.hidden = true;
    pendingPath = { rj, saveCandidate, target, button };
    pathConfirm.querySelector("p").textContent = target;
    pathConfirm.hidden = false;
    document.querySelector("#cancelPath").focus();
    return;
  }
  if (openCandidate) {
    const session = state.detailSession;
    button.disabled = true;
    try {
      await sensitivePost("/api/paths/open-candidate", { rj, token: openCandidate });
    } catch (error) {
      if (session === state.detailSession && el.details.open) reportPathError(error.message);
    } finally {
      button.disabled = false;
    }
  }
});

document.querySelector("#confirmPath").addEventListener("click", async () => {
  if (!pendingPath) return;
  const { button, rj, saveCandidate, target } = pendingPath;
  const session = state.detailSession;
  cancelPathChange(false);
  button.disabled = true;
  try {
    if (saveCandidate) {
      await sensitivePost("/api/paths/add-candidate", { rj, token: saveCandidate });
    } else {
      await sensitivePost("/api/paths/add-manual", { rj, path: target });
    }
    if (session === state.detailSession && el.details.open) {
      clearRepair();
      state.pathUpdated = true;
      renderDetails();
      el.detailPaths.querySelector("button")?.focus();
    }
    await loadWorks(queryFromUrl());
  } catch (error) {
    button.disabled = false;
    if (session === state.detailSession && el.details.open) reportPathError(error.message);
  }
});

async function loadPathSuggestions(text, requestId, retried = false) {
  if (state.pathController) state.pathController.abort();
  state.pathController = new AbortController();
  try {
    const data = await sensitivePost("/api/local-paths", { mode: "keyword", query: text, root_only: true }, state.pathController.signal);
    if (requestId !== state.pathRequestId) return;
    const candidates = data.candidates || [];
    el.pathSuggestions.innerHTML = candidates.length ? candidates.map((item) => `<button type="button" data-path-choice="${escapeAttr(item.path)}">${escapeHtml(item.path)}</button>`).join("") : `<p>${t("path.none")}</p>`;
    el.pathSuggestions.hidden = false; el.pathHint.textContent = candidates.length ? t("path.found", { count: candidates.length }) : t("path.manual");
    el.pathSuggestions.querySelectorAll("[data-path-choice]").forEach((button) => button.addEventListener("click", () => {
      el.path.value = button.dataset.pathChoice;
      el.pathSuggestions.hidden = true;
      el.pathHint.textContent = t("path.selected");
      el.path.focus();
    }));
  } catch (error) {
    if (error.name === "AbortError") return;
    if (!retried && error.status === 503 && error.code === "error.everything_busy") { await new Promise((resolve) => setTimeout(resolve, 80)); return loadPathSuggestions(text, requestId, true); }
    if (requestId === state.pathRequestId) { el.pathSuggestions.hidden = true; el.pathHint.textContent = t("path.error", { message: error.message }); }
  }
}

const updatePathSuggestions = debounce(() => {
  const text = el.path.value.trim(); state.pathRequestId += 1;
  if (text.length < 2) { if (state.pathController) state.pathController.abort(); el.pathSuggestions.hidden = true; el.pathHint.textContent = t("path.minimum"); return; }
  loadPathSuggestions(text, state.pathRequestId);
}, 150);

function normalizePathKey(path) {
  let clean = String(path || "").trim().replace(/\//g, "\\");
  while (clean.length > 3 && clean.endsWith("\\")) clean = clean.slice(0, -1);
  return clean.toLowerCase();
}

function isPathUnderRoot(path, root) {
  const pathKey = normalizePathKey(path);
  const rootKey = normalizePathKey(root);
  if (!pathKey || !rootKey) return false;
  if (pathKey === rootKey) return true;
  const prefix = rootKey.endsWith("\\") ? rootKey : `${rootKey}\\`;
  return pathKey.startsWith(prefix);
}

function rootShortName(path) {
  const clean = String(path || "").trim().replace(/[\\/]+$/, "");
  if (!clean) return String(path || "");
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : clean;
}

function resolvePathOwner(path) {
  let best = null;
  let bestLen = -1;
  for (const root of state.roots || []) {
    if (isPathUnderRoot(path, root.path)) {
      const len = normalizePathKey(root.path).length;
      if (len > bestLen) {
        best = root;
        bestLen = len;
      }
    }
  }
  return best ? { label: rootShortName(best.path), unowned: false } : { label: t("roots.unownedTag"), unowned: true };
}

function workOwners(work) {
  const seen = new Set();
  const owners = [];
  for (const path of work.local_paths || []) {
    const owner = resolvePathOwner(path);
    const key = `${owner.unowned ? "u" : "r"}:${owner.label}`;
    if (!seen.has(key)) {
      seen.add(key);
      owners.push(owner);
    }
  }
  return owners;
}

function buildRootTree(roots) {
  const nodes = (roots || []).map((root) => ({
    root,
    key: normalizePathKey(root.path),
    children: [],
  }));
  const top = [];
  for (const node of nodes) {
    let parent = null;
    let bestLen = -1;
    for (const candidate of nodes) {
      if (candidate === node) continue;
      if (isPathUnderRoot(node.root.path, candidate.root.path) && candidate.key.length > bestLen) {
        parent = candidate;
        bestLen = candidate.key.length;
      }
    }
    if (parent) parent.children.push(node);
    else top.push(node);
  }
  const dir = state.rootsSortDir === "desc" ? -1 : 1;
  const compareName = (a, b) => {
    const cmp = rootShortName(a.root.path).localeCompare(rootShortName(b.root.path), undefined, { numeric: true, sensitivity: "base" });
    return (cmp !== 0 ? cmp : a.key.localeCompare(b.key)) * dir;
  };
  const sortNodes = (list) => {
    list.sort((a, b) => {
      if (state.rootsSortField === "created") {
        const ca = a.root.created_at;
        const cb = b.root.created_at;
        const aMissing = ca === null || ca === undefined;
        const bMissing = cb === null || cb === undefined;
        if (aMissing && bMissing) return compareName(a, b);
        if (aMissing) return 1;
        if (bMissing) return -1;
        if (ca !== cb) return (ca - cb) * dir;
      }
      return compareName(a, b);
    });
    list.forEach((n) => sortNodes(n.children));
  };
  sortNodes(top);
  const flat = [];
  const walk = (list, depth) => {
    for (const node of list) {
      flat.push({ root: node.root, key: node.key, depth, hasChildren: node.children.length > 0 });
      if (node.children.length && !state.collapsedRoots.has(node.key)) {
        walk(node.children, depth + 1);
      }
    }
  };
  walk(top, 0);
  return flat;
}

const scanIconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;

function rootStateIcon(kind) {
  if (kind === "all") return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><rect x="2.5" y="4" width="13" height="3.5"/><rect x="2.5" y="10" width="13" height="3.5"/></svg>`;
  if (kind === "offline") return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" stroke-dasharray="2.5 2" aria-hidden="true"><path d="M2.5 4.5h4.5l1.5 1.5h7v7.5h-13z"/><path d="M3.5 14.5l11-11" stroke-dasharray="none"/></svg>`;
  if (kind === "disabled") return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" aria-hidden="true"><path d="M2.5 4.5h4.5l1.5 1.5h7v7.5h-13z"/><path d="M6.5 10h5"/></svg>`;
  if (kind === "pending") return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="M2.5 4.5h4.5l1.5 1.5h7v7.5h-13z"/><rect x="11.5" y="2.5" width="4" height="4" fill="var(--primary)" stroke="var(--on-surface)" stroke-width="1"/></svg>`;
  if (kind === "unowned") return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" aria-hidden="true"><path d="M3 6.5h12v7.5H3zM5.5 3.5h7"/></svg>`;
  return `<svg class="root-ico" viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="M2.5 4.5h4.5l1.5 1.5h7v7.5h-13z"/><path d="M6.5 10.5h1.2l.8-1.6 1.2 3.2.8-1.6h1.2"/></svg>`;
}

function renderRoots() {
  const roots = state.roots || [];
  const totalCount = state.loaded ? state.totalWorks : (state.rootsTotalWorks ?? state.totalWorks);
  const allSelected = !state.query.root && !state.query.unowned;
  const items = [
    `<div class="root-nav-row" data-depth="0">
      <button class="root-nav-item" type="button" data-select-root="" aria-current="${allSelected}">
        ${rootStateIcon("all")}
        <span class="root-label">${escapeHtml(t("roots.allWorks"))}</span>
        <span class="root-count">${escapeHtml(String(totalCount))}</span>
      </button>
    </div>`,
  ];

  el.rootsEmpty.hidden = roots.length > 0;
  const tree = buildRootTree(roots);
  for (const { root, key, depth, hasChildren } of tree) {
    const selected = Boolean(state.query.root) && normalizePathKey(state.query.root) === key;
    const iconKind = !root.enabled ? "disabled" : (root.exists === false ? "offline" : (!root.scanned ? "pending" : "online"));
    let flagHtml = "";
    if (!root.enabled) flagHtml = `<span class="root-flag disabled">${escapeHtml(t("roots.disabled"))}</span>`;
    else if (root.exists === false) flagHtml = `<span class="root-flag offline">${escapeHtml(t("roots.offline"))}</span>`;
    else if (!root.scanned) flagHtml = `<span class="root-flag">${escapeHtml(t("roots.pendingScan"))}</span>`;
    const isScanning = state.busy && state.scanningRoots.has(key);
    const expanded = !state.collapsedRoots.has(key);
    const toggleBtn = hasChildren
      ? `<button class="root-tree-toggle" type="button" data-toggle-root="${escapeAttr(key)}" aria-expanded="${expanded}" aria-label="${escapeAttr(t("roots.toggleChildren", { name: rootShortName(root.path) }))}"><svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 2l4 4-4 4"/></svg></button>`
      : "";
    items.push(`<div class="root-nav-row" data-depth="${depth}" style="--root-depth:${depth}">
      ${toggleBtn}
      <button class="root-nav-item" type="button" data-select-root="${escapeAttr(root.path)}" title="${escapeAttr(root.path)}" aria-current="${selected}">
        ${rootStateIcon(iconKind)}
        <span class="root-label">${escapeHtml(rootShortName(root.path))}</span>
        ${flagHtml}
        <span class="root-count">${escapeHtml(String(root.work_count ?? 0))}</span>
      </button>
      <div class="root-row-actions">
        <button class="mini-button" type="button" data-view-root-works="${escapeAttr(root.path)}">${escapeHtml(t("folders.viewWorks"))}</button>
        <button class="root-quick-scan${isScanning ? " is-scanning" : ""}" type="button" data-quick-scan="${escapeAttr(root.path)}" title="${escapeAttr(t("roots.scanOne"))}" aria-label="${escapeAttr(t("roots.scanOne"))}"${state.busy || root.exists === false ? " disabled" : ""}>${scanIconSvg}</button>
        <button class="mini-button" type="button" data-toggle-root-enabled="${escapeAttr(root.path)}">${escapeHtml(t(root.enabled ? "roots.disable" : "roots.enable"))}</button>
        <button class="mini-button" type="button" data-remove-root="${escapeAttr(root.path)}">${escapeHtml(t("roots.remove"))}</button>
      </div>
    </div>`);
  }

  if (state.unownedWorkCount > 0 || state.query.unowned) {
    items.push(`<div class="root-nav-row" data-depth="0">
      <button class="root-nav-item" type="button" data-select-unowned="1" aria-current="${Boolean(state.query.unowned)}">
        ${rootStateIcon("unowned")}
        <span class="root-label">${escapeHtml(t("roots.unowned"))}</span>
        <span class="root-count">${escapeHtml(String(state.unownedWorkCount))}</span>
      </button>
      <div class="root-row-actions">
        <button class="mini-button" type="button" data-view-unowned-works="1">${escapeHtml(t("folders.viewWorks"))}</button>
      </div>
    </div>`);
  }

  el.sidebarRootsList.innerHTML = items.join("");
  const enabledCount = roots.filter((r) => r.enabled).length;
  const pendingCount = roots.filter((r) => r.enabled && !r.scanned).length;
  if (el.navPendingBadge) {
    el.navPendingBadge.hidden = pendingCount === 0;
    el.navPendingBadge.textContent = pendingCount > 0 ? String(pendingCount) : "";
  }
  if (el.foldersSummaryLine) {
    el.foldersSummaryLine.textContent = t("folders.summary", {
      total: roots.length,
      enabled: enabledCount,
      pending: pendingCount,
    });
  }
  if (el.foldersUnownedPanel) {
    const groups = state.unownedGroups || [];
    el.foldersUnownedPanel.hidden = groups.length === 0;
    el.foldersUnownedPanel.innerHTML = groups.length
      ? `<h3>${escapeHtml(t("folders.unownedSection"))} (${groups.length})</h3>
        <ul class="unowned-groups">${groups.map((g) => `<li class="unowned-group">
          <span class="unowned-group-path">${escapeHtml(g.path)}</span>
          <span class="root-count">${escapeHtml(String(g.work_count))}</span>
          ${g.exists === false ? `<span class="root-flag offline">${escapeHtml(t("roots.offline"))}</span>` : ""}
          <button class="mini-button primary" type="button" data-adopt-root="${escapeAttr(g.path)}"${g.exists === false ? " disabled" : ""}>${escapeHtml(t("roots.adopt"))}</button>
        </li>`).join("")}</ul>`
      : "";
  }
  el.rootsSortField.value = state.rootsSortField;
  window.EndfieldUI?.syncSelect(el.rootsSortField);
  const isDesc = state.rootsSortDir === "desc";
  el.rootsSortDir.innerHTML = isDesc
    ? `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true"><path d="M8 3v10M4 9l4 4 4-4"/></svg>`
    : `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg>`;
  const dirLabel = t(isDesc ? "roots.sortDesc" : "roots.sortAsc");
  el.rootsSortDir.title = dirLabel;
  el.rootsSortDir.setAttribute("aria-label", dirLabel);
  updateScanControls();
  renderRootContextBar();
}

function updateScanControls() {
  el.rescanOldToggle.disabled = state.busy;
  el.fetch.disabled = state.busy;
  el.scanAfterAdd.disabled = state.busy;
  if (state.busy && el.addRootDialog.open) el.scanAfterAdd.checked = false;
  const roots = state.roots || [];
  const enabledCount = roots.filter((r) => r.enabled).length;
  const newCount = roots.filter((r) => r.enabled && !r.scanned).length;
  const rescanOld = el.rescanOldToggle.checked;
  el.scan.classList.toggle("is-warning", rescanOld);
  if (rescanOld) {
    el.scan.textContent = t("roots.scanAll", { count: enabledCount });
    el.scan.disabled = state.busy || enabledCount === 0;
  } else if (newCount > 0) {
    el.scan.textContent = t("roots.scanNew", { count: newCount });
    el.scan.disabled = state.busy;
  } else {
    el.scan.textContent = t("roots.noNewRoots");
    el.scan.disabled = true;
  }
}

function renderRootContextBar() {
  const roots = state.roots || [];
  if (state.query.root) {
    const key = normalizePathKey(state.query.root);
    const root = roots.find((r) => normalizePathKey(r.path) === key);
    if (!root) {
      el.rootContextBar.hidden = true;
      el.rootContextBar.replaceChildren();
      return;
    }
    const onlineBadge = root.exists === false
      ? `<span class="root-flag offline">${escapeHtml(t("roots.offline"))}</span>`
      : `<span class="status ok">${escapeHtml(t("roots.online"))}</span>`;
    const enabledBadge = `<span class="status ${root.enabled ? "ok" : ""}">${escapeHtml(t(root.enabled ? "roots.enabled" : "roots.disabled"))}</span>`;
    const pendingBadge = !root.scanned ? `<span class="root-flag">${escapeHtml(t("roots.pendingScan"))}</span>` : "";
    const lastScan = root.last_scanned_at
      ? t("roots.lastScanned", { time: root.last_scanned_at })
      : t("roots.neverScanned");
    const scanLabel = root.scanned ? t("roots.rescanThis") : t("roots.scanThisNew");
    el.rootContextBar.hidden = false;
    el.rootContextBar.innerHTML = `
      <div class="context-head">
        <div class="context-meta">
          <span class="context-path">${escapeHtml(root.path)}</span>
          ${onlineBadge}${enabledBadge}${pendingBadge}
        </div>
        <div class="context-actions">
          <button class="mini-button primary" type="button" data-context-scan="${escapeAttr(root.path)}"${state.busy || root.exists === false ? " disabled" : ""}>${escapeHtml(scanLabel)}</button>
          <button class="mini-button" type="button" data-context-toggle="${escapeAttr(root.path)}">${escapeHtml(t(root.enabled ? "roots.disable" : "roots.enable"))}</button>
          <button class="mini-button" type="button" data-context-remove="${escapeAttr(root.path)}">${escapeHtml(t("roots.remove"))}</button>
          <button class="mini-button" type="button" data-context-manage>${escapeHtml(t("folders.manage"))}</button>
          <button class="mini-button" type="button" data-context-all>${escapeHtml(t("roots.viewAll"))}</button>
        </div>
      </div>
      <div class="context-sub">
        <span>${escapeHtml(t("roots.workCount", { count: root.work_count ?? 0 }))}</span>
        <span>${escapeHtml(lastScan)}</span>
        ${root.last_error ? `<span class="context-error">${escapeHtml(t("roots.lastError", { error: root.last_error }))}</span>` : ""}
      </div>`;
    return;
  }

  if (state.query.unowned) {
    const groups = state.unownedGroups || [];
    el.rootContextBar.hidden = false;
    el.rootContextBar.innerHTML = `
      <div class="context-head">
        <div class="context-meta">
          <strong>${escapeHtml(t("roots.unowned"))}</strong>
          <span>${escapeHtml(t("roots.workCount", { count: state.unownedWorkCount }))}</span>
        </div>
        <div class="context-actions">
          <button class="mini-button" type="button" data-context-manage>${escapeHtml(t("folders.manage"))}</button>
          <button class="mini-button" type="button" data-context-all>${escapeHtml(t("roots.viewAll"))}</button>
        </div>
      </div>
      ${groups.length ? `<p class="context-sub">${escapeHtml(t("roots.unownedSummary", { count: groups.length }))}</p>
        <ul class="unowned-groups">${groups.map((g) => `<li class="unowned-group">
          <span class="unowned-group-path">${escapeHtml(g.path)}</span>
          <span class="root-count">${escapeHtml(String(g.work_count))}</span>
          ${g.exists === false ? `<span class="root-flag offline">${escapeHtml(t("roots.offline"))}</span>` : ""}
          <button class="mini-button primary" type="button" data-adopt-root="${escapeAttr(g.path)}"${g.exists === false ? " disabled" : ""}>${escapeHtml(t("roots.adopt"))}</button>
        </li>`).join("")}</ul>` : ""}`;
    return;
  }

  el.rootContextBar.hidden = true;
  el.rootContextBar.replaceChildren();
}

function showRootsError(message, target = el.sidebarRootsError) {
  if (!target) return;
  target.hidden = !message;
  target.textContent = message;
}

function showOverlapNotice(warnings) {
  if (!warnings || !warnings.length) {
    el.rootOverlapNotice.hidden = true;
    el.rootOverlapNotice.replaceChildren();
    return;
  }
  const items = warnings.map((w) => {
    const key = w.relation === "child_of" ? "roots.overlapChild" : "roots.overlapParent";
    return `<li>${escapeHtml(t(key, { path: w.path }))}</li>`;
  }).join("");
  el.rootOverlapNotice.innerHTML = `<strong>${escapeHtml(t("roots.overlapTitle"))}</strong><ul>${items}</ul>`;
  el.rootOverlapNotice.hidden = false;
}

async function updateRoots(action = "list", fields = {}, errorTarget = el.sidebarRootsError) {
  if (state.rootsPending) return null;
  state.rootsPending = true;
  showRootsError("", errorTarget);
  try {
    const data = await sensitivePost("/api/scan-roots", { action, ...fields });
    state.roots = data.roots || [];
    state.unownedWorkCount = Number(data.unowned_work_count || 0);
    state.unownedGroups = data.unowned_groups || [];
    state.rootsTotalWorks = Number(data.total_works ?? state.totalWorks);
    renderRoots();
    if (state.loaded) renderWorks();
    return data;
  } catch (error) {
    showRootsError(error.message, errorTarget);
    return null;
  } finally {
    state.rootsPending = false;
  }
}

async function startScan(options = {}) {
  if (state.rootsPending || state.busy) return false;
  document.querySelector("#scanOptions").open = false;
  const scope = options.scope || (el.rescanOldToggle.checked ? "all_enabled" : "new_only");
  const body = { scope, fetch: el.fetch.checked, proxy: el.proxy.value };
  if (scope === "roots") body.roots = options.roots;
  state.rescanOldStarted = scope === "all_enabled";
  if (scope === "roots") {
    state.scanningRoots = new Set((options.roots || []).map(normalizePathKey));
  } else if (scope === "new_only") {
    state.scanningRoots = new Set((state.roots || []).filter((r) => r.enabled && !r.scanned).map((r) => normalizePathKey(r.path)));
  } else {
    state.scanningRoots = new Set((state.roots || []).filter((r) => r.enabled).map((r) => normalizePathKey(r.path)));
  }
  renderRoots();
  const started = await startJob("/api/scan", body, "job.scanStarted", (error) => {
    state.rescanOldStarted = false;
    state.scanningRoots.clear();
    renderRoots();
    showRootsError(error.detail || error.message, options.errorTarget || el.sidebarRootsError);
  });
  return started;
}

async function scan() {
  await startScan();
}

async function fetchMissing() {
  await startJob("/api/fetch", { proxy: el.proxy.value }, "job.fetchStarted");
}

async function refreshMetrics() {
  await startJob("/api/metrics/refresh", { proxy: el.proxy.value, force: el.forceMetrics.checked }, el.forceMetrics.checked ? "job.metricsAllStarted" : "job.metricsMissingStarted");
}

const taskError = document.querySelector("#taskError");
let toastTimer;
function toast(message) {
  const node = document.querySelector("#toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3000);
}

async function startJob(url, body, message, onError) {
  taskError.hidden = true;
  if (state.busy) return false;
  setBusy(true);
  try {
    let data;
    if (url === "/api/scan") {
      data = await sensitivePost(url, body);
    } else {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      data = await response.json();
      if (!response.ok) throw apiError(data, "job.startFailed");
    }
    if (!data.job_id) throw new Error(t("job.missingId"));
    rememberJob(data.job_id);
    startPolling(data.job_id, message);
    document.querySelectorAll(".toolbar-menu[open]").forEach((menu) => { menu.open = false; });
    return true;
  } catch (error) {
    setBusy(false);
    if (onError) onError(error);
    else {
      taskError.hidden = false;
      taskError.textContent = error.message;
    }
    return false;
  }
}

function savedJobId() {
  try { return sessionStorage.getItem(JOB_STORAGE_KEY); } catch { return null; }
}

function rememberJob(jobId) {
  try {
    if (jobId) sessionStorage.setItem(JOB_STORAGE_KEY, jobId);
    else sessionStorage.removeItem(JOB_STORAGE_KEY);
  } catch { /* The current page can still track the job without storage. */ }
}

function resumeJobTracking() {
  const jobId = savedJobId();
  if (jobId && jobId !== state.jobId) startPolling(jobId, "job.running");
}

function startPolling(jobId, message) {
  clearTimeout(state.pollTimer);
  state.jobId = jobId;
  state.jobPollFailed = false;
  setBusy(true);
  showJob({ status: "running", stage_code: "job.stage.preparing", total: 0, completed: 0, current_rj: "", message_code: message, message_params: {}, last_error: "" });
  pollJob(jobId);
}

async function pollJob(jobId) {
  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    if (state.jobId !== jobId) return;
    if (response.status === 404) {
      finishJobTracking(jobId);
      state.lastJob = null;
      el.jobControl.hidden = true;
      el.jobPanel.hidden = true;
      state.scanningRoots.clear();
      if (state.rescanOldStarted) {
        state.rescanOldStarted = false;
        el.rescanOldToggle.checked = false;
        updateScanControls();
      }
      el.jobIdle.hidden = false;
      el.jobRing.style.removeProperty("--job-progress");
      el.jobIndicator.textContent = t("job.progressLabel");
      delete el.jobControl.dataset.status;
      return;
    }
    const data = await response.json();
    if (state.jobId !== jobId) return;
    if (!response.ok) throw apiError(data, "job.readFailed");
    state.jobPollFailed = false;
    if (Array.isArray(data.job.scan_roots) && data.job.status === "running") {
      state.scanningRoots = new Set(data.job.scan_roots.map(normalizePathKey));
      renderRoots();
    }
    showJob(data.job);
    if (data.job.status !== "running") {
      finishJobTracking(jobId);
      state.scanningRoots.clear();
      if (data.job.status === "success") toast(el.jobMessage.textContent || el.jobTitle.textContent);
      if (state.rescanOldStarted) {
        el.rescanOldToggle.checked = false;
        state.rescanOldStarted = false;
      }
      loadWorks(queryFromUrl());
      updateRoots("list");
      return;
    }
  } catch {
    if (state.jobId !== jobId) return;
    state.jobPollFailed = true;
    showJob(state.lastJob);
  }
  state.pollTimer = setTimeout(() => pollJob(jobId), 800);
}

function finishJobTracking(jobId) {
  state.jobId = null;
  state.pollTimer = null;
  if (savedJobId() === jobId) rememberJob(null);
  setBusy(false);
}

function showJob(job) {
  state.lastJob = job;
  const total = Number(job.total || 0), completed = Number(job.completed || 0);
  const percent = total > 0 ? Math.round(completed / total * 100) : job.status === "success" ? 100 : 0;
  const stage = job.stage_code ? t(job.stage_code) : (job.stage || t("job.running"));
  const message = job.message_code ? t(job.message_code, job.message_params || {}) : (job.message || "");
  el.jobControl.hidden = job.status === "success" && !job.last_error && !Object.keys(job.scan_errors || {}).length;
  el.jobControl.dataset.status = job.status;
  el.jobIdle.hidden = true;
  el.jobPanel.hidden = false;
  el.jobTitle.textContent = stage;
  el.jobIndicator.textContent = state.jobPollFailed ? t("job.statusRetry")
    : job.status === "running" ? `${stage} │ ${percent}%` : message;
  el.jobIndicator.title = el.jobIndicator.textContent;
  el.jobRing.style.setProperty("--job-progress", `${percent}%`);
  el.jobPercent.textContent = `${percent}%`; el.jobBar.style.width = `${percent}%`;
  el.jobCount.textContent = `${completed} / ${total}`;
  el.jobCurrent.textContent = job.current_root
    ? t("job.currentRoot", { path: job.current_root })
    : job.current_rj ? t("job.currentRj", { rj: job.current_rj }) : "";
  el.jobMessage.textContent = message;
  const scanErrors = Object.entries(job.scan_errors || {});
  el.jobScanErrors.hidden = !scanErrors.length;
  el.jobScanErrors.innerHTML = scanErrors.map(([path, error]) => `<li><strong>${escapeHtml(path)}</strong><br>${escapeHtml(error)}</li>`).join("");
  el.jobResult.hidden = !job.scan_total || (job.status === "running" && job.stage_code === "job.stage.scan");
  if (!el.jobResult.hidden) {
    el.jobResult.textContent = t("job.rootSummary", { ok: job.scan_total - scanErrors.length, total: job.scan_total, works: job.scanned_works });
  }
  const error = state.jobPollFailed ? t("job.statusRetry") : job.last_error ? t("job.lastError", { detail: job.last_error }) : "";
  el.jobError.hidden = !error;
  el.jobError.textContent = error;
}

function metricTitle(work) {
  const parts = [];
  if (work.metrics_last_fetched_at) parts.push(t("metric.refreshed", { time: work.metrics_last_fetched_at }));
  if (work.metrics_failure_reason) parts.push(t("metric.error", { detail: work.metrics_failure_reason }));
  return parts.join("\n");
}

function formatCount(value) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value); return Number.isFinite(number) ? number.toLocaleString(I18n.locale) : "—";
}

function formatRating(value) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value); return Number.isFinite(number) ? number.toFixed(2) : "—";
}

function linkOrText(text, href) {
  if (!href) return escapeHtml(text || "");
  return `<a class="official-link" href="${escapeAttr(href)}" target="_blank" rel="noreferrer">${escapeHtml(text || href)}&nbsp;<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 3H2v11h11V9M9 2h5v5M14 2 7 9"/></svg></a>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function escapeAttr(value) { return escapeHtml(value).replaceAll("\n", " "); }
function setBusy(busy) {
  state.busy = busy;
  for (const button of [el.fetchButton, el.metricsButton]) button.disabled = busy;
  updateScanControls();
  renderRoots();
}
function setSearchLoading(loading) {
  document.body.classList.toggle("search-loading", loading);
  el.worksScroll.setAttribute("aria-busy", String(loading));
}
function showSearchError(message, detail = "") {
  el.searchError.hidden = !message;
  el.searchError.innerHTML = message ? `<p>${escapeHtml(message)}</p>
    ${detail ? `<details><summary>${t("error.details")}</summary><pre>${escapeHtml(detail)}</pre></details>` : ""}
    <button type="button" class="text-button">${t("works.retry")}</button>` : "";
}
function statusLabel(status) { return t(`status.${status}`); }
function apiError(data, fallbackKey) { const key = data?.error_code || fallbackKey; const error = new Error(t(key, data?.error_params || {}) === key ? t(fallbackKey) : t(key, data?.error_params || {})); error.code = key; error.detail = data?.error_detail || ((data?.error && key === "error.unexpected") ? data.error : ""); return error; }
function debounce(callback, delay = 250) {
  let timer;
  const update = (...args) => { clearTimeout(timer); timer = setTimeout(() => callback(...args), delay); };
  update.cancel = () => clearTimeout(timer);
  return update;
}

function bindTextInput(input, callback) {
  let composing = false;
  input.addEventListener("compositionstart", () => { composing = true; callback.cancel?.(); });
  input.addEventListener("compositionend", () => { composing = false; callback(); });
  input.addEventListener("input", (event) => { if (!composing && !event.isComposing) callback(); });
}

const submitTextQuery = debounce((q, path) => {
  state.textPending = false;
  loadWorks({ ...queryFromUrl(), q, path }, { updateHistory: true, replace: true });
});

function updateTextQuery() {
  state.textPending = true;
  submitTextQuery(el.search.value.trim(), el.pathFilter.value.trim());
}

updateTextQuery.cancel = () => {
  state.textPending = false;
  submitTextQuery.cancel();
};

el.scan.addEventListener("click", scan);
el.rescanOldToggle.addEventListener("change", updateScanControls);
el.rootsSortField.addEventListener("change", () => {
  state.rootsSortField = el.rootsSortField.value === "created" ? "created" : "name";
  saveRootsSort(state.rootsSortField, state.rootsSortDir);
  renderRoots();
});
el.rootsSortDir.addEventListener("click", () => {
  state.rootsSortDir = state.rootsSortDir === "asc" ? "desc" : "asc";
  saveRootsSort(state.rootsSortField, state.rootsSortDir);
  renderRoots();
});
el.addRootTrigger.addEventListener("click", () => {
  showOverlapNotice([]);
  showRootsError("", el.rootsError);
  if (state.busy) el.scanAfterAdd.checked = false;
  el.addRootDialog.showModal();
  el.path.focus();
});
el.addRootDialog.addEventListener("close", () => {
  updatePathSuggestions.cancel();
  state.pathController?.abort();
  state.pathRequestId += 1;
  el.path.value = "";
  el.pathSuggestions.hidden = true;
  el.pathSuggestions.replaceChildren();
  el.pathHint.textContent = t("field.pathHint");
  showOverlapNotice([]);
  showRootsError("", el.rootsError);
});
el.addRoot.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submittedPath = el.path.value.trim();
  const data = await updateRoots("add", { path: submittedPath }, el.rootsError);
  if (!data) return;
  updatePathSuggestions.cancel();
  state.pathController?.abort();
  state.pathRequestId += 1;
  el.path.value = "";
  el.pathSuggestions.hidden = true;
  el.pathSuggestions.replaceChildren();
  el.pathHint.textContent = t("field.pathHint");
  const warnings = data.overlap_warnings || [];
  if (warnings.length) {
    showOverlapNotice(warnings);
  } else {
    el.addRootDialog.close();
    toast(t("roots.added"));
  }
  if (el.scanAfterAdd.checked && !state.busy) {
    const added = (data.roots || []).find((r) => normalizePathKey(r.path) === normalizePathKey(submittedPath));
    await startScan({ scope: "roots", roots: [added ? added.path : submittedPath] });
  }
});

function openRemoveRootDialog(path) {
  const root = (state.roots || []).find((r) => r.path === path);
  if (!root) return;
  state.pendingRemoveRoot = root;
  el.removeRootPath.textContent = root.path;
  el.removeRootDesc.textContent = t("roots.removeDesc", { count: root.work_count ?? 0 });
  el.removeRootDialog.showModal();
}

async function selectRootScope(rootPath, unowned, returnToWorks = false) {
  const next = queryFromUrl();
  next.root = unowned ? "" : (rootPath || "");
  next.unowned = Boolean(unowned);
  await loadWorks(next, { updateHistory: true });
  renderRoots();
  if (returnToWorks) setActiveSection("works");
}

el.sidebarRootsList.addEventListener("click", async (event) => {
  const toggleBtn = event.target.closest("[data-toggle-root]");
  if (toggleBtn) {
    const key = toggleBtn.dataset.toggleRoot;
    if (state.collapsedRoots.has(key)) state.collapsedRoots.delete(key);
    else state.collapsedRoots.add(key);
    renderRoots();
    return;
  }
  const quickScanBtn = event.target.closest("[data-quick-scan]");
  if (quickScanBtn) {
    await startScan({ scope: "roots", roots: [quickScanBtn.dataset.quickScan] });
    return;
  }
  const viewWorksBtn = event.target.closest("[data-view-root-works]");
  if (viewWorksBtn) {
    await selectRootScope(viewWorksBtn.dataset.viewRootWorks, false, true);
    return;
  }
  const viewUnownedBtn = event.target.closest("[data-view-unowned-works]");
  if (viewUnownedBtn) {
    await selectRootScope("", true, true);
    return;
  }
  const toggleEnabledBtn = event.target.closest("[data-toggle-root-enabled]");
  if (toggleEnabledBtn) {
    const root = (state.roots || []).find((r) => r.path === toggleEnabledBtn.dataset.toggleRootEnabled);
    if (root) await updateRoots("set-enabled", { path: root.path, enabled: !root.enabled });
    return;
  }
  const removeBtn = event.target.closest("[data-remove-root]");
  if (removeBtn) {
    openRemoveRootDialog(removeBtn.dataset.removeRoot);
    return;
  }
  const unownedBtn = event.target.closest("[data-select-unowned]");
  if (unownedBtn) {
    await selectRootScope("", true, true);
    return;
  }
  const rootBtn = event.target.closest("[data-select-root]");
  if (rootBtn) {
    await selectRootScope(rootBtn.dataset.selectRoot || "", false, true);
  }
});

el.foldersUnownedPanel?.addEventListener("click", async (event) => {
  const adoptBtn = event.target.closest("[data-adopt-root]");
  if (adoptBtn) await updateRoots("add", { path: adoptBtn.dataset.adoptRoot });
});

el.rootContextBar.addEventListener("click", async (event) => {
  if (event.target.closest("[data-context-manage]")) {
    setActiveSection("folders");
    return;
  }
  const scanBtn = event.target.closest("[data-context-scan]");
  if (scanBtn) {
    await startScan({ scope: "roots", roots: [scanBtn.dataset.contextScan] });
    return;
  }
  const toggleBtn = event.target.closest("[data-context-toggle]");
  if (toggleBtn) {
    const path = toggleBtn.dataset.contextToggle;
    const root = (state.roots || []).find((r) => r.path === path);
    if (root) await updateRoots("set-enabled", { path: root.path, enabled: !root.enabled });
    return;
  }
  const removeBtn = event.target.closest("[data-context-remove]");
  if (removeBtn) {
    openRemoveRootDialog(removeBtn.dataset.contextRemove);
    return;
  }
  const adoptBtn = event.target.closest("[data-adopt-root]");
  if (adoptBtn) {
    await updateRoots("add", { path: adoptBtn.dataset.adoptRoot });
    return;
  }
  if (event.target.closest("[data-context-all]")) {
    const next = queryFromUrl();
    next.root = "";
    next.unowned = false;
    await loadWorks(next, { updateHistory: true });
    renderRoots();
  }
});

el.confirmRemoveRoot.addEventListener("click", async () => {
  const root = state.pendingRemoveRoot;
  if (!root) return;
  const data = await updateRoots("remove", { path: root.path });
  if (!data) return;
  const removedKey = normalizePathKey(root.path);
  state.pendingRemoveRoot = null;
  el.removeRootDialog.close();
  if (state.query.root && normalizePathKey(state.query.root) === removedKey) {
    const next = queryFromUrl();
    next.root = "";
    await loadWorks(next, { updateHistory: true });
  } else {
    await loadWorks(queryFromUrl());
  }
  renderRoots();
});
bindTextInput(el.path, updatePathSuggestions);
el.path.addEventListener("keydown", (event) => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape" && !el.pathSuggestions.hidden) {
    event.preventDefault();
    el.pathSuggestions.hidden = true;
  }
  if (event.key === "ArrowDown" && !el.pathSuggestions.hidden) { event.preventDefault(); el.pathSuggestions.querySelector("button")?.focus(); }
});
el.pathSuggestions.addEventListener("keydown", (event) => {
  const buttons = [...el.pathSuggestions.querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement);
  if (event.key === "ArrowDown" && index >= 0) { event.preventDefault(); buttons[Math.min(index + 1, buttons.length - 1)]?.focus(); }
  if (event.key === "ArrowUp" && index >= 0) { event.preventDefault(); if (index === 0) el.path.focus(); else buttons[index - 1]?.focus(); }
  if (event.key === "Escape") { event.preventDefault(); el.pathSuggestions.hidden = true; el.path.focus(); }
  if ((event.key === "Enter" || event.key === " ") && index >= 0) { event.preventDefault(); buttons[index].click(); }
});
el.fetchButton.addEventListener("click", fetchMissing);
el.metricsButton.addEventListener("click", refreshMetrics);
bindTextInput(el.search, updateTextQuery);
bindTextInput(el.pathFilter, updateTextQuery);
el.status.addEventListener("change", () => { const next = queryFromUrl(); next.status = el.status.value; loadWorks(next, { updateHistory: true }); });
function changeSort(reverse) {
  const next = queryFromUrl();
  const ascending = (next.sort_dir === "asc") !== reverse;
  const defaultOrder = el.sort.value === "release_date" && !ascending;
  next.sort_by = defaultOrder ? "" : el.sort.value;
  next.sort_dir = defaultOrder ? "" : ascending ? "asc" : "desc";
  loadWorks(next, { updateHistory: true });
}
el.sort.addEventListener("change", () => changeSort(false));
document.querySelector("#sortDirection").addEventListener("click", () => changeSort(true));
el.clearAll.addEventListener("click", () => { updateTextQuery.cancel(); state.facetSearch = {}; loadWorks(emptyQuery(), { updateHistory: true }); });
window.addEventListener("popstate", () => {
  updateTextQuery.cancel();
  loadWorks(queryFromUrl(), { resetPage: true });
});
window.addEventListener("localechange", () => {
  renderWorkbench();
  renderWorks();
  renderRoots();
  if (el.details.open) renderRepair({ relabel: true });
  if (state.lastJob) showJob(state.lastJob);
});

el.searchError.addEventListener("click", (event) => {
  if (event.target.closest("button")) loadWorks(queryFromUrl());
});

function showPage(page) {
  state.page = page;
  el.worksScroll.scrollTop = 0;
  renderWorks();
}

el.prev.addEventListener("click", () => {
  showPage(state.page - 1);
  if (el.prev.disabled) el.next.focus({ preventScroll: true });
});
el.next.addEventListener("click", () => {
  showPage(state.page + 1);
  if (el.next.disabled) el.prev.focus({ preventScroll: true });
});
el.pageSize.addEventListener("change", () => {
  state.pageSize = Number(el.pageSize.value);
  showPage(1);
});
el.pageNumber.form.addEventListener("submit", (event) => {
  event.preventDefault();
  showPage(el.pageNumber.valueAsNumber);
});
el.viewSwitch.addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button && button.dataset.view !== state.view) {
    state.view = button.dataset.view;
    showPage(state.page);
  }
});

const openMenu = ".facet-panel[open], .toolbar-menu[open]";
document.addEventListener("click", (event) => {
  document.querySelectorAll(openMenu).forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || document.querySelector("dialog:modal:not(#workDetails)")) return;
  if (el.details.open && !document.querySelector(openMenu)) {
    if (event.key === "Escape" && (!pathConfirm.hidden || isPinned())) {
      event.preventDefault();
      if (!pathConfirm.hidden) cancelPathChange();
      else el.details.close();
      return;
    }
    if (pathConfirm.hidden && !event.target.closest("input,select,textarea,[contenteditable=true],.path-repair,#pathConfirm")
        && !event.altKey && !event.ctrlKey && !event.metaKey && ["ArrowUp","ArrowDown"].includes(event.key)) {
      event.preventDefault();
      stepWork(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (!isPinned()) return;
  }
  if (event.key === "/" && !event.ctrlKey && !event.altKey && !event.metaKey
    && !event.target.closest?.("input, textarea, select") && !event.target.isContentEditable) {
    event.preventDefault();
    document.querySelectorAll(openMenu).forEach((menu) => { menu.open = false; });
    el.search.focus();
    return;
  }
  if (event.key !== "Escape") return;
  if (document.activeElement === el.search && el.search.value) {
    event.preventDefault();
    updateTextQuery.cancel();
    el.search.value = "";
    loadWorks({ ...queryFromUrl(), q: "" }, { updateHistory: true });
    return;
  }
  hideCoverPreview();
  const menu = event.target.closest?.(openMenu) || document.querySelector(openMenu);
  if (menu) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});

for (const dialog of [el.details, el.viewer, el.addRootDialog, el.removeRootDialog]) {
  dialog.querySelector(".close-button").addEventListener("click", () => dialog.close());
  dialog.querySelectorAll("[data-close-dialog]").forEach((btn) => btn.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const { left, top, right, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    }
  });
}

el.details.addEventListener("close", () => {
  if (el.details.open) return;
  const pinned = isPinned();
  document.body.classList.remove("split");
  pinDetails.setAttribute("aria-pressed", "false");
  pinDetails.dataset.i18n = "detail.pin";
  pinDetails.textContent = t("detail.pin");
  const rj = state.detailWork?.rj;
  const trigger = state.detailTrigger?.isConnected ? state.detailTrigger : null;
  clearRepair();
  state.detailWork = null;
  state.detailTrigger = null;
  highlightWork();
  if (pinned && document.activeElement.matches("input,select,textarea")) return;
  if (!pinned) el.worksScroll.scrollTop = state.detailScroll;
  const target = trigger || el.worksScroll.querySelector(`[data-work-title="${CSS.escape(rj || "")}"]`);
  if (pinned) target?.scrollIntoView({ block: "nearest" });
  (target || el.search).focus({ preventScroll: true });
});

const coverSize = document.querySelector("#coverSize");
const coverHover = document.querySelector("#coverHover");
const previewImage = el.preview.querySelector("img");
const viewerImage = el.viewer.querySelector("img");
const hoverPointer = matchMedia("(hover: hover) and (pointer: fine)");
let coverTimer;
let lastPreviewAt = 0;

function hideCoverPreview() {
  clearTimeout(coverTimer);
  if (!el.preview.hidden) lastPreviewAt = Date.now();
  el.preview.hidden = true;
  previewImage.removeAttribute("src");
}

el.worksScroll.addEventListener("pointerover", (event) => {
  const button = event.target.closest("[data-cover]");
  const img = button?.querySelector("img");
  if (!img || img.hidden || button.contains(event.relatedTarget) || event.pointerType === "touch"
    || !coverHover.checked || !hoverPointer.matches || !img.naturalWidth) return;
  const delay = Date.now() - lastPreviewAt < 180 ? 80 : 300;
  coverTimer = setTimeout(() => {
    const bounds = button.getBoundingClientRect();
    const width = Math.min(320, document.documentElement.clientWidth - 16);
    const height = Math.min(254, window.innerHeight - 16);
    const left = bounds.right + width + 8 <= document.documentElement.clientWidth
      ? bounds.right + 8 : Math.max(8, bounds.left - width - 8);
    el.preview.style.left = `${left}px`;
    el.preview.style.top = `${Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8))}px`;
    previewImage.src = img.src;
    el.preview.hidden = false;
  }, delay);
});
el.worksScroll.addEventListener("pointerout", (event) => {
  const button = event.target.closest("[data-cover]");
  if (button && !button.contains(event.relatedTarget)) hideCoverPreview();
});
function updateCoverPlaceholder(event) {
  const image = event.target;
  if (!image.matches?.(".work-cover img")) return;
  const failed = event.type === "error";
  image.hidden = failed;
  image.parentElement.disabled = failed;
  image.parentElement.querySelector(".cover-placeholder").hidden = !failed;
}
document.addEventListener("load", updateCoverPlaceholder, true);
document.addEventListener("error", updateCoverPlaceholder, true);
el.worksScroll.addEventListener("scroll", hideCoverPreview, { passive: true });
window.addEventListener("scroll", hideCoverPreview, { passive: true });
window.addEventListener("resize", hideCoverPreview);
coverHover.addEventListener("change", hideCoverPreview);
coverSize.addEventListener("change", () => {
  document.body.dataset.coverSize = coverSize.value;
  hideCoverPreview();
});

function openCover(button) {
  if (!button || button.disabled) return;
  const rj = button.dataset.cover;
  const work = state.detailWork?.rj === rj ? state.detailWork : state.works.find((item) => item.rj === rj);
  if (!work) return;
  hideCoverPreview();
  el.viewer.querySelector("h2").textContent = workTitle(work);
  viewerImage.hidden = false;
  el.viewer.querySelector(".cover-art p").hidden = true;
  viewerImage.src = webUrl(work.cover_url);
  el.viewer.showModal();
}

el.worksScroll.addEventListener("click", (event) => {
  const target = event.target;
  const toggle = target.closest("[data-tags-toggle]");
  if (toggle) {
    const work = state.works.find((item) => item.rj === toggle.dataset.tagsToggle);
    if (state.expandedTags.has(work.rj)) state.expandedTags.delete(work.rj);
    else state.expandedTags.add(work.rj);
    const tags = toggle.parentElement;
    tags.innerHTML = tagsHtml(work, { expandable: true });
    tags.querySelector("button").focus({ preventScroll: true });
    return;
  }
  const pivot = target.closest("[data-pivot-tag]");
  if (pivot) {
    event.stopPropagation();
    const tag = pivot.dataset.pivotTag;
    const next = queryFromUrl();
    const set = new Set(next.tags || []);
    if (set.has(tag)) set.delete(tag); else set.add(tag);
    next.tags = [...set];
    loadWorks(next, { updateHistory: true });
    return;
  }
  const cover = target.closest(".work-cover");
  if (cover) return openCover(cover);
  const row = target.closest("[data-work-row]");
  if (row) showDetails(row.dataset.workRow, row.querySelector("[data-work-title]"));
});
el.detailCover.addEventListener("click", (event) => openCover(event.target.closest("[data-cover]")));
document.querySelector("#detailMetadata")?.addEventListener("click", (event) => {
  const pivot = event.target.closest("[data-pivot-tag]");
  if (!pivot) return;
  const tag = pivot.dataset.pivotTag;
  const next = queryFromUrl();
  const set = new Set(next.tags || []);
  if (set.has(tag)) set.delete(tag); else set.add(tag);
  next.tags = [...set];
  loadWorks(next, { updateHistory: true });
});
document.querySelector("#copyDetailRj")?.addEventListener("click", async () => {
  const rj = state.detailWork?.rj;
  if (!rj) return;
  try { await navigator.clipboard?.writeText(rj); } catch { /* ignore */ }
  showToast(t("detail.copiedRj", { rj }));
});
new ResizeObserver(() => {
  const activeTab = el.viewSwitch.querySelector('[aria-pressed="true"]');
  window.EndfieldUI?.moveIndicator(el.viewSwitch, activeTab, el.viewSwitch.querySelector(".ef-tab-indicator"));
}).observe(el.viewSwitch);

viewerImage.addEventListener("error", () => {
  viewerImage.hidden = true;
  el.viewer.querySelector(".cover-art p").hidden = false;
});
el.viewer.addEventListener("close", () => {
  viewerImage.removeAttribute("src");
});

I18n.bindSwitcher();
setActiveSection(window.location.hash === "#folders" ? "folders" : "works", { updateHash: false });
loadWorks(queryFromUrl());
updateRoots();
resumeJobTracking();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    updateRoots();
    resumeJobTracking();
  }
});
