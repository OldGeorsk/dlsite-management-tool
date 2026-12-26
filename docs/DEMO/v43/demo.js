"use strict";
const $ = id => document.getElementById(id);
const alternatives = {list:'紧凑清单',tree:'盘符树',focus:'状态分栏'};
const key = s => s.toLowerCase().replaceAll('/','\\').replace(/\\+$/,'');
const inside = (a,b) => key(a)===key(b) || key(a).startsWith(key(b)+'\\');
const leaf = s => s.split('\\').pop()||s;
let serial=0, job=null, screen='folders', scope='', sort='created', page=0, query='', showHistory=false, fetchInfo=false;
let view=Object.hasOwn(alternatives,location.hash.slice(1))?location.hash.slice(1):'list';
const sources=[], roots=[];
function source(path,count,old=0) {
  const first = sources.reduce((n,s)=>n+s.ids.length,0)+1;
  const s={id:'s'+(++serial),path,ids:Array.from({length:count},(_,i)=>first+i),old};
  sources.push(s);
  return s;
}
function link(path,last='—',status='pending') {
  const r={id:'r'+(++serial),path,name:leaf(path)||path,last,status:status==='disabled'?'online':status,disabled:status==='disabled',offline:status==='offline'};
  roots.push(r);
  return r;
}
for (const [path,count,last,status] of [
  ['D:\\音声收藏\\同人音声',426,'今天 14:32','online'],
  ['D:\\音声收藏\\同人音声\\2026 新作',86,'今天 14:32','online'],
  ['E:\\下载\\待整理',0,'—','pending'],
  ['E:\\收藏\\全年龄',238,'昨天 20:15','online'],
  ['E:\\收藏\\环境音',74,'12 月 22 日','online'],
  ['G:\\移动硬盘\\同人音声',183,'12 月 18 日','offline'],
  ['D:\\旧藏\\广播剧',56,'11 月 30 日','disabled']
]) {source(path,count);link(path,last,status)}
source('D:\\旧藏\\耳语集',12,3);
source('E:\\备份\\夏日特辑',7,0);
function legacy(){return sources.filter(s=>s.ids.length&&!roots.some(r=>inside(s.path,r.path)))}
function getters(r){return sources.filter(s=>inside(s.path,r.path)).flatMap(s=>s.ids)}
function stateRows(){
  return roots.map(r=>{
    const p=roots.filter(x=>x!==r&&inside(r.path,x.path)).sort((a,b)=>b.path.length-a.path.length)[0];
    return {...r,count:getters(r).length,parent:p?.id||null,status:job?.current===r?'scanning':r.disabled?'disabled':r.status};
  }).sort((a,b)=>sort==='count'?b.count-a.count:sort==='name'?a.name.localeCompare(b.name,'zh-CN',{numeric:true}):sort==='desc'?b.name.localeCompare(a.name,'zh-CN',{numeric:true}):0);
}
const btn=(act,label,extra='',cls='btn')=>`<button class="${cls}" data-act="${act}" ${extra}>${label}</button>`;
const primary='btn primary';
const pending=r=>!r.disabled&&r.last==='—';
const disabled=ok=>ok?'':'disabled';
function render(){
  const searchActive=screen==='works' && document.activeElement===$('query');
  hideMenu();
  const folders=screen==='folders';
  $('nav').innerHTML=[['works','作品列表'],['folders','目录管理']].map(([v,n])=>btn(v,icon(v==='works'?'works':'folder',19)+n+(v==='folders'&&roots.some(pending)?`<b>${roots.filter(pending).length}</b>`:''),v===screen?'aria-current="page"':'','nav-item')).join('');
  $('views').innerHTML=Object.entries(alternatives).map(([v,label],i)=>btn('layout',`<b>${'ABC'[i]}</b><span>${label}</span>`,`data-id="${v}" aria-pressed="${view===v}"`,'variant')).join('');
  const title=folders?'目录管理':'作品列表';
  $('bar').innerHTML=`<div class="lock"><div class="eyebrow">${folders?'02 // FOLDERS & SCANNING':'01 // WORKS ARCHIVE'}</div><h1>${title}</h1></div>
    ${folders?`<div class="commands">${btn('add',icon('plus')+'添加目录',disabled(!job))}
    <div class="split">${btn('all',icon('scan')+(job?'扫描中':'扫描全部'),disabled(!job&&roots.some(r=>!r.disabled)),primary)}
      ${btn('options',icon('down'),'aria-label="扫描选项" aria-haspopup="true" '+disabled(!job),primary)}</div></div>`:''}`;
  $('progress').hidden=!job;
  if(job) $('progress').innerHTML=`<span>模拟扫描　${esc(job.current.name)}</span><b>${job.done} / ${job.batch.length}</b>
    <progress max="${job.batch.length}" value="${job.done}"></progress>${btn('stop','取消','','btn small')}`;
  $('history').hidden=!folders;
  if(!folders) return searchActive?results():works();
  const rows=stateRows();
  $('tools').innerHTML=`<div class="summary"><strong>已关联目录 <b>${rows.length}</b></strong>
    <span>${roots.filter(r=>!r.disabled).length} 启用</span><span>${roots.filter(pending).length} 待扫描</span></div>
    <label class="sort">${icon('sort')}<select aria-label="目录排序" id="sort">${Object.entries({created:'添加顺序',name:'名称 A–Z',desc:'名称 Z–A',count:'作品数从多到少'}).map(([v,l])=>`<option value="${v}" ${v===sort?'selected':''}>${l}</option>`).join('')}</select></label>`;
  $('sort').onchange=e=>{sort=e.target.value;render();$('sort').focus()};
  $('content').innerHTML=rows.length?views[view](rows):'<p class="empty">还没有关联目录。</p>';
  const groups=legacy();
  $('history').innerHTML=btn('history',icon(showHistory?'down':'chevron')+icon('history',17)+`未归属 / 历史路径 <b>${groups.length}</b>`,`aria-expanded="${showHistory}"`,'history-head')+
    (!showHistory?'':groups.map(s=>`<div class="old"><code>${esc(s.path)}</code><b>${s.ids.length} 部</b>
    ${btn('adopt','纳入管理',`data-id="${s.id}" ${disabled(!job)}`,'btn small')}
    ${btn('clean','清理失效路径',`data-id="${s.id}" ${disabled(!job)}`,'btn small')}</div>`).join('')||'<p class="empty">没有未归属路径。</p>');
}
const titles=['雨夜的书店','午后的茶室','雪山小屋','安静的理发店','海风与耳语','深夜电台','夏日花火','林间小憩','列车到站前','星空旅舍','窗边的猫','周末咖啡馆'];
const circles=['星砂工房','夜风录音室','浅海声社','叶音制作'];
function work(id){
  return {rj:'RJ'+String(810000+id),name:titles[(id-1)%titles.length]+' · '+String(Math.ceil(id/titles.length)).padStart(2,'0'),circle:circles[Math.floor((id-1)/3)%4]};
}
function works(){
  const r=roots.find(x=>x.id===scope);
  $('tools').innerHTML=`<label class="search">${icon('search',18)}<input type="search" placeholder="搜索作品、RJ 或社团" aria-label="搜索作品" value="${esc(query)}" id="query"></label>
    ${r?btn('clear',esc(r.name)+icon('close',14),`title="${esc(r.path)}"`,'chip'):''}`;
  $('query').oninput=e=>{query=e.target.value;page=0;results()};
  results();
}
function results(){
  const r=roots.find(x=>x.id===scope);
  const items=(r?getters(r):sources.flatMap(s=>s.ids)).map(work).filter(w=>Object.values(w).join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  const total=Math.max(1,Math.ceil(items.length/10));page=Math.min(page,total-1);
  $('content').innerHTML=`<div class="pager"><strong>${num(items.length)} 部作品</strong><span>${page+1} / ${total}</span>
    ${btn('prev',icon('prev'),disabled(page>0)+' aria-label="上一页"','icon-btn')+btn('next',icon('chevron'),disabled(page+1<total)+' aria-label="下一页"','icon-btn')}</div>
    ${items.slice(page*10,page*10+10).map(w=>`<div class="work"><code>${w.rj}</code><strong>${w.name}</strong><span>${w.circle}</span></div>`).join('')||'<p class="empty">当前范围内没有匹配的作品。</p>'}`;
}
let toastTimer, trigger;
function toast(text){
  clearTimeout(toastTimer);
  $('toast').hidden=false;$('toast').textContent=text;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
function focusOn(act,id){
  (document.querySelector(`[data-act="${act}"]${id?'[data-id="'+id+'"]':''}:not(:disabled)`)||document.querySelector('[data-act="add"]'))?.focus({preventScroll:true});
}
function hideMenu(){
  $('menu').hidden=true;
  trigger?.setAttribute('aria-expanded','false');
}
function menu(anchor,html){
  trigger=anchor; trigger.setAttribute('aria-expanded','true');
  const m=$('menu'), rect=anchor.getBoundingClientRect();
  m.innerHTML=html;m.hidden=false;
  m.style.left=Math.max(6,rect.right-m.offsetWidth)+'px';
  m.style.top=(rect.bottom+m.offsetHeight+8>innerHeight?Math.max(4,rect.top-m.offsetHeight-4):rect.bottom+4)+'px';
  m.querySelector('button:not(:disabled), input')?.focus({preventScroll:true});
}
const dialog=document.querySelector('dialog');
function promptBox(title,html,confirm,onSubmit,danger=false){
  $('form').innerHTML=`<div class="modal-head"><h2 id="dialog-title">${title}</h2><button type="button" data-act="close" class="icon-btn" aria-label="关闭">${icon('close')}</button></div>
    <div class="modal-body">${html}</div><footer><button type="button" class="btn" data-act="close" autofocus>取消</button>
    <button id="submit" type="submit" class="btn ${danger?'danger':'primary'}">${confirm}</button></footer>`;
  $('form').onsubmit=e=>{e.preventDefault();onSubmit()};
  dialog.showModal();
}
function add(){
  promptBox('添加目录',`<label>音声库目录<input id="path" required placeholder="粘贴完整目录路径" value="E:\\下载\\冬季新作" autocomplete="off"></label>
    <div id="notice" role="status" hidden></div>
    <label><input type="checkbox" checked id="auto">添加后仅扫描此新目录</label>
    <label><input type="checkbox" id="grab" ${fetchInfo?'checked':''}>扫描后补抓官网信息</label>`,'添加并扫描',()=>{
    const {path,overlaps,error}=inspect();
    if(error)return;
    if(overlaps.length&&!accepted){accepted=true;$('submit').textContent='确认重叠并添加';$('notice').focus();return}
    const scan=$('auto').checked,grab=$('grab').checked;
    const r=link(path);
    dialog.close();
    if(scan)start([r],grab);
    else{render();toast('目录已添加');focusOn('add')}
  });
  let accepted=false;
  function inspect(){
    const input=$('path').value.trim().replaceAll('/','\\');
    const path=/^[a-z]:\\+$/i.test(input)?input.slice(0,3):input.replace(/\\+$/,'');
    const invalid=!/^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+)/i.test(path)||/[<>"|?*]/.test(path)||/(^|\\)\.{1,2}(\\|$)/.test(path);
    const duplicate=roots.some(r=>key(path)===key(r.path));
    const error=invalid?'请填写完整的模拟目录路径。':duplicate?'此目录已关联，不会重复扫描。':'';
    const overlaps=roots.filter(r=>inside(path,r.path)||inside(r.path,path));
    $('notice').hidden=!error&&!overlaps.length;
    $('notice').innerHTML=error||(overlaps.length?`<strong>与现有目录重叠</strong>${overlaps.map(r=>`<code>${esc(r.path)}</code>`).join('')}父子目录可能重复扫描，同一 RJ 仅计一次。`:'');
    $('submit').disabled=!!error;
    $('grab').disabled=!$('auto').checked;
    $('submit').textContent=accepted?'确认重叠并添加':$('auto').checked?'添加并扫描':'添加目录';
    return {path,overlaps,error};
  }
  $('auto').onchange=$('path').oninput=()=>{accepted=false;inspect()};
  $('notice').tabIndex=-1;inspect();$('path').select();
}
function start(batch,grab=fetchInfo){
  if(job||!batch.length)return;
  job={batch,done:0,failed:0,current:batch[0],added:0};
  function step(){
    const r=job.current;
    if(r.offline)job.failed++;
    else{
      let s=sources.find(x=>key(x.path)===key(r.path));
      if(!s)s=source(r.path,0);
      if(!s.scanned){
        const count=r.last==='—'?6:1;
        const first=sources.reduce((a,x)=>a+x.ids.length,0)+1;
        for(let i=0;i<count;i++)s.ids.push(first+i);
        job.added+=count;s.scanned=true;
      }
      r.last='刚刚';r.status='online';
    }
    job.current=batch[++job.done];
    if(!job.current){
      const msg=`已扫描 ${job.done-job.failed} 个目录，新增 ${job.added} 部${job.failed?'，离线 '+job.failed+' 个':''}${grab?' · 已模拟补抓':''}`;
      job=null;render();toast(msg);focusOn('all');
    }else{render();job.timer=setTimeout(step,760)}
  }
  render();job.timer=setTimeout(step,950);
}
function navigate(target,id=''){
  screen=target;scope=id;page=0;query='';$('scroll').scrollTop=0;render();
}
function setView(v){
  view=v;
  if(location.hash!=='#'+v)location.hash=v;
  navigate('folders');focusOn('layout',v);
}
window.onhashchange=()=>{const v=location.hash.slice(1)||'list';if(v!==view&&Object.hasOwn(alternatives,v))setView(v)};
document.addEventListener('click',e=>{
  const a=e.target.closest('[data-act]');
  const same=trigger===a&&!$('menu').hidden;
  if(!$('menu').contains(e.target)||a)hideMenu();
  if(!a||same)return;
  const {act,id}=a.dataset;
  const r=roots.find(x=>x.id===id),s=sources.find(x=>x.id===id);
  switch(act){
    case 'layout': setView(id);break;
    case 'reset': location.reload();break;
    case 'open':navigate('works',id);$('query').focus();break;
    case 'folders':case 'works':navigate(act);focusOn(act);break;
    case 'clear':scope='';page=0;works();$('query').focus();break;
    case 'prev':case 'next':page+=act==='prev'?-1:1;results();$('scroll').scrollTop=0;break;
    case 'history':showHistory=!showHistory;render();focusOn('history');break;
    case 'adopt':link(s.path);render();toast('已纳入管理，等待扫描');focusOn('history');break;
    case 'clean':promptBox('清理失效路径',`<code>${esc(s.path)}</code>
      <p>可清理 ${s.old} 条失效记录。另有 ${s.ids.length} 条有效或唯一的路径将保留。</p>
      <p>仅移除模拟路径记录，磁盘文件不受影响。</p>`,'确认清理',()=>{
        s.old=0;dialog.close();render();toast('已清理失效路径记录');focusOn('history');
      },true);$('submit').disabled=!s.old;break;
    case 'close':dialog.close();break;
    case 'add':add();break;
    case 'more':menu(a,btn('toggle',r.disabled?'启用目录':'停用目录',`data-id="${id}" ${disabled(!job)}`)+btn('remove','移除目录',`data-id="${id}" ${disabled(!job)}`));break;
    case 'toggle':r.disabled=!r.disabled;render();focusOn('more',id);break;
    case 'remove':focusOn('more',id);promptBox('移除目录',`<code>${esc(r.path)}</code><p>停止扫描此目录。已收录的 ${getters(r).length} 部作品和路径都会保留，未被其他目录覆盖的路径将归入历史路径。</p>`,'确认移除',()=>{
      roots.splice(roots.indexOf(r),1);dialog.close();render();toast('已移除目录，作品与文件均保留');focusOn('add');
    },true);break;
    case 'scan':start([r]);break;
    case 'all':start(roots.filter(r=>!r.disabled));break;
    case 'new':start(roots.filter(pending));break;
    case 'options':{
      const n=roots.filter(pending).length;
      menu(a,btn('all',`扫描全部启用目录 (${roots.filter(r=>!r.disabled).length})`,disabled(roots.some(r=>!r.disabled)))+
        btn('new',`仅扫描未扫描目录 (${n})`,disabled(n))+
        `<label><input type="checkbox" id="fetch" ${fetchInfo?'checked':''}>扫描后补抓官网信息</label>`);
      $('fetch').onchange=e=>{fetchInfo=e.target.checked};break;
    }
    case 'stop':clearTimeout(job.timer);job=null;render();toast('已取消，保留已完成的扫描结果');focusOn('all');break;
  }
});
document.addEventListener('keydown',e=>{
  if(dialog.open)return;
  if(e.key==='Escape'&&!$('menu').hidden){hideMenu();trigger.focus();return}
  if(e.key==='/'&&screen==='works'&&e.target.tagName!=='INPUT'){e.preventDefault();$('query').focus()}
  if(!['ArrowDown','ArrowUp'].includes(e.key)||e.target.matches('input,select'))return;
  const list=Array.from(document.querySelectorAll($('menu').hidden?'.root-name':'#menu button:enabled, #menu input')).filter(b=>b.getClientRects().length);
  if(!list.length)return;
  e.preventDefault();const i=list.indexOf(document.activeElement);
  list[i<0?0:(i+list.length+(e.key==='ArrowDown'?1:-1))%list.length].focus();
});
$('scroll').onscroll=hideMenu;
window.onresize=hideMenu;
render();
