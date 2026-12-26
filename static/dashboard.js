(() => {
"use strict";
const $ = id => document.getElementById(id);
const dialog = document.querySelector("dialog");
I18n.bindSwitcher();
window.addEventListener("localechange", () => location.reload());
const en = I18n.locale === "en";
const tr = (zh, english) => en ? english : zh;
if (en) for (const node of document.querySelectorAll("[data-en]")) node.textContent = node.dataset.en;
const escape = text => String(text).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const empty = text => '<p class="empty">'+escape(text)+'</p>';
const noHistory = tr("这段时间没有聆听记录", "No listening history in this period.");
const noData = tr("暂无资料", "No data yet.");
const unit = n => en ? n + (n === 1 ? " work" : " works") : n+" 部";
const pad = n => String(n).padStart(2,"0");
const date = d => {const x=new Date(); x.setDate(x.getDate()-d); x.setHours(0,0,0,0); return x;};
const stamp = d => (date(d).getMonth()+1)+"/"+pad(date(d).getDate());
const clock = ms => {const t=new Date(ms);return pad(t.getHours())+":"+pad(t.getMinutes());};
const range = () => period===1 ? tr("今天","Today") : tr("近 "+period+" 天","Last "+period+" days");
const duration = ms => {
 const seconds=Math.floor(ms/1000);
 return seconds<60 ? seconds+tr(" 秒","s") : (seconds>=3600?Math.floor(seconds/3600)+tr(" 小时 ","h "):"")+Math.floor(seconds/60)%60+tr(" 分","m");
};
let period=7, metric=0, recent=0, token, data, works, historyRows, rows, heard, tags;
let stack=[];
function alignSegment(root){
 const button=root.querySelector('[aria-pressed=true]')
 if(!button)return
 root.style.setProperty('--x',button.offsetLeft+'px')
 root.style.setProperty('--width',button.offsetWidth+'px')
}
const resizeSegments=new ResizeObserver(entries=>entries.forEach(e=>alignSegment(e.target)))
const seg=(id,choices,index,set)=>{
 const root=$(id)
 root.innerHTML=choices.map((name,i)=>`<button aria-pressed="${index===i}">${name}</button>`).join('')
 alignSegment(root)
 resizeSegments.observe(root)
 requestAnimationFrame(()=>root.classList.add('ready'))
 ;[...root.children].forEach((el,i)=>el.onclick=()=>{
  for(const b of root.children)b.setAttribute('aria-pressed',b===el)
  alignSegment(root)
  set(i)
 })
}
const arrow='<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m6 3 5 5-5 5"/></svg>'
document.querySelectorAll('.link').forEach(el=>el.innerHTML+=arrow)
const art=(w,size=44)=>`<span class="album-art" style="width:${size}px;height:${size}px"><span>${escape(w.rj)}</span><img alt="" data-art="${escape(w.rj)}" data-kind="${size>44?"hd":"thumb"}"></span>`;
let tipHideTimer=0;
function hideTipNow(){
 clearTimeout(tipHideTimer);
 const tip=$('tip');
 tip.classList.remove('is-visible');
 tip.hidden=true;
}
function hint(e){
 const el=e.target.closest('[data-hint]'),tip=$('tip')
 if(!el||dialog.open){hideTipNow();return;}
 clearTimeout(tipHideTimer);
 const wasHidden=tip.hidden;
 tip.hidden=false
 const r=el.getBoundingClientRect()
 tip.textContent=el.dataset.hint
 tip.style.left=Math.max(4,Math.min(innerWidth-tip.offsetWidth-5,r.left+(r.width-tip.offsetWidth)/2))+'px'
 tip.style.top=Math.max(4,r.top-38)+'px'
 if(wasHidden){
  tip.classList.remove('is-visible');
  requestAnimationFrame(()=>{if(!tip.hidden)tip.classList.add('is-visible');});
 }else{
  tip.classList.add('is-visible');
 }
}
for(const name of ['pointerover','focusin'])document.addEventListener(name,hint)
for(const name of ['focusout','pointerout'])document.addEventListener(name,()=>{
 clearTimeout(tipHideTimer);
 tipHideTimer=setTimeout(()=>{
  const tip=$('tip');
  tip.classList.remove('is-visible');
  tipHideTimer=setTimeout(()=>{if(!tip.classList.contains('is-visible'))tip.hidden=true;},120);
 },45);
})
document.addEventListener('scroll',hideTipNow)

const days=Array.from({length:30},(_,i)=>i);
const channel=window.BroadcastChannel && new BroadcastChannel("listening-settings");
async function request(action) {
 const res=await fetch("/api/listening",{method:"POST",headers:{"Content-Type":"application/json","X-Local-Session":token},
  body:JSON.stringify({action,revision:data?.revision})});
 if(!res.ok) throw Error();
 return res.json();
}
function group(a,key) {
 const groups=new Map();
 for(const w of a) for(const name of w[key]){
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(w);
 }
 return [...groups].sort((a,b)=>b[1].length-a[1].length);
}
const uniqueWorks = a => [...new Set(a.map(x=>x.work))];
function aggregate(a) {
 const plays=new Set(), sessions=new Set();
 let elapsed=0;
 for(const x of a){
  elapsed+=x.elapsed;
  if(x.first===x.started)plays.add(x.play);
  if(x.session_start===x.started)sessions.add(x.session_id);
 }
 return [elapsed,sessions.size,uniqueWorks(a).length,plays.size];
}
function action(type,id=""){
 return 'data-open="'+type+'" data-name="'+escape(id)+'"';
}
function item(type,id,name,caption,value="",pic=""){
 return `<button class="item" ${action(type,id)}>${pic}<div><strong>${escape(name)}</strong><small>${escape(caption)}</small></div><span>${escape(value)}</span>${arrow}</button>`;
}
// Limit DOM work before the first drawer frame on large collections.
let moreItems;
function batch(items, render) {
 const slice=items.slice(0,50);
 const more=items.length>slice.length;
 moreItems=more ? () => batch(items.slice(50),render) : null;
 return slice.map(render).join("")+(more?'<button class="tag" data-more>'+tr("显示更多","Show more")+'</button>':"");
}
function worksList(a) {
 return batch(a,w=>item("work",w.rj,w.name,w.va.join(" / ")||w.rj,"",art(w))) || empty(noData);
}
function sessions(a,limit=Infinity){
 const groups=new Map();
 for(const x of a){
  if(!groups.has(x.session_id))groups.set(x.session_id,[]);
  groups.get(x.session_id).push(x);
 }
 return batch([...groups.values()].slice(0,limit),parts=>{
  const x=parts.at(-1);
  return item("session",x.session_id,x.work.name,stamp(x.d)+" "+clock(x.started)+" · "+new Set(parts.map(p=>p.play)).size+tr(" 条音轨"," tracks"),duration(aggregate(parts)[0]),art(x.work));
 })||empty(noHistory);
}
function rank(a,key,listen=false) {
 const list=group(a,key).slice(0,5);
 return list.map(([name,ws],i)=>`<button class="item" ${action(listen?"heard-"+key:key,name)}><span class="rank">${pad(i+1)}</span><div><strong>${escape(name)}</strong><div class="line"><i style="width:${100*ws.length/list[0][1].length}%"></i></div></div><span>${unit(ws.length)}</span>${arrow}</button>`).join("")||empty(listen&&!a.length?noHistory:noData);
}
function collection(){
 const rated=works.filter(w=>w.rating!=null);
 const values=[works.length,rated.length?(rated.reduce((s,w)=>s+w.rating,0)/rated.length).toFixed(2):"—",group(works,"va").length,group(works,"circle").length];
 $("library").innerHTML=(en?["Works","Avg. rating","Voices","Circles"]:["作品总数","平均评分","声优","社团"]).map((x,i)=>`<div><small>${x}</small><b>${values[i]}</b></div>`).join("");
 tags=group(works,"tags");
 const top=tags.slice(0,6),count=Math.ceil(top.length/2);
 const colors=["#fffa00","#e6e6e6","#282828","#d9d9d9","#626262","#f2f2f2"];
 const rings=Array.from({length:24},(_,i)=>`<circle cx="100" cy="100" r="${25+3*i}"/>`).join("");
 const tree=$("tree"),widths=[];
 tree.innerHTML=top.length?"":empty(noData);
 for(let i=0;i<count;i++){
  const pair=[top[i],top[i+count]].filter(Boolean);
  const column=document.createElement("div");
  column.style.cssText="display:grid;grid-template-columns:minmax(0,1fr);gap:3px;grid-template-rows:"+pair.map(([,ws])=>"minmax(78px,"+ws.length+"fr)").join(" ");
  column.innerHTML=pair.map(([name,ws],j)=>{
   const k=i*2+j;
   return `<button class="cell" ${action("tags",name)} title="${escape(name)}" style="--tile:${colors[k]};--text:${[2,4].includes(k)?"white":"#191919"}">${k?"":'<svg viewBox="0 0 200 200" stroke="currentColor" stroke-width=".45" fill="none">'+rings+'</svg>'}<b>${escape(name)}</b><span>${unit(ws.length)}</span></button>`;
  }).join("");
  tree.append(column);
  widths.push("minmax(24%,"+pair.reduce((s,x)=>s+x[1].length,0)+"fr)");
 }
 tree.style.gridTemplateColumns=widths.join(" ");
 $("ranking").innerHTML=rank(works,"va");
}
function renderRecent(){
 $("recent").innerHTML=recent===0?sessions(rows,5):rank(heard,recent===1?"va":"tags",true);
}
const shades=["#f2f2f2","#d9d9d9","#a8a8a8","#626262","#191919"];
const flows=[];
function listen(){
 rows=historyRows.filter(x=>x.d<period);
 heard=uniqueWorks(rows);
 const [ms,...rest]=aggregate(rows);
 const m=Math.floor(ms/60000);
 [Math.floor(m/60),m%60,...rest].forEach((x,i)=>flows[i].update(x));
 $("listening").firstElementChild.title=duration(ms);
 $("seconds").hidden=ms===0||m>0;
 $("seconds").textContent=duration(ms);
 $("timeValue").hidden=ms>0&&!m;
 plot();
 $("legend").innerHTML=tr("近 30 天　少 ","30 days · Less ")+shades.map(c=>'<i style="background:'+c+'"></i>').join("")+tr(" 多"," More");
 $("first").textContent=stamp(29);
 $("active").textContent=new Set(historyRows.map(x=>x.d)).size+tr(" 天有聆听"," active days");
 $("calendar").innerHTML=days.slice().reverse().map(d=>{
  const ms=aggregate(historyRows.filter(x=>x.d===d))[0],m=ms/60000,tip=stamp(d)+" · "+duration(ms);
  return `<button class="${d<period?"in":""}" aria-label="${tip}" data-hint="${tip}" data-open="day" data-name="${d}" style="--shade:${shades[m===0?0:m<45?1:m<90?2:m<150?3:4]}"></button>`;
 }).join("");
 renderRecent();
}
function plot(){
 const hourly=period===1,n=hourly?24:period;
 const raw=Array.from({length:n},(_,i)=>aggregate(rows.filter(x=>hourly?x.h===i:x.d===n-1-i))[metric]);
 const data=raw.map(v=>metric===0?Math.round(v/6000)/10:v);
 const scale=Math.max(1,Math.ceil(Math.max(...data)/3));
 $("plot").innerHTML=[0,1,2,3].map(i=>`<div class="gridline" style="top:${134-40*i}px"><small>${i*scale}</small></div>`).join("")+data.map((v,i)=>{
  const d=hourly?0:n-1-i,day=hourly?pad(i)+":00":stamp(d);
  const tip=day+" · "+[duration(raw[i]),v+tr(" 次"," sessions"),unit(v)][metric];
  return `<button class="bar" data-hint="${tip}" aria-label="${tip}" ${action(hourly?"hour":"day",hourly?i:d)}>${n===7&&raw[i]?"<b>"+(v||"<0.1")+"</b>":""}<i style="height:${120*v/(3*scale)}px"></i><span>${n===7||i%(hourly?4:6)===0?day:""}</span></button>`;
 }).join("");
}
const statuses=["成功","部分成功","未抓取","失败"];
const names=en?["Success","Partial","Pending","Failed"]:statuses;
const fields=["title","va","circle","tags","date","rating"];
const labels=en?["Official title","Voices","Circle","Tags","Release date","Rating"]:["官方标题","声优","社团","标签","发售日期","评分"];
const missing=i=>works.filter(w=>i===5?w.rating==null:!w[fields[i]]||w[fields[i]].length===0);
function health(){
 const colors=["#191919","#767676","#d9d9d9","#fffa00"];
 const groups=statuses.map(s=>works.filter(w=>w.status===s));
 const count=Math.min(100,works.length);
 let total=0;
 $("waffle").innerHTML=groups.map((a,i)=>{
  const before=total;
  total+=a.length*count/(works.length||1);
  return ('<i style="background:'+colors[i]+'"></i>').repeat(Math.round(total)-Math.round(before));
 }).join("");
 $("states").innerHTML=names.map((s,i)=>`<button class="group tag" ${action("state",i)}><span style="width:12px;height:12px;background:${colors[i]}"></span>${s}　${unit(groups[i].length)}</button>`).join("");
 $("fields").innerHTML=labels.map((f,i)=>{
  const n=works.length?+(100-100*missing(i).length/works.length).toFixed(2):0;
  return `<button ${action("field",i)}><div class="row">${f}<b>${works.length?n+"%":"—"}</b></div><div class="line"><i style="width:${n}%"></i></div></button>`;
 }).join("");
}
const chip=(k,name)=>`<button class="tag" ${action(k,name)}>${escape(name)}</button>`;
function show(type,id="",back=false){
 if(!back)stack.push({type,id,y:dialog.scrollTop});
 const n=Number(id);
 let title="",body="";
 if(["history","day","hour"].includes(type)){
  const a=type==="history"?rows:type==="day"?historyRows.filter(x=>x.d===n):rows.filter(x=>x.h===n);
  const [ms,c,w,t]=aggregate(a);
  title=type==="history"?range():type==="day"?stamp(n):pad(n)+":00 – "+pad(n)+":59";
  body="<p>"+duration(ms)+" · "+c+tr(" 次聆听"," sessions")+" · "+unit(w)+" · "+t+tr(" 次音轨播放"," track plays")+"</p>"+sessions(a);
 }else if(type==="session"){
  const a=historyRows.filter(x=>x.session_id===id),x=a.at(-1);
  title=stamp(x.d)+"　"+clock(x.started);
  const tracks=new Map();
  for(const p of a.slice().reverse())tracks.set(p.play,{name:p.track,ms:(tracks.get(p.play)?.ms||0)+p.elapsed});
  body=worksList([x.work])+"<h3>"+duration(aggregate(a)[0])+"</h3>"+[...tracks.values()].map((v,i)=>`<div class="item"><small>${pad(i+1)}</small><div>${escape(v.name)}</div>${duration(v.ms)}</div>`).join("");
 }else if(type==="work"){
  const w=works.find(w=>w.rj===id)||historyRows.find(x=>x.work.rj===id).work;
  title=w.name;
  body=`<div class="group">${art(w,86)}<div><a href="/?q=${encodeURIComponent(id)}">${escape(id)}</a><p>${labels[5]} ${w.rating?.toFixed(2)??"—"}　${names[statuses.indexOf(w.status)]||"—"}</p></div></div>`;
  for(const k of ["va","circle","tags"])if(w[k].length)body+="<h3>"+labels[fields.indexOf(k)]+'</h3><div class="group">'+w[k].map(s=>chip(k,s)).join("")+"</div>";
  body+="<h3>"+tr("近 30 天","Last 30 days")+"</h3>"+sessions(historyRows.filter(x=>x.work.rj===id));
 }else if(type==="compare"){
  title=tr("收藏与常听","Collection and listening");
  body="<p>"+unit(works.length)+" · "+range()+" "+unit(heard.length)+"</p>";
  const recentCounts=new Map(group(heard,"tags"));
  body+=batch(tags,([t,a])=>item("heard-tags",t,t,tr("收藏 ","Collected ")+unit(a.length),range()+" "+unit(recentCounts.get(t)?.length||0)))||empty(noData);
 }else if(["tags","va","circle","heard-va","heard-tags"].includes(type)){
  const key=type.replace("heard-",""),local=key!==type;
  const a=(local?heard:works).filter(w=>w[key].includes(id));
  title=id;
  if(key!=="circle")body=`<button class="tag" ${action(local?key:"heard-"+key,id)}>${local?tr("查看全部收藏","All collected works"):range()}</button>`;
  for(const k of key==="tags"?["tags","va"]:["tags"]){
   const related=group(a,k).filter(([s])=>k!==key||s!==id).slice(0,6);
   if(related.length)body+="<h3>"+(k==="tags"?tr("常见标签","Common tags"):labels[1])+'</h3><div class="group">'+related.map(([s])=>chip(k,s)).join("")+"</div>";
  }
  body+="<h3>"+(local?range():tr("全部收藏","Collection"))+" · "+unit(a.length)+"</h3>"+worksList(a);
 }else if(type==="settings"){
  title=tr("聆听记录","Listening history");
  body='<p>'+tr("仅保存在本机，长期保留。暂停记录会保留已有历史。","Stored locally until cleared. Pausing keeps previous history.")+'</p><div class="group"><button class="tag" data-setting="'+(data.enabled?"disable":"enable")+'">'+(data.enabled?tr("暂停记录","Pause recording"):tr("开启记录","Enable recording"))+'</button><button class="tag" data-setting="clear">'+tr("清除聆听历史","Clear history")+"</button></div>";
 }else{
  const a=type==="field"?missing(n):works.filter(w=>type==="state"?w.status===statuses[n]:w.status!=="成功");
  title=type==="field"?tr("缺少","Missing ")+labels[n]:type==="state"?names[n]:tr("待处理作品","Needs attention");
  body="<p>"+unit(a.length)+"</p>"+batch(a,w=>item("work",w.rj,w.name,w.va.join(" / "),names[statuses.indexOf(w.status)]||"—"));
 }
 $("back").hidden=stack.length<2;
 $("title").textContent=title;
 $("details").innerHTML=body;
 if(!dialog.open)dialog.showModal();
 $("close").focus({preventScroll:true});
 dialog.scrollTop=0;
}
$("back").onclick=()=>{
 const {y}=stack.pop(),{type,id}=stack.at(-1);
 show(type,id,true);
 dialog.scrollTop=y;
};
$("close").onclick=()=>dialog.close();
dialog.onclose=()=>{stack=[];moreItems=null;};
document.addEventListener("click",e=>{
 const el=e.target.closest("[data-open]");
 if(el){$("tip").hidden=true; show(el.dataset.open,el.dataset.name);}
 if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)dialog.close();
});
$("settings").onclick=()=>show("settings");
$("details").onclick=async e=>{
 if(e.target.hasAttribute("data-more") && moreItems){
  const marker=e.target.previousElementSibling;
  e.target.outerHTML=moreItems();
  marker.nextElementSibling.focus({preventScroll:true});
  return;
 }
 const act=e.target.dataset.setting;
 if(!act||e.target.disabled)return;
 if(act==="clear"&&!confirm(tr("永久清除全部聆听历史？作品和音频文件将保留。","Permanently clear all listening history? Works and audio files will be kept.")))return;
 const buttons=$("details").querySelectorAll("button");
 buttons.forEach(b=>b.disabled=true);
 try{
  const state=await request(act);
  if(state.stale){location.reload();return;}
  channel?.postMessage(state);
  dialog.close();
  await refresh();
 }catch{
  buttons.forEach(b=>b.disabled=false);
  alert(tr("操作未确认，请刷新页面核对。","Could not confirm the change. Reload to check."));
 }
};
async function refresh(){
 data=await request("overview");
 works=data.works;
 const catalog=new Map(works.map((w,i)=>{w.i=i;return [w.rj,w];}));
 const starts=days.map(d=>date(d).getTime());
 const cutoff=starts[29];
 historyRows=data.history.filter(x=>x.started>=cutoff).reverse().map(x=>{
  const work=catalog.get(x.rj)||{rj:x.rj,name:x.rj,i:0,va:[],tags:[],circle:[]};
  return {...x,work,d:days.find(d=>x.started>=starts[d]),h:new Date(x.started).getHours()};
 });
 $("statsContent").hidden=false;
 $("settings").disabled=false;
 $("settings").textContent=data.enabled?tr("聆听记录已开启","Recording on"):tr("聆听记录已暂停","Recording paused");
 $("loadStatus").textContent="";
 collection();
 health();
 listen();
 $("ranking").innerHTML=rank(works,$("creators").lastElementChild.ariaPressed==="true"?"circle":"va");
}
async function init(){
 $("loadStatus").textContent=I18n.t("stats.loading");
 token=(await (await fetch("/api/session",{cache:"no-store"})).json()).token;
 $("listening").innerHTML=(en?["Listening time","Sessions","Works heard","Track plays"]:["聆听时长","聆听次数","听过作品","音轨播放"]).map((x,i)=>`<div><small>${x}</small>${i?'<b><span class="num"></span></b>':'<b id="timeValue"><span class="num"></span><em>'+tr("时","h")+'</em><span class="num"></span><em>'+tr("分","m")+'</em></b><b hidden id="seconds"></b>'}</div>`).join("");
 for(const el of document.querySelectorAll(".num"))flows.push(NumberFlow.mount(el));
 seg("dates",en?["Today","7 days","30 days"]:["今天","近 7 天","近 30 天"],1,i=>{period=[1,7,30][i];listen();});
 seg("creators",[labels[1],labels[2]],0,i=>$("ranking").innerHTML=rank(works,i?"circle":"va"));
 seg("metrics",en?["Min","Sessions","Works"]:["时长 (分)","次数","作品"],0,i=>{metric=i;plot();});
 seg("recents",en?["Recent","Voices","Tags"]:["最近在听","常听声优","常听标签"],0,i=>{recent=i;renderRecent();});
 await refresh();
}
if(channel)channel.onmessage=()=>location.reload();
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
init().catch(()=>$("loadStatus").textContent=tr("无法读取概览，请刷新重试。","Unable to load overview. Reload to retry."));
})();
