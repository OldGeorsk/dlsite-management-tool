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
const stamp=t=>'00:'+String(Math.floor(t)).padStart(2,'0');
let index=1, last=-1;
const groups=['WAV','MP3','特典'];
$('.tracks').innerHTML=groups.map((g,k)=>`<details ${k===0?'open':''}><summary>${g}　/　${k===2?1:5}</summary>${names.slice(0,k===2?1:5).map((n,i)=>`<button class="track">0${i+1}　${k===2?'おまけ':n}<small>00:30</small></button>`).join('')}</details>`).join('');
const tracks=[...document.querySelectorAll('.track')];
function sync(){
  $('#seek').value=audio.currentTime;
  $('#elapsed').textContent=stamp(audio.currentTime);
  const row=Math.min(5,Math.floor(audio.currentTime/5));
  if(last===row)return;
  last=row;
  [...lyrics.children].forEach((line,i)=>{
    line.classList.toggle('active',i===row);
    if(i===row)lyrics.scrollTop+=line.getBoundingClientRect().top-lyrics.getBoundingClientRect().top+(line.offsetHeight-lyrics.clientHeight)/2;
  });
}
function subtitles(){
  const mode=$('#subs').selectedIndex;
  lyrics.replaceChildren();
  if(mode!==3)cues.forEach(([jp,zh],i)=>{
    const line=document.createElement('button');
    line.className='line';
    line.innerHTML='<time>'+stamp(i*5)+'</time>'+(mode===1?'':'<strong>'+jp+'</strong>')+(mode===2?'':'<span>'+zh+'</span>');
    line.onclick=()=>jump(i*5);
    lyrics.append(line);
  });
  last=-1;sync();
}
function select(i,start=true){
  index=(i+tracks.length)%tracks.length;
  tracks.forEach((btn,j)=>btn.classList.toggle('active',j===index));
  const btn=tracks[index];
  btn.parentElement.open=true;
  $('#current').textContent=groups[Math.floor(index/5)]+'　/　'+btn.firstChild.textContent;
  URL.revokeObjectURL(audio.src);
  audio.src=fixture(index);
  audio.playbackRate=parseFloat($('#speed').value);
  if(start)audio.play();
  sync();
}
function jump(t){audio.currentTime=Math.max(0,Math.min(30,t));sync()}
tracks.forEach((btn,i)=>btn.onclick=()=>select(i));
$('#play').onclick=()=>audio.paused?audio.play():audio.pause();
audio.onplay=()=>$('#play').textContent='Ⅱ';
audio.onpause=()=>$('#play').textContent='▶';
audio.ontimeupdate=sync;
audio.volume=.35;
$('#volume').oninput=e=>audio.volume=e.target.value/100;
$('#speed').onchange=e=>audio.playbackRate=parseFloat(e.target.value);
$('#subs').onchange=subtitles;
$('#seek').oninput=e=>jump(+e.target.value);
$('#prev').onclick=()=>select(index-1);
$('#next').onclick=()=>select(index+1);
$('#back').onclick=()=>jump(audio.currentTime-10);
$('#forward').onclick=()=>jump(audio.currentTime+10);
modal.onkeydown=e=>{
  if(e.key==='Escape')e.preventDefault();
};
modal.oncancel=e=>e.preventDefault();
modal.onclose=()=>audio.pause();
$('#exitPlayer').onclick=()=>{audio.pause();modal.close();$('#openPlayer').focus()};
$('#openPlayer').onclick=()=>{modal.showModal();subtitles()};
for(const btn of document.querySelectorAll('nav button'))btn.onclick=()=>{
  modal.className=btn.dataset.mode;
  for(const item of btn.parentElement.children)item.setAttribute('aria-pressed',item===btn);
  subtitles();
};
select(1,false);
$('#openPlayer').click();
const cover = $('#cover');
if (cover) {
  let treeScroll = 0;
  cover.title = cover.getAttribute('aria-label');
  cover.onclick = () => {
    const expand = modal.classList.contains('c');
    const tree = $('.tracks');
    if (expand) treeScroll = tree.scrollTop;
    modal.className = expand ? 'a' : 'c';
    if (!expand) tree.scrollTop = treeScroll;
    $('#viewName').textContent = expand ? '沉浸聆听' : '文件浏览';
    cover.title = expand ? '返回文件列表' : '进入沉浸模式';
    cover.setAttribute('aria-label', cover.title);
    last = -1;
    sync();
  };
} else {
  $('button[data-mode="'+(['b','c'].includes(location.hash.slice(1))?location.hash.slice(1):'a')+'"]').click();
}
jump(10);

