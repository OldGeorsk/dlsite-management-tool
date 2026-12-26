// All cover reads use a same-origin POST. Keep session credentials out of image URLs.
const CoverImages = (() => {
  const PROXY_STORAGE_KEY = "dlsite-tool.proxy";
  const DEFAULT_PROXY = "http://127.0.0.1:7892";
  const MAX_CONCURRENT = 2;
  const channel = window.BroadcastChannel && new BroadcastChannel("cover-changes");
  const tasks = new Map();
  const queue = [];
  const imgTasks = new WeakMap();
  const versions = new WeakMap();
  let active = 0;
  let session;

  function currentProxy() {
    const input = document.querySelector("#proxyInput");
    if (input) return input.value || "";
    try {
      const saved = localStorage.getItem(PROXY_STORAGE_KEY);
      if (saved !== null) return saved;
    } catch { /* ignore */ }
    return DEFAULT_PROXY;
  }

  async function request(body, signal) {
    if (!session) {
      session = fetch("/api/session", {cache:"no-store"}).then(r => {
        if (!r.ok) throw new Error("session");
        return r.json();
      }).catch(err => {
        session = null;
        throw err;
      });
    }
    const {token} = await session;
    const proxy = currentProxy();
    const response = await fetch("/api/covers", {method:"POST",
      headers:{"X-Local-Session":token, "Content-Type":"application/json"},
      body:JSON.stringify({...body, proxy}),
      signal});
    if (!response.ok) {
      if (response.status === 403) session = null;
      throw new Error("cover");
    }
    return response.headers.get("Content-Type") === "image/webp" ? response.blob() : response.json();
  }

  function release(img) {
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
  }
  function detach(img) {
    const task = imgTasks.get(img);
    if (!task) return;
    imgTasks.delete(img);
    task.waiters.delete(img);
    if (task.waiters.size > 0) return;
    if (tasks.get(task.key) === task) tasks.delete(task.key);
    const index = queue.indexOf(task);
    if (index !== -1) queue.splice(index, 1);
    if (task.running) task.controller.abort();
  }
  function startTask(task) {
    task.running = true;
    active++;
    request(task.body, task.controller.signal).then(blob => {
      if (tasks.get(task.key) !== task) return;
      for (const [img, version] of task.waiters) {
        if (!img.isConnected || versions.get(img) !== version) continue;
        imgTasks.delete(img);
        release(img);
        img.hidden = false;
        img.src = URL.createObjectURL(blob);
      }
    }, err => {
      if (err?.name === "AbortError" || task.controller.signal.aborted) return;
      for (const [img, version] of task.waiters) {
        if (!img.isConnected || versions.get(img) !== version) continue;
        imgTasks.delete(img);
        release(img);
        img.hidden = true;
        img.dispatchEvent(new Event("error"));
      }
    }).finally(() => {
      active--;
      if (tasks.get(task.key) === task) tasks.delete(task.key);
      pump();
    });
  }
  function pump() {
    while (active < MAX_CONCURRENT && queue.length) {
      const task = queue.shift();
      if (!task.waiters.size) {
        if (tasks.get(task.key) === task) tasks.delete(task.key);
        continue;
      }
      startTask(task);
    }
  }
  function load(img, body) {
    detach(img);
    const version = {};
    versions.set(img, version);
    const key = JSON.stringify(body);
    let task = tasks.get(key);
    if (!task) {
      task = {
        key,
        body,
        waiters: new Map(),
        controller: new AbortController(),
        running: false,
      };
      tasks.set(key, task);
      if (body.kind === "hd") queue.unshift(task);
      else queue.push(task);
    }
    task.waiters.set(img, version);
    imgTasks.set(img, task);
    pump();
  }
  const visible = new IntersectionObserver(entries => {
    for (const {target:img, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      visible.unobserve(img);
      load(img, img.previewRequest || {action:"image",rj:img.dataset.art,kind:img.dataset.kind || "thumb"});
    }
  }, {rootMargin:"120px"});
  function visit(node, add) {
    if (node.nodeType !== 1) return;
    const images = node.matches("img[data-art]") ? [node] : node.querySelectorAll("img[data-art]");
    for (const img of images) {
      if (add) {
        if (!img.hasAttribute("src")) visible.observe(img);
      }
      else if (!img.isConnected) {
        visible.unobserve(img);
        detach(img);
        versions.delete(img);
        release(img);
      }
    }
  }
  new MutationObserver(records => {
    for (const record of records) {
      record.removedNodes.forEach(node => visit(node, false));
      record.addedNodes.forEach(node => visit(node, true));
    }
  }).observe(document.body, {childList:true,subtree:true});

  function abortAll() {
    queue.length = 0;
    for (const task of tasks.values()) {
      task.waiters.clear();
      if (task.running) task.controller.abort();
    }
    tasks.clear();
  }
  window.addEventListener("pagehide", abortAll);

  function refresh(rj) {
    for (const [key, task] of tasks) {
      if (task.body.action === "image" && task.body.rj === rj) {
        tasks.delete(key);
        const index = queue.indexOf(task);
        if (index !== -1) queue.splice(index, 1);
        if (task.running) task.controller.abort();
      }
    }
    for (const img of document.querySelectorAll("img[data-art]")) {
      if (img.dataset.art !== rj || img.previewRequest) continue;
      detach(img);
      versions.delete(img);
      img.hidden = false;
      visible.observe(img);
    }
  }
  function afterFill(matchLocal = true) {
    for (const img of document.querySelectorAll("img[data-art]")) {
      if (img.previewRequest || imgTasks.has(img)) continue;
      // A fast fill doesn't replace displayed covers. Full matching can upgrade thumbnails.
      if (img.hidden || (matchLocal && img.dataset.kind === "thumb" && img.src)) {
        img.hidden = false;
        visible.observe(img);
      }
    }
  }
  if (channel) channel.onmessage = e => refresh(e.data);
  return {request, load, release, afterFill, changed(rj) {refresh(rj); channel?.postMessage(rj);}};
})();
