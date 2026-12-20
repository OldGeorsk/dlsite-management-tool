const $ = s => document.querySelector(s);
const modal = $('dialog'), audio = new Audio(), lyrics = $('.lyrics');
const names = ['湖畔の駅','雨の音','夜の散歩','星を数えて','朝の光'];
const cues = [
  ['静かだね。','好安静啊。'],['風の音、聞こえる？','听见风声了吗？'],
  ['湖が少しずつ見えてきた。','慢慢能看见湖面了。'],['ここで、ひと休みしよう。','在这里歇一会儿吧。'],
  ['もうすぐ夜が明けるよ。','天快亮了。'],['一緒に朝日を待とう。','一起等日出吧。']
];
$('#rows').innerHTML = [...names,...names].map((n,i)=>'<p>RJ012345'+(67+i)+'　　　'+(i?n:'霧の湖畔、夜明けまで')+'</p>').join('');
// Generate a small PCM fixture locally so file:// needs no server or codec library.
function fixture(track){
  const rate=16000, size=rate*30*2, buffer=new ArrayBuffer(size+44), v=new DataView(buffer);
  const tag=(offset,text)=>[...text].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt()));
  tag(0,'RIFF'); tag(8,'WAVEfmt '); tag(36,'data');
  for(const [i,n] of [[4,size+36],[16,16],[24,rate],[28,rate*2],[40,size]]) v.setUint32(i,n,true);
  for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]]) v.setUint16(i,n,true);
  let rain=0;
  for(let i=0;i<size/2;i++){
    const t=i/rate, phase=t%2.5, hz=[330,392,494,587,440][(Math.floor(t/2.5)+track)%5];
    rain=rain*.94+Math.random()-.5;
    const tone=Math.sin(2*Math.PI*hz*t)*Math.min(1,phase*30)*Math.exp(-2.2*phase);
    v.setInt16(44+i*2, tone*7400+rain*850,true);
  }
  return URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
}
const local = window.previewTrack;
const sample = cues.map(([ja,zh],i)=>({ja,zh,start:i*5,end:i*5+5}));
const library = [{name:'湖畔の駅 · 双语',rows:sample,url:fixture(1),at:10}];
if(local) library.unshift({name:'Track03 · Local',rows:Subtitles.parse('track.srt',local.text),url:local.url,at:33.94});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const follow = $('#follow');
const swap=document.createElement('button');
swap.textContent='⇅';
swap.ariaLabel='互换双语顺序';
swap.hidden=true;
$('#subs').before(swap);
let reverse=false;
swap.onclick=()=>{reverse=!reverse;render()};
let current, rows=[], lines=[], focus=-1, active=-1, free=false, motion, timer;
const stamp = t => [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');

function center(animate) {
  cancelAnimationFrame(motion);
  if(free || !lines.length) return;
  const line=lines[focus];
  const from=lyrics.scrollTop;
  const delta=line.offsetTop+(line.offsetHeight-lyrics.clientHeight)/2-from;
  if(!animate || reduced.matches || Math.abs(delta)>lyrics.clientHeight) {
    lyrics.scrollTop=from+delta;
    return;
  }
  const start=performance.now();
  function frame(now) {
    const t=Math.max(0,Math.min(1,(now-start)/240));
    lyrics.scrollTop=from+delta*(1-(1-t)**3);
    if(t<1) motion=requestAnimationFrame(frame);
  }
  motion=requestAnimationFrame(frame);
}
function layout(){
  if(!lines.length)return;
  lyrics.style.paddingTop=Math.max(0,(lyrics.clientHeight-lines[0].offsetHeight)/2)+'px';
  lyrics.style.paddingBottom=Math.max(0,(lyrics.clientHeight-lines.at(-1).offsetHeight)/2)+'px';
  center(false);
}
function sync(force=false,animate=true){
  const t=audio.currentTime;
  $('#elapsed').textContent=stamp(t);
  $('#seek').value=t;
  if(!rows.length)return;
  let low=0,high=rows.length;
  while(low<high){
    const mid=(low+high)>>1;
    if(rows[mid].start<=t)low=mid+1;else high=mid;
  }
  const next=Math.max(0,low-1);
  const playing=low && t<rows[next].end?next:-1;
  if(!force && next===focus && playing===active)return;
  const old=focus;
  focus=next;active=playing;
  const update=i=>{
    const line=lines[i];
    if(!line)return;
    const distance=Math.abs(i-focus);
    line.className='line '+(['center','near1','near2'][distance]||'')+(i===active?' active':'');
  };
  for(let d=-2;d<=2;d++){update(old+d);update(focus+d)}
  if(force || old!==focus)center(animate);
}
function browse(){
  if(!lines.length)return;
  cancelAnimationFrame(motion);
  free=true;
  follow.hidden=false;
  lyrics.classList.add('free');
}
function resume(animate=true){
  free=false;
  follow.hidden=true;
  lyrics.classList.remove('free');
  sync(true,animate);
}
function jump(t,animate=true){
  audio.currentTime=Math.max(0,Math.min(audio.duration||0,t));
  resume(animate);
}
follow.onclick=()=>resume();
lyrics.addEventListener('wheel',browse,{passive:true});
lyrics.onpointerdown=e=>{if(e.target===lyrics || e.pointerType==='touch')browse()};
lyrics.onkeydown=e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End','Tab'].includes(e.key))browse()};
new ResizeObserver(layout).observe(lyrics);
function render(){
  const mode=$('#subs').value;
  swap.hidden=mode!=='dual';
  rows=mode==='off'?[]:current.rows;
  lyrics.replaceChildren();
  lyrics.style.paddingBlock='0';
  focus=active=-1;
  lines=rows.map(row=>{
    const line=document.createElement('button');
    line.className='line';
    const main=document.createElement('strong');
    main.textContent=row.text || (mode==='zh'||(mode==='dual'&&reverse)?row.zh:row.ja);
    line.append(main);
    if(mode==='dual'){
      const sub=document.createElement('span');
      sub.textContent=reverse?row.ja:row.zh;
      line.append(sub);
    }
    line.onclick=()=>jump(row.start);
    lyrics.append(line);
    return line;
  });
  resume(false);layout();
}
function select(item){
  current=item;
  audio.pause();
  audio.src=item.url;
  audio.playbackRate=parseFloat($('#speed').value);
  $('#current').textContent=item.name;
  $('footer small').textContent=item===library[0] && local?'本地试听':'合成试听';
  $('.album h2').textContent=item.name;
  $('.album small').textContent=item===library[0] && local?'SEあり / MP3':'凪音制作室 / RJ01234567';
  for(const entry of library)entry.button.classList.toggle('active',entry===item);
  const menu=$('#subs');
  menu.replaceChildren();
  if(item.rows===sample)menu.add(new Option('双语字幕','dual'));
  menu.add(new Option('中文','zh'));
  if(item.rows===sample)menu.add(new Option('日本語','ja'));
  menu.add(new Option('关闭字幕','off'));
  audio.onloadedmetadata=()=>{
    $('#seek').max=audio.duration;
    $('section time:last-child').textContent=stamp(audio.duration);
    audio.currentTime=item.at;
    render();
  };
}
for(const entry of library){
  const btn=document.createElement('button');
  btn.className='track';
  btn.textContent=entry.name;
  btn.onclick=()=>select(entry);
  $('.tracks').append(btn);
  entry.button=btn;
}
audio.onerror=()=>{$('footer small').textContent='音频不可用'};
audio.onplay=()=>{
  $('#play').textContent='Ⅱ';
  function tick(){sync();if(!audio.paused)timer=requestAnimationFrame(tick)}
  tick();
};
audio.onpause=()=>{cancelAnimationFrame(timer);$('#play').textContent='▶';sync()};
audio.volume=.35;
$('#volume').oninput=e=>audio.volume=e.target.value/100;
$('#speed').onchange=e=>audio.playbackRate=parseFloat(e.target.value);
$('#play').onclick=()=>audio.paused?audio.play():audio.pause();
$('#subs').onchange=render;
$('#seek').oninput=e=>jump(+e.target.value,false);
$('#forward').onclick=()=>jump(audio.currentTime+10,false);
$('#back').onclick=()=>jump(audio.currentTime-10,false);
$('#prev').onclick=$('#next').onclick=()=>select(library.find(s=>s!==current)||current);
modal.oncancel=e=>e.preventDefault();
$('#exitPlayer').onclick=()=>{audio.pause();modal.close()};
$('#openPlayer').onclick=()=>{modal.showModal();layout()};
$('#cover').onclick=()=>{
  modal.className=modal.className==='c'?'a':'c';
  $('#viewName').textContent=modal.className==='a'?'沉浸聆听':'文件浏览';
  $('#cover').ariaLabel=modal.className==='a'?'返回文件浏览':'进入沉浸模式';
  layout();
};
modal.showModal();
select(library[0]);
