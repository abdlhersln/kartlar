'use strict';
const $=s=>document.querySelector(s), app=$('#app');
const KIND={all:'Hepsi',noun:'İsim',verb:'Fiil',adj:'Sıfat',other:'Kalıp',sentence:'Cümle'};
const G=['Yeni','Bilmediklerim','Bildiklerim'];
const DEF={dir:'de',size:20,quiz:false,pic:true,kind:'all'};
let db,cards=[],byId=new Map(),prog={},cfg={...DEF},S=null,urls=[],tab='home';

/* ---------- storage ---------- */
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('kartlar',1);
  r.onupgradeneeded=()=>{for(const s of['kv','img','prog'])r.result.createObjectStore(s)};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=(stores,mode,fn)=>new Promise((ok,no)=>{const t=db.transaction(stores,mode);const out=fn(t);t.oncomplete=()=>ok(out&&out.result);t.onerror=t.onabort=()=>no(t.error)});
const get=(s,k)=>tx([s],'readonly',t=>t.objectStore(s).get(k));
const put=(s,k,v)=>tx([s],'readwrite',t=>t.objectStore(s).put(v,k));
const saveCfg=()=>put('kv','cfg',cfg);
const grp=id=>prog[id]?prog[id].g:0;
async function setGroup(id,g,seen){
  if(g===0){delete prog[id];await tx(['prog'],'readwrite',t=>t.objectStore('prog').delete(id));return}
  const o=prog[id]||{n:0};prog[id]={g,n:o.n+(seen?1:0),t:Date.now()};await put('prog',id,prog[id]);
}
async function loadAll(){
  cards=await get('kv','cards')||[];byId=new Map(cards.map(c=>[c.id,c]));cfg={...DEF,...(await get('kv','cfg')||{})};prog={};
  await tx(['prog'],'readonly',t=>{t.objectStore('prog').openCursor().onsuccess=e=>{const c=e.target.result;if(c){prog[c.key]=c.value;c.continue()}}});
}

/* ---------- import / backup ---------- */
async function importFile(f){
  const head=new Uint8Array(await f.slice(0,8).arrayBuffer());
  if(String.fromCharCode(...head.slice(0,4))==='DKRT'){
    const len=new DataView(head.buffer).getUint32(4,true), d=JSON.parse(await f.slice(8,8+len).text()), base=8+len;
    const list=[...new Map(d.cards.filter(c=>c.img).map(c=>[c.img[0],c.img])).values()];
    const end=list.reduce((m,[o,n])=>Math.max(m,o+n),0);
    if(f.size<base+end)throw Error('Dosya eksik inmiş. Tekrar indirip dene.');
    const stamp=Date.now()+'-';
    for(let i=0;i<list.length;i+=60){
      const part=await Promise.all(list.slice(i,i+60).map(async([o,n])=>[stamp+o,await f.slice(base+o,base+o+n).arrayBuffer()]));
      await tx(['img'],'readwrite',t=>{for(const[k,v]of part)t.objectStore('img').put(v,k)});
      const el=$('#pct');if(el)el.textContent='%'+Math.round(100*Math.min(1,(i+60)/list.length));
    }
    for(const c of d.cards)if(c.img)c.img=stamp+c.img[0];
    await put('kv','cards',d.cards);
    await tx(['img'],'readwrite',t=>{const s=t.objectStore('img');s.openKeyCursor().onsuccess=e=>{const c=e.target.result;if(c){if(!String(c.key).startsWith(stamp))s.delete(c.key);c.continue()}}});
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
    await loadAll();return cards.length+' kart yüklendi';
  }
  let b;try{b=JSON.parse(await f.text())}catch(e){throw Error('Bu dosya bir kart dosyası değil.')}
  if(!b||b.app!=='kartlar'||typeof b.prog!=='object')throw Error('Bu dosya bir kart dosyası değil.');
  await tx(['prog'],'readwrite',t=>{for(const[k,v]of Object.entries(b.prog))if(v&&(v.g===1||v.g===2))t.objectStore('prog').put({g:v.g,n:+v.n||0,t:+v.t||0},k)});
  await loadAll();return 'Yedek geri yüklendi';
}
async function backup(){
  const name='kartlar-yedek-'+new Date().toISOString().slice(0,10)+'.json';
  const f=new File([JSON.stringify({app:'kartlar',prog})],name,{type:'application/json'});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('#file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const deck=/\.deck$/i.test(f.name)||f.size>3e6;
  if(deck){$('#tabs').hidden=true;app.className='';app.replaceChildren(el('h1','','Kartlar yükleniyor'),el('p','mut','Bitene kadar uygulamayı kapatma.'),Object.assign(el('p','w','%0'),{id:'pct',style:'font-size:44px'}))}
  try{const m=await importFile(f);go('home');toast(m)}catch(err){cards.length?go('set'):go('home');toast(err&&err.name==='QuotaExceededError'?'Telefonda yeterli yer yok.':(err&&err.message)||'Yüklenemedi')}
};

/* ---------- helpers ---------- */
function el(t,c,x){const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function btn(c,x,f){const b=el('button',c,x);b.type='button';b.onclick=f;return b}
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),2600)}
const color=c=>`var(--${c.kind==='noun'?c.art:c.kind==='verb'?'verb':'other'})`;
const bare=s=>s.replace(/\/ (der|die|das) /g,'/ ');
function speak(s){
  if(!('speechSynthesis'in window))return toast('Bu cihazda ses yok');
  s=s.replace(/\([^)]*\)/g,' ').replace(/\bjdm\./g,'jemandem').replace(/\bjdn\./g,'jemanden').replace(/\bjds\./g,'jemandes').replace(/\betw\./g,'etwas').replace(/\s*\/\s*/g,', ').replace(/\+/g,' ');
  const u=new SpeechSynthesisUtterance(s);u.lang='de-DE';u.rate=.9;
  const v=speechSynthesis.getVoices().find(v=>/^de[-_]DE/i.test(v.lang));if(v)u.voice=v;
  speechSynthesis.cancel();speechSynthesis.speak(u);
}
const pool=(g,k=cfg.kind)=>cards.filter(c=>grp(c.id)===g&&(k==='all'||c.kind===k));
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}
const fold=s=>s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/ß/g,'ss');

/* ---------- card ---------- */
function word(c,hide){
  const n=c.de.length,h=el('p','w');h.lang='de';h.style.fontSize=(n<13?40:n<22?33:n<40?27:22)+'px';
  if(c.kind==='noun'&&c.art&&!hide)h.append(el('span','',c.art),' ');
  h.append(hide?bare(c.de):c.de);return h;
}
const look=c=>c.kind==='noun'?c.art:c.kind==='verb'||c.kind==='sentence'?c.kind:'plain';
const glyphs=t=>typeof Intl!=='undefined'&&Intl.Segmenter?[...new Intl.Segmenter().segment(t)].filter(x=>x.segment.trim()).length:[...t].length;
function picture(c,box){
  const p=el('div','pic');box.append(p);
  if(!c.img){const t=c.emoji||(c.kind==='sentence'?'💬':''),n=glyphs(t);if(!t)return p.remove();p.classList.add('emo');p.textContent=t;p.style.setProperty('--n',Math.max(2.4,n*1.32));return}
  const back=el('img','blur'),i=el('img');back.alt=i.alt='';i.draggable=back.draggable=false;p.append(back,i);
  get('img',c.img).then(b=>{if(!b)return p.remove();const u=URL.createObjectURL(new Blob([b],{type:'image/webp'}));urls.push(u);back.src=i.src=u});
}
function face(c,back){
  while(urls.length>4)URL.revokeObjectURL(urls.shift());
  const de=cfg.dir==='de',hide=!back&&c.kind==='noun'&&(cfg.quiz||!de);
  const f=el('div','face k-'+(hide?'plain':look(c)));
  if(back||cfg.pic)picture(c,f);
  if(!back){
    if(de){f.append(word(c,hide));if(hide)f.append(el('p','hint','der, die, das?'))}
    else{f.append(el('p','tr',c.tr));if(c.en)f.append(el('p','en',c.en))}
    f.append(el('p','hint','Cevap için karta dokun'));return f;
  }
  f.append(word(c));
  if(c.kind==='sentence'){f.append(el('p','satz',c.tr),el('p','hint','Satz · cümle'));return f}
  const sub=c.pl?'Plural: '+c.pl:[c.praet,c.perf].filter(Boolean).join(' · ');if(sub)f.append(el('p','forms',sub));
  f.append(el('p','tr',c.tr));if(c.en)f.append(el('p','en',c.en));
  if(c.ex){const x=el('p','ex','„'+c.ex+'“');x.lang='de';f.append(x)}
  return f;
}
const say=c=>{const b=btn('say','🔊',()=>speak((c.kind==='noun'?c.art+' ':'')+c.de+(c.ex?'. '+c.ex:'')));b.setAttribute('aria-label','Almancasını dinle');return b};

/* ---------- study ---------- */
function start(g,ids){
  let q=ids?ids.map(i=>byId.get(i)).filter(Boolean):pool(g);
  if(!ids)q=g===0?shuffle(q):shuffle(q).sort((a,b)=>prog[a.id].t-prog[b.id].t);
  const left=q.length;if(!ids&&cfg.size)q=q.slice(0,cfg.size);if(ids)shuffle(q);
  if(!q.length)return;
  S={g,q,i:0,back:false,log:[],left};study();
}
let busy=false;
function study(){
  busy=false;$('#tabs').hidden=true;app.className='study';app.scrollTop=0;
  if(S.i>=S.q.length)return done();
  const c=S.q[S.i],top=el('div','top'),undo=btn('','Geri al',async()=>{const l=S.log.pop();if(!l)return;
    if(l.old){prog[l.id]=l.old;await put('prog',l.id,l.old)}else await setGroup(l.id,0);S.i--;S.back=false;study()});
  undo.disabled=!S.log.length;top.append(btn('','Kapat',()=>go('home')),el('div','mid',(S.i+1)+' / '+S.q.length),undo);
  const st=el('div','stage'),f=face(c,S.back);st.append(f);if(S.back)st.append(say(c));f.tabIndex=0;f.setAttribute('role','button');f.setAttribute('aria-label','Kartı çevir');
  const flip=()=>{S.back=!S.back;study()};
  f.onkeydown=e=>{if(e.target===f&&(e.key===' '||e.key==='Enter')){e.preventDefault();flip()}};
  let x0,y0,dx=0,drag=false;
  f.onpointerdown=e=>{if(e.target.closest('button'))return;x0=e.clientX;y0=e.clientY;dx=0;drag=true};
  f.onpointermove=e=>{if(!drag)return;dx=e.clientX-x0;if(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(e.clientY-y0)){try{f.setPointerCapture(e.pointerId)}catch(_){}f.style.transform=`translateX(${dx}px) rotate(${dx/28}deg)`;f.dataset.s=dx>50?'y':dx<-50?'n':''}};
  f.onpointerup=e=>{if(!drag)return;drag=false;const dy=Math.abs(e.clientY-y0);
    if(Math.abs(dx)>90&&Math.abs(dx)>dy)return answer(dx>0?2:1);f.style.transform='';f.dataset.s='';if(Math.abs(dx)<8&&dy<8)flip()};
  f.onpointercancel=()=>{drag=false;f.style.transform='';f.dataset.s=''};
  const a=el('div','ans');a.append(btn('no','Bilmiyorum',()=>answer(1)),btn('yes','Biliyorum',()=>answer(2)));
  app.replaceChildren(top,st,a);
}
async function answer(g){
  if(busy)return;busy=true;const c=S.q[S.i];S.log.push({id:c.id,g,old:prog[c.id]&&{...prog[c.id]}});
  try{await setGroup(c.id,g,true)}catch(e){toast('Kaydedilemedi, telefonda yer kalmamış olabilir')}
  S.i++;S.back=false;study();
}
function done(){
  $('#tabs').hidden=false;app.className='';mark('home');
  const no=S.log.filter(l=>l.g===1).map(l=>l.id),yes=S.log.length-no.length,g=S.g,more=g!=null&&pool(g).length;
  const n=[el('h1','','Tur bitti'),el('p','',`${yes} kart Bildiklerim grubuna, ${no.length} kart Bilmediklerim grubuna gitti.`)];
  if(no.length)n.push(btn('main',`Bilmediğim ${no.length} kartı tekrar et`,()=>start(null,no)));
  if(more)n.push(btn(no.length?'sec':'main',`Devam et: ${G[g]}`,()=>start(g)));
  n.push(btn('sec','Ana sayfa',()=>go('home')));app.replaceChildren(...n);
}

/* ---------- screens ---------- */
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent),installed=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const pick=()=>$('#file').click();
function chips(cur,opts,f){const d=el('div','chips');for(const[k,t]of opts){const b=btn(k===cur?'on':'',t,()=>f(k));b.setAttribute('aria-pressed',k===cur);d.append(b)}return d}
function welcome(){
  $('#tabs').hidden=true;const n=[el('h1','','Almanca kelime kartları')];
  if(ios&&!installed){
    const o=el('ol');for(const t of['Safari’de Paylaş düğmesine dokun.','“Ana Ekrana Ekle”yi seç.','Safari’yi kapat, ana ekrandaki “Kartlar” simgesini aç.'])o.append(el('li','',t));
    n.push(el('p','','Önce uygulamayı telefona kur:'),o,el('p','mut small','Kartları kurduktan sonra, uygulamanın içinden yükle. Safari’de yüklersen uygulamada görünmez.'));
    app.replaceChildren(...n,btn('sec','Kurmadan burada dene',pick));return;
  }
  n.push(el('p','','Kart dosyanı bir kez seç. Sonrasında internet gerekmez.'),btn('main','Kart dosyasını seç',pick),el('p','mut small','Dosyanın adı: deutsch-kartlar.deck'));
  app.replaceChildren(...n);
}
function home(){
  if(!cards.length)return welcome();
  const k=cards.filter(c=>cfg.kind==='all'||c.kind===cfg.kind),cnt=[0,0,0];for(const c of k)cnt[grp(c.id)]++;
  const bar=el('div','bar');for(const g of[2,1]){const i=el('i');i.style.width=100*cnt[g]/(k.length||1)+'%';bar.append(i)}
  const sub=['Henüz bakmadığın kartlar','Tekrar etmen gerekenler','Unutmamak için ara sıra bak'];
  app.replaceChildren(el('h1','','Çalış'),bar,el('p','mut small',`${k.length} kartın ${cnt[2]} tanesini biliyorsun`),
    chips(cfg.kind,Object.entries(KIND),x=>{cfg.kind=x;saveCfg();home()}),
    ...[1,0,2].map(g=>{const b=btn('group','',()=>start(g)),d=el('div');d.append(el('b','',G[g]),el('span','mut small',sub[g]));b.append(el('i','dot g'+g),d,el('span','n',cnt[g]));b.disabled=!cnt[g];return b}));
}
let LQ='',LG='all';
function list(){
  if(!cards.length)return welcome();
  const s=el('input','search');s.type='search';s.placeholder='Almanca, Türkçe veya İngilizce ara';s.setAttribute('aria-label','Kelime ara');s.value=LQ;s.autocapitalize='off';s.autocomplete='off';
  const info=el('p','mut small'),box=el('div');let res=[],n=0;
  const more=()=>{for(const c of res.slice(n,n+80)){const b=btn('row','',()=>detail(c)),d=el('span','d'),dot=el('i','dot g'+grp(c.id));b.style.setProperty('--c',color(c));d.lang='de';
      if(c.kind==='noun')d.append(el('span','',c.art),' ');d.append(c.de);dot.setAttribute('role','img');dot.setAttribute('aria-label',G[grp(c.id)]);b.append(dot,d,el('span','t',c.tr));box.append(b)}n+=80};
  const run=()=>{const q=fold(LQ.trim());res=cards.filter(c=>(LG==='all'||grp(c.id)===+LG)&&(!q||fold([c.art,c.de,c.tr,c.en,c.praet,c.perf].filter(Boolean).join(' ')).includes(q)));
    res.sort((a,b)=>a.de.replace(/^\(?sich\)? (\(Dat\.\) )?/,'').localeCompare(b.de.replace(/^\(?sich\)? (\(Dat\.\) )?/,''),'de'));n=0;box.replaceChildren();more();info.textContent=res.length?res.length+' kart':'Bu aramaya uyan kart yok.'};
  s.oninput=()=>{LQ=s.value;run()};
  app.onscroll=()=>{if(tab==='list'&&n<res.length&&app.scrollTop+app.clientHeight>app.scrollHeight-500)more()};
  app.replaceChildren(el('h1','','Kelimeler'),s,chips(LG,[['all','Hepsi'],['1',G[1]],['2',G[2]],['0',G[0]]],x=>{LG=x;list()}),info,box);run();
}
let listTop=0;
function detail(c){
  listTop=app.scrollTop;const back=()=>{go('list');while(app.scrollHeight<listTop+app.clientHeight&&app.querySelectorAll('.row').length%80===0){const h=app.scrollHeight;app.scrollTop=h;app.onscroll();if(app.scrollHeight===h)break}app.scrollTop=listTop};
  $('#tabs').hidden=true;app.className='study';const top=el('div','top'),x=el('button');x.disabled=true;top.append(btn('','Geri',back),el('div','mid',G[grp(c.id)]),x);
  const st=el('div','stage');st.append(face(c,true),say(c));const a=el('div','ans');
  for(const[g,k]of[[1,'no'],[2,'yes']])a.append(btn(k,g===1?'Bilmiyorum':'Biliyorum',async()=>{await setGroup(c.id,g);toast(G[g]+' grubuna taşındı');back()}));
  app.replaceChildren(top,st,a);app.scrollTop=0;
}
function settings(){
  if(!cards.length)return welcome();
  const opt=(t,i)=>{const l=el('label','opt');l.append(el('span','',t),i);return l};
  const sel=(k,o,num)=>{const s=el('select');for(const[v,t]of o){const x=el('option','',t);x.value=v;s.append(x)}s.value=cfg[k];s.onchange=()=>{cfg[k]=num?+s.value:s.value;saveCfg()};return s};
  const chk=k=>{const i=el('input');i.type='checkbox';i.checked=cfg[k];i.onchange=()=>{cfg[k]=i.checked;saveCfg()};return i};
  let sure=false;const reset=btn('sec','İlerlemeyi sıfırla',async()=>{if(!sure){sure=true;reset.textContent='Emin misin? Bütün gruplar silinir';setTimeout(()=>{sure=false;reset.textContent='İlerlemeyi sıfırla'},4000);return}
    await tx(['prog'],'readwrite',t=>t.objectStore('prog').clear());prog={};go('home');toast('Bütün kartlar Yeni grubuna döndü')});
  app.replaceChildren(el('h1','','Ayarlar'),
    opt('Kartın ön yüzü',sel('dir',[['de','Almanca'],['tr','Türkçe']])),
    opt('Bir turda kaç kart',sel('size',[[10,'10'],[20,'20'],[50,'50'],[0,'Hepsi']],true)),
    opt('Resmi ön yüzde göster',chk('pic')),opt('Artikeli ön yüzde gizle',chk('quiz')),
    el('h2','','Yedek'),el('p','mut small','Gruplar sadece bu telefonda durur. Ara sıra yedek al.'),
    btn('sec','Yedek al',backup),btn('sec','Yedek veya yeni kart dosyası yükle',pick),reset);
}
const mark=t=>{tab=t;for(const b of document.querySelectorAll('#tabs button')){b.classList.toggle('on',b.dataset.tab===t);b.setAttribute('aria-current',b.dataset.tab===t?'page':'false')}};
function go(t){S=null;$('#tabs').hidden=!cards.length;app.className='';app.onscroll=null;app.scrollTop=0;mark(t);({home,list,set:settings})[t]()}
for(const b of document.querySelectorAll('#tabs button'))b.onclick=()=>go(b.dataset.tab);
(async()=>{
  try{db=await open();await loadAll();go('home')}catch(e){app.replaceChildren(el('h1','','Açılamadı'),el('p','','Tarayıcı veri saklamaya izin vermiyor. Gizli sekmede olmadığından emin ol.'))}
  if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  if('speechSynthesis'in window)speechSynthesis.getVoices();
})();
