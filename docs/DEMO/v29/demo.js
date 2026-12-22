(() => {
  const $ = id => document.getElementById(id);
  const names = ['雨宿りの喫茶店','深夜の図書室','夏の終わり、海辺の駅','森の小さな診療所','おやすみ、また明日','月夜の散歩道','風鈴の鳴る縁側','星を数える夜','雪解けの朝','猫と休日','放課後の音楽室','遠い灯台'];
  const circles = ['白昼堂','音の庭','青い街','夜舟レコード','木漏れ日'];
  const shelves = ['全部作品','雨音','睡前','自然声'];
  const tracks = ['01　序章','02　ひと休み','03　おやすみ'];
  const works = Array.from({length:36}, (_,i)=>({
    i, title:names[i%12]+['',' Ⅱ',' 番外編'][Math.floor(i/12)], circle:circles[i%5],
    rj:'RJ'+(120875-i), shelf:i%3+1
  }));
  const lines = [
    ['今日はお疲れさま。','今天辛苦啦。'],['少し、ここで休んでいこう。','在这里稍微歇一会儿吧。'],
    ['窓の外、雨の音が聞こえる？','听得见窗外的雨声吗？'],['ゆっくり目を閉じて。','慢慢闭上眼睛。'],
    ['明日のことは、明日になってから考えよう。','明天的事，就等明天再想吧。'],['おやすみなさい。','晚安。']
  ];
  const modes = {dual:'双语',zh:'中文',ja:'日文',off:'字幕关'};
  const s = {playing:true, time:126, duration:768, mode:'dual',size:18};
  let current=0, track=1, selected=-1, page=0, shelf=0, reverse=false, grid=false;
  let variant, last=performance.now();
  const full=$('full'), stage=$('stage'), views={};
  const stamp=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
  function cover(i) {
    const sky=['#1f1f1f','#d9d9d9','#626262','#191919','#f2f2f2'][i%5];
    let ridges='';
    for(let k=0;k<4;k++){
      let d='M0 108';
      for(let x=0;x<=160;x+=2) d+=' L'+x+' '+(52+12*k+10*Math.sin(x/27+i+k)+6*Math.sin(x/11+k*i)+2*Math.cos(x*i+2*k));
      ridges+='<path d="'+d+' V108Z" fill="'+['#aaa','#767676','#383838','#141414'][k]+'"/>';
    }
    return `<svg class="cover" viewBox="0 0 160 108" aria-hidden="true"><rect width="160" height="108" fill="${sky}"/><circle cx="${36+i*53%90}" cy="${28+i*19%27}" r="${16+i%4*5}" fill="${i%3?'#fff':'#fffa00'}"/>${ridges}<text x="9" y="99" fill="white" font-size="10" font-family="monospace">SOUND / ${String(i+1).padStart(2,'0')}</text></svg>`;
  }
  function browse(reset=false) {
    const q=$('query').value.trim().toLowerCase();
    const items=works.filter(w=>(!shelf||shelf===w.shelf)&&(w.title+w.circle+w.rj).toLowerCase().includes(q));
    if(reverse) items.reverse();
    if(reset) {page=0;$('scroller').scrollTop=0;}
    $('results').className=grid?'grid':'';
    $('results').innerHTML=items.slice(page*12,page*12+12).map(w=>`
      <button class="work ${selected===w.i?'selected':''}" data-id="${w.i}">${cover(w.i)}
      <span><b>${w.title} ${current===w.i?'<span class="now">'+(s.playing?'播放中':'已暂停')+'</span>':''}</b><small>${w.rj}　/　${w.circle}</small></span>
      <small>${shelves[w.shelf]}</small><em>${w.i%2?'FLAC':'WAV'}　03</em></button>`).join('')||'<p>未找到匹配的作品</p>';
    $('pages').innerHTML=`共 ${items.length} 部作品<span>${page+1} / ${Math.ceil(items.length/12)||1}</span><button aria-label="上一页" ${page?'':'disabled'}>‹</button><button aria-label="下一页" ${items.length>(page+1)*12?'':'disabled'}>›</button>`;
    $('pages').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{page+=i?1:-1;browse();$('scroller').scrollTop=0;});
    $('list').setAttribute('aria-pressed',!grid);
    $('gallery').setAttribute('aria-pressed',grid);
  }
  function detail(i) {
    selected=i;
    $('detail').hidden=i<0;
    if(i>=0){
      const w=works[i];
      $('detail').innerHTML=`<button id="closeDetail">关闭详情 ×</button>${cover(i)}<h3>${w.title}</h3><small>${w.circle} / ${w.rj}</small><h4>音轨</h4>`+
        tracks.map(t=>'<button class="track">▶　'+t+'</button>').join('');
      $('closeDetail').onclick=()=>{detail(-1);document.querySelector('[data-id="'+i+'"]')?.focus({preventScroll:true});};
      $('detail').querySelectorAll('.track').forEach((b,n)=>b.onclick=()=>{
        if(current!==i||track!==n){current=i;track=n;s.time=0;s.duration=568+100*n+i*7;}
        s.playing=true;last=performance.now();browse();show();act('expand');
      });
    }
    browse();
  }
  $('results').onclick=e=>{const row=e.target.closest('.work');if(row){detail(+row.dataset.id);$('closeDetail').focus({preventScroll:true});}};
  $('sources').insertAdjacentHTML('beforeend',shelves.map((name,i)=>`<button aria-pressed="${i===0}">${name}</button>`).join(''));
  const sources=$('sources').querySelectorAll('button');
  sources.forEach((b,i)=>b.onclick=()=>{shelf=i;sources.forEach(el=>el.setAttribute('aria-pressed',el===b));browse(true);});
  $('query').oninput=()=>browse(true);
  $('sort').onclick=()=>{reverse=!reverse;$('sort').textContent='编号 '+(reverse?'↑':'↓');browse(true);};
  $('list').onclick=()=>{grid=false;browse();};
  $('gallery').onclick=()=>{grid=true;browse();};
  function render(){
    if(current<0)return;
    s.title=works[current].title;s.track=tracks[track];
    const [ja,zh]=lines[(Math.floor(s.time/4)+current+track-1+lines.length)%lines.length];
    s.ja=['dual','ja'].includes(s.mode)?ja:'';
    s.zh=['dual','zh'].includes(s.mode)?zh:'';
    views[variant].draw(s);
    $('status').textContent=s.playing?'模拟播放':'已暂停';
    if(!full.open)return;
    $('lyrics').textContent=[s.ja,s.zh].filter(Boolean).join('\n');
    $('lyrics').style.fontSize=s.size+4+'px';
    $('progress').max=s.duration;$('progress').value=s.time;
    $('clock').textContent=stamp(s.time);$('end').textContent=stamp(s.duration);
    full.querySelector('[data-action=toggle]').textContent=s.playing?'暂停':'播放';
    full.querySelector('[data-action=mode]').textContent=modes[s.mode];
  }
  function show(){
    for(const [key,v] of Object.entries(views))v.nodes.forEach(n=>n.hidden=key!==variant||current<0);
    $('open').hidden=current<0||variant==='a';
    if(current<0)$('status').textContent='已停止';
    render();
  }
  function dockMotion(direction){
    const rect=document.querySelector('.a-dock').getBoundingClientRect();
    full.style.setProperty('--dx',rect.left+rect.width/2-innerWidth/2+'px');
    full.style.setProperty('--dy',rect.top+rect.height/2-innerHeight/2+'px');
    full.className=direction;
  }
  async function minimize(){
    if(variant==='a'){
      dockMotion('to-dock');
      await Promise.allSettled(full.getAnimations().map(animation=>animation.finished));
    }
    full.close();
    full.className='';
    const trigger=variant==='a'?document.querySelector('[data-do=expand]'):$('open');
    trigger.focus({preventScroll:true});
  }
  function act(action,value){
    if(full.classList.contains('to-dock'))return;
    switch(action){
      case 'expand':
        $('album').innerHTML=cover(current)+'<div><small>'+works[current].circle+'</small><h2>'+works[current].title+'</h2>'+s.track+'</div>';
        full.showModal();
        if(variant==='a')dockMotion('from-dock');
        break;
      case 'mini':minimize();return;
      case 'stop':s.playing=false;current=-1;full.close();full.className='';show();browse();$('query').focus();return;
      case 'toggle':if(s.time>=s.duration)s.time=0;s.playing=!s.playing;browse();break;
      case 'back':case 'forward':case 'seek':s.time=Math.min(s.duration,Math.max(0,action==='seek'?+value:s.time+(action==='back'?-10:10)));break;
      case 'mode':s.mode=Object.keys(modes)[(Object.keys(modes).indexOf(s.mode)+1)%4];break;
      case 'smaller':case 'bigger':s.size=Math.min(26,Math.max(14,s.size+(action==='bigger'?2:-2)));break;
    }
    last=performance.now();render();
  }
  $('open').onclick=()=>act('expand');
  full.onclick=e=>{if(e.target.dataset.action)act(e.target.dataset.action);};
  full.oncancel=e=>{e.preventDefault();act('mini');};
  $('progress').oninput=e=>act('seek',e.target.value);
  const tabs=document.querySelectorAll('[data-v]');
  function choose(key){
    variant=key;
    if(!views[key]){
      const dock=document.createElement('div'),side=document.createElement('div');
      $('docks').append(dock);$('sides').append(side);
      const old=[...stage.children];
      const draw=window.variants[key]({dock,side,stage,act});
      views[key]={draw,nodes:[dock,side,...[...stage.children].filter(n=>!old.includes(n))]};
    }
    tabs.forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===key));
    show();
    const url=new URL(location.href);url.searchParams.set('variant',key);
    try{history.replaceState(null,'',url);}catch{location.hash=key;}
  }
  tabs.forEach(b=>b.onclick=()=>choose(b.dataset.v));
  document.addEventListener('keydown',e=>{
    if(full.open||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    if(e.key==='Escape'&&selected>=0){$('closeDetail').click();return;}
    if(e.target.closest('input,select,textarea,[role=separator],[contenteditable]'))return;
    if(e.key==='/'){e.preventDefault();$('query').focus();}
    if(['ArrowLeft','ArrowRight'].includes(e.key))choose('abc'[('abc'.indexOf(variant)+(e.key==='ArrowRight'?1:2))%3]);
    if(['ArrowUp','ArrowDown'].includes(e.key)&&!e.target.closest('#docks,#sides,.mini-b')){
      const rows=[...document.querySelectorAll('.work')];
      const index=rows.findIndex(r=>+r.dataset.id===selected);
      const row=rows[Math.max(0,index+(e.key==='ArrowDown'?1:-1))];
      if(row){e.preventDefault();detail(+row.dataset.id);document.querySelector('.selected').focus();}
    }
  });
  browse();
  const initial=location.hash.slice(1)||new URLSearchParams(location.search).get('variant');
  choose(['a','b','c'].includes(initial)?initial:'a');
  setInterval(()=>{
    const now=performance.now();
    if(s.playing){
      s.time=Math.min(s.duration,s.time+(now-last)/1000);
      if(s.time>=s.duration){s.playing=false;browse();}
      render();
    }
    last=now;
  },200);
})();
