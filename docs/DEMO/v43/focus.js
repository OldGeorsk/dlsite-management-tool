(() => {
  window.views.focus = (rows) => {
    const { esc, icon, name, badge, actions, num } = window.ui;
    const daily = [];
    const pending = [];
    const offline = [];
    const disabled = [];
    for (const row of rows) {
      // Keep first scans in place until a result is available.
      if (row.status === "pending" || (row.status === "scanning" && row.last === "—")) pending.push(row);
      else if (row.status === "offline") offline.push(row);
      else if (row.status === "disabled") disabled.push(row);
      else daily.push(row);
    }
    const review = [...pending, ...offline, ...disabled];
    const entry = row => `
      <li class="focus-row" data-state="${esc(row.status)}">
        <div class="focus-source">
          ${name(row)}
          <bdi class="focus-path">${esc(row.path)}</bdi>
        </div>
        <span class="focus-count">${row.count == null ? "—" : num(row.count)}<small> 部</small></span>
        <span class="focus-status">${badge(row)}</span>
        <span class="focus-time" title="上次扫描">
          ${icon("clock", 13)}<span class="focus-sr">上次扫描</span>${row.last === "—" ? "未扫描" : esc(row.last)}
        </span>
        ${actions(row)}
      </li>`;
    const panel = (id, title, items, empty) => `
      <section class="focus-${id}" aria-labelledby="focus-${id}-title">
        <div class="focus-heading">
          <h3 id="focus-${id}-title">${icon(id === "daily" ? "folder" : "alert", 17)}${title}</h3>
          <span>${num(items.length)}</span>
        </div>
        ${items.length
          ? `<ul class="focus-list">${items.map(entry).join("")}</ul>`
          : `<div class="focus-empty">${icon(id === "daily" ? "folder" : "check", 20)}${empty}</div>`}
      </section>`;
    return `<div class="focus-view">
      <div class="focus-columns">
        ${panel("daily", "日常目录", daily, "暂无已扫描的在线目录")}
        ${panel("review", "待扫、离线与停用", review, "全部目录已就绪")}
      </div>
    </div>`;
  };
})();
