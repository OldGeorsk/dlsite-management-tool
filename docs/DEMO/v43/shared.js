"use strict";
window.views = {};
const glyphs = {
 folder:'M2 6V4h8l2 3h10v13H2z M2 10h20',
 drive:'M2 14l3-10h14l3 10v6H2z M2 14h20 M6 17h1 M10 17h1',
 chevron:'M9 5l7 7-7 7', down:'M5 9l7 7 7-7',
 scan:'M20 10a8 8 0 1 0-1 7 M20 4v6h-6',
 more:'M4 12h1m6 0h1m6 0h1',
 plus:'M12 4v16M4 12h16', arrow:'M4 12h16m-7-7 7 7-7 7',
 check:'M4 12l6 6L21 6', clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2',
 alert:'M12 3 2 20h20zM12 9v4m0 3v1',
 disabled:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12h8',
 offline:'M2 7V4h8l2 3h10v12H2V7 M4 22 21 2',
 works:'M3 4h18v16H3z M3 9h18M8 9v11 M12 13h6m-6 3h4',
 close:'M5 5l14 14M5 19 19 5', sort:'M4 6h12M4 12h8M4 18h4M18 10v9m-3-3 3 3 3-3',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6 M12 7v6l4 2',
 prev:'M15 5l-7 7 7 7'
};
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (key,size=16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${key==='more'?3:1.7}" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="${glyphs[key]}"/></svg>`;
const num = n => n.toLocaleString('zh-CN');
const statuses = {online:['check','在线'],offline:['offline','离线'],disabled:['disabled','已停用'],pending:['clock','待扫描'],scanning:['scan','扫描中']};
const badge = r => `<span class="badge ${r.status}">${icon(statuses[r.status][0],14)}<span>${statuses[r.status][1]}</span></span>`;
const rootName = r => `<button data-act="open" data-id="${r.id}" title="${esc(r.path)}" class="root-name">${icon('folder',18)}<span>${esc(r.name)}</span></button>`;
const actions = r => `<span class="actions"><button class="icon-btn" data-act="scan" data-id="${r.id}" aria-label="扫描 ${esc(r.name)}" title="${r.status==='offline'?'目录离线':'扫描此目录'}" ${r.status==='offline'||job?'disabled':''}>${icon('scan',17)}</button><button class="icon-btn" data-act="more" data-id="${r.id}" aria-label="${esc(r.name)} 更多操作" aria-haspopup="true" title="更多操作">${icon('more',18)}</button></span>`;
window.ui = {icon,esc,name:rootName,actions,num,badge};

views.list = rows => `<div class="list-view">
  <div class="grid-row labels"><span>目录名称 / 路径</span><span>作品数</span><span>上次扫描</span><span>状态</span><span>操作</span></div>
  ${rows.map(r=>`<div class="grid-row item">
    <div class="ident">${rootName(r)}<div class="path">${esc(r.path)}</div></div>
    <strong>${num(r.count)}</strong><span class="last">${r.last}</span>${badge(r)}${actions(r)}
  </div>`).join('')}
</div>`;
