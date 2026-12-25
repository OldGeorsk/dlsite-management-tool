// All cover reads use a same-origin POST. Keep session credentials out of image URLs.
const CoverImages = (() => {
  const channel = window.BroadcastChannel && new BroadcastChannel("cover-changes");
  const inFlight = new Map(), versions = new WeakMap();
  let session;
  async function request(body) {
    if (!session) session = fetch("/api/session", {cache:"no-store"}).then(r => r.json());
    const {token} = await session;
    const proxy = document.querySelector("#proxyInput")?.value || "";
    const response = await fetch("/api/covers", {method:"POST",
      headers:{"X-Local-Session":token, "Content-Type":"application/json"},
      body:JSON.stringify({...body, proxy})});
    if (!response.ok) {
      if (response.status === 403) session = null;
      throw new Error("cover");
    }
    return response.headers.get("Content-Type") === "image/webp" ? response.blob() : response.json();
  }

  function release(img) {
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
  }
  async function load(img, body) {
    const version = {};
    versions.set(img, version);
    const key = JSON.stringify(body);
    try {
      if (!inFlight.has(key)) {
        const job = request(body).finally(() => {
          if (inFlight.get(key) === job) inFlight.delete(key);
        });
        inFlight.set(key, job);
      }
      const blob = await inFlight.get(key);
      if (!img.isConnected || versions.get(img) !== version) return;
      release(img);
      img.hidden = false;
      img.src = URL.createObjectURL(blob);
    } catch {
      if (versions.get(img) !== version) return;
      release(img);
      img.hidden = true;
      img.dispatchEvent(new Event("error"));
    }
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

  function refresh(rj) {
    for (const img of document.querySelectorAll("img[data-art]")) {
      if (img.dataset.art !== rj || img.previewRequest) continue;
      const body = {action:"image",rj,kind:img.dataset.kind || "thumb"};
      inFlight.delete(JSON.stringify(body));
      versions.delete(img);
      img.hidden = false;
      visible.observe(img);
    }
  }
  if (channel) channel.onmessage = e => refresh(e.data);
  return {request, load, release, changed(rj) {refresh(rj); channel?.postMessage(rj);}};
})();
