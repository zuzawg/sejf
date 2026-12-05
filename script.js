const TT=20000,EMO=['🔥','😱','😂','👏'],$=s=>document.querySelector(s);
const use=n=>window.claude?claude.use(n).catch(()=>null):Promise.resolve(null);
let db,room,user,me=null,gid=null,G=null,S=[],SC=[],secret=null,sel={t:null,p:-1},radar=false,draft='',unsubs=[],err='',loaded=false,scoredFor=null,skipKey=0,resKey=0,ready=false;
const names={},esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const nm=i=>i===me?'Ty':(names[i]||'Gracz');
const myTurn=()=>G&&G.phase==='play'&&G.order[G.turn]===me&&G.alive.includes(me);
const nextTurn=(o,al,t)=>{for(let i=1;i<=o.length;i++){const j=(t+i)%o.length;if(al.includes(o[j]))return j}return t};

async function init(){
 render();
 [db,user,room]=await Promise.all([use('db'),use('user'),use('room')]);
 if(db&&user)me=await user.id();
 if(!db||!me){render();return}
 ready=true;
 db.collection('scores').onSnapshot(q=>{SC=q.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>b.wins-a.wins).slice(0,5);loadNames(SC.map(s=>s.id));render()},()=>{});
 if(room)room.on('react',m=>float(m.data&&m.data.e));
 addEventListener('hashchange',route);route();setInterval(tick,500);
}
function route(){
 unsubs.forEach(f=>f());unsubs=[];G=null;S=[];secret=null;loaded=false;err='';sel={t:null,p:-1};radar=false;
 gid=location.hash.slice(1)||null;if(!gid){render();return}
 setTimeout(()=>{if(!loaded){err='Nie można połączyć z grą. Sprawdź, czy jesteś zalogowany i zaproszony.';render()}},10000);
 unsubs.push(db.doc('games/'+gid).onSnapshot(s=>{loaded=true;G=s.exists?s.data():null;onG();render()},()=>{err='Błąd połączenia z grą.';render()}));
 unsubs.push(db.collection('games/'+gid+'/seats').orderBy('joined').onSnapshot(q=>{S=q.docs.map(d=>({id:d.id,...d.data()}));loadNames(S.map(s=>s.id));render()},()=>{}));
 db.doc('data/users/'+me+'/'+gid).get().then(s=>{secret=s.exists?s.data().code:null;render()}).catch(()=>{});
}
async function loadNames(ids){
 const need=ids.filter(i=>!(i in names));if(!need.length||!user)return;need.forEach(i=>names[i]='');
 try{const p=await user.profiles(need);need.forEach(i=>names[i]=(p[i]&&p[i].name)||'');render()}catch(e){}
}
function onG(){
 if(!G)return;const a=G.act;
 if(G.phase==='play'&&a&&a.to===me&&secret&&a.by===G.order[G.turn]&&resKey!==G.n){resKey=G.n;resolve(a)}
 if(G.phase==='done'&&scoredFor!==gid&&G.order.includes(me)){scoredFor=gid;score()}
}
async function create(cap){
 const id='g-'+Math.random().toString(36).slice(2,6);
 await db.doc('games/'+id).set({phase:'lobby',owner:me,cap:cap,created:Date.now(),n:0});location.hash=id;
}
async function join(){
 const v=draft.replace(/\D/g,'');
 if(v.length<3||v.length>4){err='Kod ma mieć 3 lub 4 cyfry.';render();return}
 err='';await db.doc('data/users/'+me+'/'+gid).set({code:v});secret=v;
 await db.doc('games/'+gid+'/seats/'+me).set({joined:Date.now(),len:v.length});
}
async function start(){
 const seats=S.slice(0,G.cap),order=seats.map(s=>s.id),rev={};seats.forEach(s=>rev[s.id]='_'.repeat(s.len));
 await db.doc('games/'+gid).update({phase:'play',order,alive:order.slice(),rev,turn:0,tStart:Date.now(),n:1,log:[],used:{}});
}
async function fire(d){
 if(!myTurn()||G.act||sel.t==null||(!radar&&sel.p<0))return;
 const up={act:{by:me,to:sel.t,p:radar?-1:sel.p,d,k:radar?'r':'g'},n:G.n+1,tStart:Date.now()};
 if(radar)up.used={[me]:true};
 sel={t:null,p:-1};radar=false;await db.doc('games/'+gid).update(up);
}
async function resolve(a){
 const code=secret,r=(G.rev[me]||'_'.repeat(code.length)).split('');let res;
 if(a.k==='g'){res=code[a.p]===String(a.d);if(res)r[a.p]=String(a.d)}else res=code.includes(String(a.d));
 const out=!r.includes('_');let alive=G.alive.slice();if(out)alive=alive.filter(x=>x!==me);
 let turn=G.turn;if(!(a.k==='g'&&res))turn=nextTurn(G.order,alive,turn);
 const log=(G.log||[]).concat([{by:a.by,to:a.to,p:a.p,d:a.d,k:a.k,r:res,out}]).slice(-8);
 const up={act:null,rev:{[me]:r.join('')},alive,turn,tStart:Date.now(),n:G.n+1,log};
 if(alive.length<2){up.phase='done';up.winner=alive[0]||null}
 await db.doc('games/'+gid).update(up);
}
async function skip(){
 await db.doc('games/'+gid).update({act:null,turn:nextTurn(G.order,G.alive,G.turn),tStart:Date.now(),n:G.n+1});
}
async function score(){
 const ref=db.doc('scores/'+me),s=await ref.get(),d=s.exists?s.data():{wins:0,played:0,gids:[]};
 if(d.gids.includes(gid))return;
 await ref.set({wins:d.wins+(G.winner===me?1:0),played:d.played+1,gids:d.gids.concat(gid).slice(-30)});
 if(G.winner===me)db.doc('history/'+gid).set({ts:Date.now(),players:G.order,winner:me}).catch(()=>{});
}
function tick(){
 if(!G||G.phase!=='play')return;
 const left=TT-(Date.now()-G.tStart),el=$('#tm');if(el)el.textContent=Math.max(0,Math.ceil(left/1000));
 if(left<-(G.order[G.turn]===me?0:4000)&&skipKey!==G.n&&G.order.includes(me)){skipKey=G.n;skip().catch(()=>{})}
}
function float(e){
 if(!EMO.includes(e))return;const s=document.createElement('span');s.className='fl';s.textContent=e;
 s.style.left=(10+Math.random()*75)+'%';document.body.appendChild(s);setTimeout(()=>s.remove(),1900);
}
const board=()=>SC.length?`<div class="card"><h2>Ranking</h2>${SC.map(s=>`<div class="l">${esc(nm(s.id))} – ${s.wins} wygranych / ${s.played} gier</div>`).join('')}</div>`:'';
function boxes(id){
 const r=G.rev[id]||'',mine=id===me;
 return [...r].map((c,i)=>{
  const open=c!=='_',txt=mine?(secret?secret[i]:''):(open?c:'');
  const can=!mine&&myTurn()&&!G.act&&G.alive.includes(id)&&!open&&!radar;
  return `<button class="bx ${open?'o':''} ${mine?'m':''} ${sel.t===id&&sel.p===i?'s':''}" ${can?`data-a="box" data-t="${esc(id)}" data-p="${i}"`:'disabled'}>${esc(txt)}</button>`}).join('');
}
const logLine=l=>{
 const w=l.k==='g'?`pole ${l.p+1}`:'radar',res=l.k==='g'?(l.r?'<b class="hit">trafione</b>':'<b class="miss">pudło</b>'):(l.r?'<b class="hit">cyfra jest w kodzie</b>':'<b class="miss">cyfry nie ma</b>');
 return `<div class="l ${l.r?'':'m'}">${esc(nm(l.by))} → ${esc(nm(l.to))}: ${w}, cyfra ${l.d}: ${res}${l.out?' – kod złamany!':''}</div>`;
};
function view(){
 if(!ready)return `<h1>Sejf</h1><div class="card">${me===null&&db===undefined?'Ładowanie…':'Ta gra działa na żywo tylko dla zalogowanych osób zaproszonych do tej strony (Udostępnij → Współtwórca).'}</div>`;
 if(!gid)return `<h1>Sejf</h1><p class="mut">Każdy gracz ustawia tajny kod. Zgadujecie cyfry w kodach rywali, pole po polu.</p><div class="row"><button class="btn" data-a="new" data-n="2">Gra dla 2 osób</button><button class="btn alt" data-a="new" data-n="3">Gra dla 3 osób</button></div>${board()}`;
 if(err&&!G)return `<h1>Sejf</h1><div class="card miss">${esc(err)}</div>`;
 if(!loaded)return `<h1>Sejf</h1><div class="card">Łączenie z grą…</div>`;
 if(!G)return `<h1>Sejf</h1><div class="card">Nie znaleziono takiej gry.</div><button class="btn alt" data-a="home">Wróć</button>`;
 const seated=S.some(s=>s.id===me);
 if(G.phase==='lobby'){
  const slots=[...Array(G.cap)].map((_,i)=>`<div class="l">${S[i]?esc(nm(S[i].id))+' – kod zablokowany ('+S[i].len+' cyfry)':'<span class="mut">wolne miejsce</span>'}</div>`).join('');
  const form=seated?'<p class="mut">Twój kod jest zablokowany. Czekaj na pozostałych.</p>':(S.length>=G.cap?'<p class="mut">Gra jest pełna, możesz tylko oglądać.</p>':`<p>Wpisz swój tajny kod (3 lub 4 cyfry):</p><div class="row"><input id="cd" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(draft)}"><button class="btn" data-a="join">Dołącz</button></div>`);
  const st=G.owner===me?`<button class="btn" data-a="start" ${S.length>=G.cap?'':'disabled'}>Start gry</button>`:'';
  return `<h1>Sejf</h1><p class="mut">Kod gry: <b>${esc(gid)}</b> – wyślij znajomym ten link.</p><div class="card">${slots}</div>${form}${err?`<p class="miss">${esc(err)}</p>`:''}<p>${st}</p>${board()}`;
 }
 const cur=G.order[G.turn];
 const top=G.phase==='done'?`<div class="card"><h2>Koniec gry</h2>Wygrywa: <b>${esc(nm(G.winner))}</b></div><button class="btn" data-a="home">Nowa gra</button>`
 :`<div class="row" style="justify-content:space-between"><div>Tura: <b>${esc(nm(cur))}</b></div><div class="tm" id="tm">${Math.max(0,Math.ceil((TT-(Date.now()-G.tStart))/1000))}</div></div>`;
 const cards=G.order.map(id=>`<div class="card ${id===me?'me':''} ${G.alive.includes(id)?'':'out'}"><h2>${esc(nm(id))}${G.alive.includes(id)?'':' – wyeliminowany'}</h2><div class="row">${boxes(id)}</div>${radar&&myTurn()&&!G.act&&id!==me&&G.alive.includes(id)?`<button class="btn alt" style="margin-top:8px" data-a="box" data-t="${esc(id)}">Radar na ${esc(nm(id))}</button>`:''}</div>`).join('');
 let ctl='';
 if(G.phase==='play'){
  if(G.act)ctl=`<p class="mut">Czekam na odpowiedź ${esc(nm(G.act.to))}…</p>`;
  else if(myTurn()){
   ctl=`<p>${radar?'Radar: wybierz rywala, potem cyfrę (sprawdza, czy cyfra jest gdziekolwiek w kodzie).':'Kliknij puste pole w kodzie rywala, potem cyfrę. Trafienie daje dodatkową turę.'}</p>`;
   if(!(G.used&&G.used[me]))ctl+=`<button class="btn alt" data-a="radar">${radar?'Anuluj radar':'Użyj radaru (raz, kosztuje turę)'}</button>`;
   if(sel.t!=null&&(radar||sel.p>=0))ctl+=`<div class="pad" style="margin-top:10px">${[...Array(10).keys()].map(d=>`<button data-a="d" data-d="${d}">${d}</button>`).join('')}</div>`;
  }
 }
 const re=room&&G.phase==='play'?`<div class="row re" style="margin:12px 0">${EMO.map(e=>`<button data-a="re" data-e="${e}">${e}</button>`).join('')}</div>`:'';
 return `<h1>Sejf</h1>${top}${cards}${ctl}${re}<div class="card"><h2>Przebieg</h2>${[...(G.log||[])].reverse().map(logLine).join('')||'<span class="mut">Jeszcze nic się nie wydarzyło.</span>'}</div>${G.phase==='done'?board():''}`;
}
function render(){
 const f=document.activeElement&&document.activeElement.id==='cd';
 $('#app').innerHTML=view();
 if(f){const i=$('#cd');if(i){i.focus();i.setSelectionRange(9,9)}}
}
document.addEventListener('input',e=>{if(e.target.id==='cd')draft=e.target.value.replace(/\D/g,'').slice(0,4)});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
 if(a==='new')create(+b.dataset.n||2);else if(a==='join')join();else if(a==='start')start();
 else if(a==='radar'){radar=!radar;sel={t:null,p:-1};render()}
 else if(a==='box'){if(!myTurn()||G.act)return;sel={t:b.dataset.t,p:radar?-1:+b.dataset.p};render()}
 else if(a==='d')fire(+b.dataset.d);
 else if(a==='re'&&room)room.emit('react',{e:b.dataset.e}).catch(()=>{});
 else if(a==='home')location.hash='';
});
init();
