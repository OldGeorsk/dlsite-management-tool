(() => {
  const folded = new Set();
  const driveOf = path => {
    const normal = path.replaceAll("/", "\\");
    return normal.match(/^[a-z]:/i)?.[0].toUpperCase()
      || normal.match(/^\\\\[^\\]+\\[^\\]+/)?.[0] || "其他";
  };

  window.views.tree = rows => {
    const { esc, icon, name, badge, actions, num } = window.ui;
    const disks = new Map();
    const children = new Map();
    const paths = new Map(rows.map(row => [row.id, driveOf(row.path)]));
    for (const row of rows) {
      const drive = paths.get(row.id);
      if (!disks.has(drive)) disks.set(drive, { roots: [], items: [] });
      const disk = disks.get(drive);
      disk.items.push(row);
      if (row.parent && paths.get(row.parent) === drive) {
        if (!children.has(row.parent)) children.set(row.parent, []);
        children.get(row.parent).push(row);
      } else disk.roots.push(row);
    }

    function toggle(key, label, content = "") {
      return `<button type="button" class="${content ? "tree-drive" : "tree-branch"}" data-tree-fold="${esc(key)}"
        aria-expanded="${!folded.has(key)}" ${content ? "" : `aria-label="${esc(label)} 的子目录"`}>
        <span class="tree-angle">${icon("chevron", 14)}</span>${content}</button>`;
    }
    function branch(row) {
      const sub = children.get(row.id);
      const key = "folder:" + row.id;
      return `<li>
        <div class="tree-row">
          <div class="tree-title">
            ${sub ? toggle(key, row.name) : ""}
            ${name(row)}
            <span class="tree-path">${esc(row.path)}</span>
          </div>
          <span class="tree-count">${row.count == null ? "—" : num(row.count)}</span>
          <span class="tree-last">${esc(row.last)}</span>
          ${badge(row)}${actions(row)}
        </div>
        ${sub ? `<ul ${folded.has(key) ? "hidden" : ""}>${sub.map(branch).join("")}</ul>` : ""}
      </li>`;
    }
    function group([drive, { roots, items }]) {
      const key = "drive:" + drive;
      const summary = [["scanning", "扫描中"], ["pending", "待扫描"], ["offline", "离线"], ["disabled", "停用"]]
        .map(([status, label]) => {
          const count = items.filter(row => row.status === status).length;
          return count ? `<span>${label} ${count}</span>` : "";
        }).join("");
      const content = `<strong>${icon("drive", 17)}${esc(drive)}</strong>
        <span>${items.length} 个目录</span>
        <span class="tree-summary">${summary}</span>`;
      return `<section>${toggle(key, drive, content)}
        <ul ${folded.has(key) ? "hidden" : ""}>${roots.map(branch).join("")}</ul>
      </section>`;
    }
    return `<div class="tree-view">
      <div class="tree-columns"><span>目录 / 路径</span><span>作品数</span><span>上次扫描</span><span>状态</span><span>操作</span></div>
      ${Array.from(disks, group).join("")}
    </div>`;
  };

  document.addEventListener("click", event => {
    if (event.target.closest('[data-act="reset"]')) folded.clear();
    const button = event.target.closest(".tree-view [data-tree-fold]");
    if (!button) return;
    const key = button.dataset.treeFold;
    const list = button.closest("section, li").querySelector(":scope > ul");
    list.hidden = !list.hidden;
    button.setAttribute("aria-expanded", String(!list.hidden));
    if (list.hidden) folded.add(key);
    else folded.delete(key);
  });
})();
