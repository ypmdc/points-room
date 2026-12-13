{
const SB_URL='https://wfkhzurgrcyzefgzbxib.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indma2h6dXJncmN5emVmZ3pieGliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMjUyNjYsImV4cCI6MjExMjcwMTI2Nn0.kKdsXTBzTuxSQBGA77eCbyA4rYARZB6BfTrlaF_ADMg';
const $=s=>document.getElementById(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLORS=['#d6408a','#6c5ce7','#00a8a8','#e84393','#2d98da','#c47f00','#8854d0','#20bf6b'];
const fmt=n=>(Math.round(n*100)/100).toLocaleString(undefined,{maximumFractionDigits:2});
const isCode=c=>/^[A-Z0-9]{6}$/.test(c);
const ordinal=n=>{const s=['th','st','nd','rd'],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
/* places: highest first; equal scores share a place */
function placesOf(rows){let last=null,place=0;return rows.map((r,i)=>{const v=Math.round(r.v*100)/100;if(v!==last){place=i+1;last=v}return place})}
function balHtml(v){const r=Math.round(v*100)/100,cls=r>0?'up':r<0?'down':'even';return `<span class="bal ${cls}">${r>0?'+':r<0?'−':''}${fmt(Math.abs(r))}<small>${r>0?'up':r<0?'owes':'even'}</small></span>`}

const money=c=>(c<0?'−':'')+'$'+(Math.abs(c)/100).toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
/* Each person who owes splits what they owe across everyone who is up,
   in proportion to how much each of them is up — so every winner ends up
   with exactly their winnings. Worked in whole cents. */
function settle(people){
  const cred=people.filter(p=>p.c>0),debt=people.filter(p=>p.c<0),W=cred.reduce((a,p)=>a+p.c,0);
  return debt.map(d=>{
    const D=-d.c;if(!W)return {from:d,total:D,pays:[]};
    const raw=cred.map(c=>({to:c,exact:D*c.c/W}));
    raw.forEach(r=>r.cents=Math.floor(r.exact));
    let left=D-raw.reduce((a,r)=>a+r.cents,0);
    [...raw].sort((a,b)=>(b.exact-b.cents)-(a.exact-a.cents)).forEach(r=>{if(left>0){r.cents++;left--}});
    return {from:d,total:D,pays:raw.filter(r=>r.cents>0)};
  });
}
/* ---------- hype messages for sends over 16 points ---------- */
const HYPE={
  loss:["Damn {n}, unlucky. Do better...","Oof, {n}. That one's gonna hurt.","{n}, your wallet just felt that.","Rough one, {n}. Shake it off.","Yikes, {n}. Maybe sit the next one out?","{n}, that was a donation, not a bet.","Big L, {n}. Big L.","{n}… we don't talk about this one.","Pain. Absolute pain, {n}.","Bold move, {n}. Wrong move, but bold."],
  win:["Hell yeah {n}!","{n} is on fire!","Get in, {n}!","Cha-ching, {n}!","{n} eats tonight!","Look at {n} go!","Absolute legend, {n}.","{n} said: pay up.","Big W for {n}!","{n}, the points love you."]
};
let hypeT=null;
function pickHype(kind){
  const list=HYPE[kind];let last=-1;try{last=+(localStorage.getItem('pr:hype:'+kind)??-1)}catch{}
  let i=Math.floor(Math.random()*(list.length-1));if(i>=last&&last>=0)i++;   // never the same as last time
  try{localStorage.setItem('pr:hype:'+kind,String(i))}catch{}
  return i;
}
/* a random message index other than `avoid` */
function randOther(avoid){let i=Math.floor(Math.random()*(avoid==null?10:9));if(avoid!=null&&i>=avoid)i++;return i}
function hashIdx(id){let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))>>>0;return h%10}
const quip=(kind,idx,name)=>HYPE[kind][idx].replace('{n}',name);
function showHype(kind,name,idx){
  const h=document.getElementById('hype');
  if(idx==null)idx=pickHype(kind);else try{localStorage.setItem('pr:hype:'+kind,String(idx))}catch{}
  document.getElementById('hypeText').textContent=quip(kind,idx,name);
  h.className='hype '+kind;h.hidden=false;
  clearTimeout(hypeT);hypeT=setTimeout(()=>h.hidden=true,5000);
}
document.getElementById('hypeX').onclick=()=>{clearTimeout(hypeT);document.getElementById('hype').hidden=true};
let seenTx=null;
let sb=null,code=null,room=null,players=new Map(),txs=[],chan=null,sendTo=null,me=null,loadSeq=0,refetchT=null,lastTab='join',viewGroup='',groups=[],grpMode='none';

/* identities saved on this phone: {CODE:{player_id,token,name,roomName,at}} */
function loadIds(){try{return JSON.parse(localStorage.getItem('pr:ids')||'{}')}catch{return {}}}
function saveId(c,v){const a=loadIds();a[c]=v;try{localStorage.setItem('pr:ids',JSON.stringify(a))}catch{}}
function lastName(){try{return localStorage.getItem('pr:name')||''}catch{return ''}}
function setLastName(n){try{localStorage.setItem('pr:name',n)}catch{}}

let curView=null;
function show(v){for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==v;if(v!==curView){curView=v;window.scrollTo(0,0)}}
function toast(m){const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,2400)}
function colorFor(id){let h=0;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return COLORS[h%COLORS.length]}
function cleanName(s){return s.trim().replace(/\s+/g,' ').slice(0,24)}
function errText(e){
  const m=(e&&(e.message||e.details))||'';
  if(m.includes('room_not_found'))return 'No game with that code.';
  if(m.includes('game_finished'))return 'This game is finished.';
  if(m.includes('name_taken'))return 'Name already in use for this game.';
  if(m.includes('not_authorised'))return "This phone isn't recognised for this game. Rejoin with a new name.";
  if(m.includes('not_owner'))return 'Only the person who created the game can do that.';
  if(m.includes('group_taken'))return 'A sub-game with that name already exists. Choose “Use existing” or pick another name.';
  if(m.includes('bad_group_name'))return 'Sub-game names must be 1–32 characters.';
  if(m.includes('kicked')){setTimeout(()=>lockOut('kicked'),0);return "You've been removed from the app."}
  if(m.includes('bad_pin'))return 'Wrong PIN.';
  if(m.includes('name_banned'))return 'That name has been blocked by the app owner.';
  if(m.includes('bad_pass')){setTimeout(()=>lockOut('bad_pass'),0);try{localStorage.removeItem('pr:pass')}catch{}return 'The password has changed. Refresh the page and enter the new one.'}
  if(m.includes('bad_value'))return 'Enter a dollar amount above 0, like 0.10.';
  if(m.includes('bad_name')||m.includes('bad_room_name'))return 'Names must be 1–24 characters.';
  if(/fetch|network/i.test(m))return 'No connection. Check your internet and try again.';
  return 'Something went wrong. Try again.';
}
function ago(t){const s=(Date.now()-t)/1000;if(s<60)return 'now';if(s<3600)return Math.floor(s/60)+'m';if(s<86400)return Math.floor(s/3600)+'h';return new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'})}
const dateOf=t=>new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
async function rpc(fn,args){const {data,error}=await sb.rpc(fn,args);if(error)throw error;return data}

/* ---------- home ---------- */
function home(msg){
  stopRoom();show('home');tab(lastTab);loadGroups();
  loadNames().then(()=>{presetName('join');presetName('new')});
  $('joinErr').textContent=msg||'';
  const rs=Object.entries(loadIds()).map(([c,v])=>({code:c,...v})).sort((a,b)=>(b.at||0)-(a.at||0));
  /* Current games: only games from this phone that still exist and aren't finished */
  $('myRoomsWrap').hidden=true;
  if(rs.length)sb.from('rooms').select('code,name').in('code',rs.map(r=>r.code)).is('finished_at',null).then(({data})=>{
    if(!data)return;const open=new Map(data.map(x=>[x.code,x.name]));
    $('myRooms').innerHTML=rs.filter(r=>open.has(r.code)).slice(0,8).map(r=>`<button type="button" data-code="${esc(r.code)}"><span>${esc(open.get(r.code)||r.roomName||'Game')}<br><small>as ${esc(r.name)}</small></span><small style="letter-spacing:.08em">${esc(r.code)}</small></button>`).join('');
    $('myRoomsWrap').hidden=!$('myRooms').children.length;
  });
}
function tab(name){
  lastTab=name;
  for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',b.dataset.tab===name);
  for(const p of document.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==name;
  if(name==='history')loadHistory();
  if(name==='score')loadLifetime();
}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)tab(b.dataset.tab)};
$('myRooms').onclick=e=>{const b=e.target.closest('button[data-code]');if(b)location.hash=b.dataset.code};
$('histList').onclick=e=>{
  const d=e.target.closest('button[data-del]');
  if(d){const nm=d.dataset.name;askSure('Are you sure you want to delete this game?',`“${nm}” and its results will be removed for everyone, and its points will come off the Scoreboard. This can't be undone.`,async()=>{closeSure();const pin=await askPin('Enter the admin PIN to delete this game');if(!pin)return;
    await rpc('delete_game',{p_code:d.dataset.del,p_pin:pin});toast('Game deleted');loadHistory()});return}
  const b=e.target.closest('button[data-code]');if(b)location.hash=b.dataset.code};

/* ---------- sub-games ---------- */
async function loadGroups(){
  const {data}=await sb.from('groups').select('id,name').order('name');
  groups=data||[];
  if(viewGroup&&!groups.some(g=>g.id===viewGroup))viewGroup='';
  const opts=`<option value="">All games</option>`+groups.map(g=>`<option value="${esc(g.id)}">Sub-game: ${esc(g.name)}</option>`).join('');
  for(const id of ['histFilter','scoreFilter']){$(id).innerHTML=opts;$(id).value=viewGroup}
  const keep=$('grpOld').value;
  $('grpOld').innerHTML=groups.length?`<option value="">Choose…</option>`+groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join(''):`<option value="">No sub-games yet</option>`;
  if(keep&&groups.some(g=>g.id===keep))$('grpOld').value=keep;
}
function setFilter(v){viewGroup=v;$('histFilter').value=v;$('scoreFilter').value=v;if(lastTab==='history')loadHistory();if(lastTab==='score')loadLifetime()}
$('histFilter').onchange=e=>setFilter(e.target.value);
$('scoreFilter').onchange=e=>setFilter(e.target.value);
const groupName=id=>groups.find(g=>g.id===id)?.name||'';
$('grpMode').onclick=e=>{const b=e.target.closest('[data-mode]');if(!b)return;grpMode=b.dataset.mode;
  for(const x of $('grpMode').children)x.setAttribute('aria-pressed',x===b);
  $('grpNewWrap').hidden=grpMode!=='new';$('grpOldWrap').hidden=grpMode!=='old';$('grpTip').hidden=grpMode!=='none';
  if(grpMode==='old')loadGroups()};
$('resetBoardBtn').onclick=()=>{
  const g=viewGroup,gn=groupName(g);
  askSure('Are you sure you want to reset the scoreboard?',g?`Everyone in the “${gn}” sub-game goes back to 0 on its scoreboard. Game history is kept.`:'Everyone goes back to 0 on the scoreboard, including every sub-game. Game history is kept.',
    async()=>{closeSure();const pin=await askPin('Enter the admin PIN to reset the scoreboard');if(!pin)return;
      await rpc('reset_scoreboard',{p_group:g||null,p_pin:pin});toast('Scoreboard reset');loadLifetime()})};

/* ---------- New player / Existing player ---------- */
let allNames=[];                       // every name that has played, A–Z
const pm={join:'new',new:'new',joinHere:'new'};
const lc=n=>n.toLowerCase();
async function loadNames(){
  const {data}=await sb.from('lifetime_scores').select('name');
  allNames=(data||[]).map(x=>x.name).sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'}));
  for(const p of Object.keys(pm)){
    const sel=$(p+'Old'),keep=sel.value;
    sel.innerHTML=`<option value="">${allNames.length?'Choose your name…':'No players yet — choose New player'}</option>`+allNames.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if(keep&&allNames.includes(keep))sel.value=keep;
  }
}
function setPm(p,mode){
  pm[p]=mode;
  for(const b of document.querySelectorAll(`[data-pm-for="${p}"] button`))b.setAttribute('aria-pressed',b.dataset.pm===mode);
  $(p+'Name').hidden=mode!=='new';$(p+'Old').hidden=mode!=='old';
  checks[p]&&checks[p]();
}
/* start each form on the name this phone used last time */
function presetName(p){
  const last=lastName(),hit=allNames.find(n=>lc(n)===lc(last));
  if(hit){$(p+'Old').value=hit;setPm(p,'old')}
  else{if(!$(p+'Name').value)$(p+'Name').value='';setPm(p,'new')}
}
for(const g of document.querySelectorAll('[data-pm-for]'))g.onclick=e=>{const b=e.target.closest('[data-pm]');if(b){setPm(g.dataset.pmFor,b.dataset.pm);if(b.dataset.pm==='old')loadNames()}};
/* {name} or {err} for a form */
function readName(p){
  if(pm[p]==='old'){const n=$(p+'Old').value;return n?{name:n}:{err:'Choose your name from the list.'}}
  const n=cleanName($(p+'Name').value);
  if(!n)return {err:'Type your name.'};
  if(allNames.some(x=>lc(x)===lc(n)))return {err:'That name already exists. Choose it from Existing player.',taken:true};
  return {name:n};
}
/* checked as you type: name exists already (New player) or is in use in this game */
const checks={};
function makeChecker(p,getCode,btn,errEl){
  let t=null,seq=0;
  const clear=()=>{if(errEl.dataset.live){errEl.textContent='';errEl.dataset.live=''}btn.disabled=false};
  const run=async()=>{
    const my=++seq,r=readName(p);
    if(r.taken){errEl.textContent=r.err;errEl.dataset.live='1';btn.disabled=true;return}
    const c=getCode();
    if(!r.name||!isCode(c)||loadIds()[c]){clear();return}
    const {data}=await sb.from('players').select('id').eq('room_code',c).ilike('name',r.name.replace(/[%_\\]/g,'\\$&')).limit(1);
    if(my!==seq)return;
    if(data&&data.length){errEl.textContent='Name already in use for this game.';errEl.dataset.live='1';btn.disabled=true}else clear();
  };
  const go=()=>{clearTimeout(t);t=setTimeout(run,250)};
  $(p+'Name').addEventListener('input',go);$(p+'Old').addEventListener('change',go);
  return go;
}
checks.join=makeChecker('join',()=>$('joinCode').value.trim().toUpperCase(),$('joinForm').querySelector('.pri'),$('joinErr'));
$('joinCode').addEventListener('input',checks.join);
checks.new=makeChecker('new',()=>'',$('newForm').querySelector('.pri'),$('newErr'));
checks.joinHere=makeChecker('joinHere',()=>code||'',$('joinHereForm').querySelector('.pri'),$('joinHereErr'));

async function loadHistory(){
  if(!$('histList').children.length)$('histMsg').textContent='Loading…';
  let q=sb.from('rooms').select('code,name,finished_at,group_id').not('finished_at','is',null);
  if(viewGroup)q=q.eq('group_id',viewGroup);
  const vg=viewGroup,{data:rooms,error}=await q.order('finished_at',{ascending:false}).limit(100);
  if(vg!==viewGroup)return;
  if(error){$('histMsg').textContent="Can't load game history right now.";return}
  if(!rooms.length){$('histList').innerHTML='';$('histMsg').textContent=''+(viewGroup?'No finished games in this sub-game yet.':'No finished games yet. Tap “Finish game” inside a game to save its results here.');return}
  const {data:pb}=await sb.from('player_balances').select('room_code,name,balance').in('room_code',rooms.map(r=>r.code));
  const by=new Map();for(const p of pb||[]){if(!by.has(p.room_code))by.set(p.room_code,[]);by.get(p.room_code).push(p)}
  $('histMsg').textContent='';
  $('histList').innerHTML=rooms.map(r=>{
    const ps=(by.get(r.code)||[]).sort((a,b)=>Number(b.balance)-Number(a.balance)),w=ps[0];
    const gn=!viewGroup&&r.group_id?groupName(r.group_id):'';
    return `<div class="item"><button type="button" data-code="${esc(r.code)}"><span>${esc(r.name)}<br><small>${esc(dateOf(r.finished_at))} · ${ps.length} player${ps.length===1?'':'s'}${w&&Number(w.balance)>0?' · 1st: '+esc(w.name):''}${gn?' · '+esc(gn):''}</small></span><small>Results ›</small></button><button type="button" class="del" data-del="${esc(r.code)}" data-name="${esc(r.name)}" aria-label="Delete ${esc(r.name)}">Delete</button></div>`}).join('');
}
async function loadLifetime(){
  const vg=viewGroup;
  $('scoreTitle').textContent=vg?groupName(vg)+' scoreboard':'All-time scoreboard';
  const {data,error}=await sb.rpc('scoreboard',{p_group:vg||null});
  if(vg!==viewGroup)return;
  if(error){$('lifeBoard').innerHTML='';$('lifeMsg').textContent="Can't load the scoreboard right now.";return}
  $('lifeMsg').textContent=data.length?'Points from every game, added up by name. Spell your name the same way each time.':(vg?'No points in this sub-game yet.':'No players yet.');
  const rows=data.map(x=>({...x,v:Number(x.total)})),pl=placesOf(rows);
  $('lifeBoard').innerHTML=rows.map((x,i)=>`<div class="row"><span class="place${pl[i]===1?' p1':''}">${ordinal(pl[i])}</span><span class="av" style="background:${colorFor(x.name.toLowerCase())}">${esc(x.name.charAt(0).toUpperCase())}</span><span class="nm">${esc(x.name)}<small>${x.games} game${x.games==1?'':'s'}</small></span>${balHtml(x.v)}</div>`).join('');
}

async function doJoin(c,name){
  const r=await rpc('join_room',{p_code:c,p_name:name});
  const {data}=await sb.from('rooms').select('name').eq('code',r.room).maybeSingle();
  saveId(r.room,{player_id:r.player_id,token:r.token,name,roomName:data?.name||'Game',at:Date.now()});
  setLastName(name);return r.room;
}
$('joinForm').onsubmit=async e=>{
  e.preventDefault();const err=$('joinErr');err.textContent='';
  const c=$('joinCode').value.trim().toUpperCase();
  if(!isCode(c)){err.textContent='Game codes are 6 letters or numbers.';return}
  if(loadIds()[c]){location.hash=c;return}
  const rn=readName('join');if(rn.err){err.textContent=rn.err;return}const name=rn.name;
  const b=e.submitter;if(b)b.disabled=true;
  try{location.hash=await doJoin(c,name)}catch(x){err.textContent=errText(x)}finally{if(b)b.disabled=false}
};
$('newForm').onsubmit=async e=>{
  e.preventDefault();const err=$('newErr');err.textContent='';
  const rn=$('newRoom').value.trim().slice(0,32);
  if(!rn){err.textContent='Give the game a name.';return}
  const nm=readName('new');if(nm.err){err.textContent=nm.err;return}const name=nm.name;
  let gid=null;
  if(grpMode==='new'&&!$('grpNew').value.trim()){err.textContent='Give the sub-game a name.';return}
  if(grpMode==='old'){gid=$('grpOld').value||null;if(!gid){err.textContent='Choose a sub-game, or pick None.';return}}
  const b=e.submitter;if(b)b.disabled=true;
  try{
    if(grpMode==='new'){const g=await rpc('create_group',{p_name:$('grpNew').value});gid=g.id;$('grpNew').value='';grpMode='old';loadGroups().then(()=>{$('grpOld').value=gid;$('grpMode').querySelector('[data-mode=old]').click()})}
    const r=await rpc('create_room',{p_room_name:rn,p_name:name,p_group:gid});
    saveId(r.room,{player_id:r.player_id,token:r.token,name,roomName:rn,at:Date.now()});setLastName(name);
    $('newRoom').value='';location.hash=r.room;
  }catch(x){err.textContent=errText(x)}finally{if(b)b.disabled=false}
};

/* ---------- game ---------- */
function stopRoom(){seenTx=null;if(chan){sb.removeChannel(chan);chan=null}players=new Map();txs=[];room=null;code=null;me=null}
async function fetchRoom(){
  const c=code,seq=++loadSeq;
  const [rm,p,t]=await Promise.all([
    sb.from('rooms').select('code,name,owner_id,finished_at,point_value,group_id').eq('code',c).maybeSingle(),
    sb.from('players').select('id,name,created_at').eq('room_code',c),
    sb.from('transfers').select('id,from_id,to_id,amount,created_at,loss_msg,win_msg').eq('room_code',c).order('created_at',{ascending:false}).limit(1000)
  ]);
  if(c!==code||seq!==loadSeq)return;
  if(rm.error||p.error||t.error){$('boardHint').textContent="Can't reach the game right now — scores may be out of date.";return}
  if(rm.data)room=rm.data;
  players=new Map(p.data.map(x=>[x.id,x]));
  txs=t.data.map(x=>({...x,amount:Number(x.amount),at:Date.parse(x.created_at)}));
  /* someone sent me more than 16 while I'm watching → celebrate */
  const myId=me&&me.player_id;
  if(seenTx===null)seenTx=new Set(txs.map(x=>x.id));
  else for(const x of txs)if(!seenTx.has(x.id)){seenTx.add(x.id);if(myId&&x.to_id===myId&&x.amount>16&&!room?.finished_at)showHype('win',nameOf(myId),x.win_msg)}
  $('boardHint').textContent='';render();
}
function scheduleFetch(){clearTimeout(refetchT);refetchT=setTimeout(fetchRoom,150)}
async function openRoom(c){
  stopRoom();code=c;show('loading');$('loadMsg').textContent='Opening game…';
  const {data,error}=await sb.from('rooms').select('code,name,owner_id,finished_at,point_value,group_id').eq('code',c).maybeSingle();
  if(code!==c)return;
  if(error){$('loadMsg').textContent="Can't reach the server. Check your connection and reload.";return}
  if(!data){history.replaceState(null,'',location.pathname);home('No game with code '+c+'.');return}
  room=data;me=loadIds()[c]||null;
  if(me){me={...me,roomName:room.name,at:Date.now()};saveId(c,me)}
  $('roomCode').textContent=c;$('roomName').textContent=room.name;
  show('room');$('board').innerHTML='';$('hist').innerHTML='';
  await fetchRoom();
  if(room.finished_at)return;
  chan=sb.channel('room-'+c)
    .on('postgres_changes',{event:'*',schema:'public',table:'transfers',filter:'room_code=eq.'+c},scheduleFetch)
    .on('postgres_changes',{event:'*',schema:'public',table:'players',filter:'room_code=eq.'+c},scheduleFetch)
    .on('postgres_changes',{event:'*',schema:'public',table:'rooms',filter:'code=eq.'+c},scheduleFetch)
    .subscribe(s=>{if(s==='SUBSCRIBED')scheduleFetch()});
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&code&&!room?.finished_at)fetchRoom()});
setInterval(()=>{if(!document.hidden&&code&&!room?.finished_at)fetchRoom()},30000);

function nameOf(id){return players.get(id)?.name||'Someone'}
function render(){
  if(!room)return;
  const fin=!!room.finished_at;
  const myId=me&&players.has(me.player_id)?me.player_id:null;
  if(me&&!myId&&players.size)me=null;
  $('ownerBtns').hidden=fin||!myId||room.owner_id!==myId;
  $('copyCode').hidden=fin;
  $('finishedBanner').hidden=!fin;
  $('reopenBtn').hidden=!fin;
  if(fin)$('finishedBanner').textContent='Final results · finished '+dateOf(room.finished_at);
  const bal=new Map([...players.keys()].map(k=>[k,0]));
  for(const t of txs){bal.set(t.from_id,(bal.get(t.from_id)||0)-t.amount);bal.set(t.to_id,(bal.get(t.to_id)||0)+t.amount)}
  $('joinHere').hidden=!!myId||fin;
  if(!myId&&$('joinHere').dataset.ready!==code){$('joinHere').dataset.ready=code;loadNames().then(()=>presetName('joinHere'))}
  const rows=[...bal.entries()].map(([id,v])=>({id,v})).sort((a,b)=>b.v-a.v||nameOf(a.id).localeCompare(nameOf(b.id)));
  const pl=placesOf(rows);
  const pv=fin&&room.point_value?Number(room.point_value):0;
  const cents=v=>Math.round(Math.round(v*100)/100*pv*100);
  $('board').innerHTML=rows.map(({id,v},i)=>{
    const n=nameOf(id),mine=id===myId,can=!fin&&myId&&!mine;
    return `<button type="button" class="row${mine?' mine':''}${fin?'':' noplace'}" data-id="${esc(id)}"${can?'':' disabled style="cursor:default"'}>
      ${fin?`<span class="place${pl[i]===1?' p1':''}">${ordinal(pl[i])}</span>`:''}
      <span class="av" style="background:${colorFor(n.toLowerCase())}">${esc(n.charAt(0).toUpperCase())}</span>
      <span class="nm">${esc(n)}<small>${mine?'You':can?'Tap to send points':''}</small></span>
      ${pv?balHtml(v).replace('</span>',`<small class="money">${money(cents(v))}</small></span>`).replace(/<small>(up|owes|even)<\/small>/,''):balHtml(v)}</button>`}).join('');
  $('payout').hidden=!pv;
  if(pv){
    const people=rows.map(r=>({id:r.id,name:nameOf(r.id),c:cents(r.v)}));
    const who=p=>p.id===myId?'You':esc(p.name);
    const plan=settle(people);
    const rate=Number.isInteger(Math.round(pv*1e6)/1e4)?pv.toFixed(2):String(pv);
    $('payTitle').textContent=`Who pays who · $${rate} per point`;
    $('payList').innerHTML=plan.length?plan.map(d=>{
      const mine=d.from.id===myId;
      const list=d.pays.map(p=>`<li>Pay <b>${who(p.to)}</b> ${money(p.cents)}</li>`).join('');
      return `<div class="pay${mine?' mine':''}"><b>${mine?'You owe':who(d.from)+' owes'}</b> a total of <b>${money(d.total)}</b>${list?`<ul>${list}</ul>`:''}</div>`}).join('')
      :'<p class="hint">Nobody owes anything.</p>';
  }
  $('boardHint').textContent=!fin&&rows.length<2?'Tap Invite so friends can join.':'';
  const h=txs.slice(0,60);
  $('histEmpty').hidden=h.length>0;
  $('hist').innerHTML=h.map(t=>`<li><span class="t"><b>${esc(t.from_id===myId?'You':nameOf(t.from_id))}</b> → <b>${esc(t.to_id===myId?'You':nameOf(t.to_id))}</b> · <b>${fmt(t.amount)}</b>${t.amount>16?`<small class="quip">${esc(quip('loss',t.loss_msg??hashIdx(t.id),nameOf(t.from_id)))}</small><small class="quip win">${esc(quip('win',t.win_msg??hashIdx(t.id+'w'),nameOf(t.to_id)))}</small>`:''}</span><time>${ago(t.at)}</time>${!fin&&t.from_id===myId?`<button type="button" class="ghost" data-undo="${esc(t.id)}">Undo</button>`:''}</li>`).join('');
}
$('board').onclick=e=>{const b=e.target.closest('.row');if(!b||b.disabled)return;openSend(b.dataset.id)};
$('hist').onclick=async e=>{const b=e.target.closest('[data-undo]');if(!b||!me)return;b.disabled=true;
  try{await rpc('undo_transfer',{p_player:me.player_id,p_token:me.token,p_transfer:b.dataset.undo});toast('Transfer undone');fetchRoom()}catch(x){b.disabled=false;toast(errText(x))}};
$('joinHereForm').onsubmit=async e=>{e.preventDefault();const err=$('joinHereErr');err.textContent='';
  const rn=readName('joinHere');if(rn.err){err.textContent=rn.err;return}const name=rn.name;
  try{await doJoin(code,name);me=loadIds()[code];fetchRoom()}catch(x){err.textContent=errText(x)}};
$('backBtn').onclick=()=>{history.replaceState(null,'',location.pathname);home()};
function inviteLink(){return location.origin+location.pathname+'#'+code}
async function copyText(t){
  try{await navigator.clipboard.writeText(t);return true}catch{}
  try{const ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:0;left:0;opacity:0';document.body.appendChild(ta);ta.select();ta.setSelectionRange(0,t.length);const ok=document.execCommand('copy');ta.remove();return ok}catch{return false}
}
$('copyLinkBtn').onclick=async()=>{
  const b=$('copyLinkBtn');
  if(await copyText(inviteLink())){b.textContent='Copied!';toast('Link copied — paste it in your group chat');setTimeout(()=>b.textContent='Copy link',1800)}
  else toast('Copy this link: '+inviteLink());
};

/* ---------- send sheet ---------- */
$('quick').innerHTML=[1,2,4,8,16,32,64].map(n=>`<button type="button" data-q="${n}">${n}</button>`).join('');
function openSend(id){document.body.style.overflow='hidden';sendTo=id;$('sendTitle').textContent='Send points to '+nameOf(id);$('amt').value='';$('sendErr').textContent='';$('sendSheet').hidden=false}
function closeSend(){document.body.style.overflow='';$('sendSheet').hidden=true;sendTo=null}
$('quick').onclick=e=>{const b=e.target.closest('[data-q]');if(b){$('amt').value=b.dataset.q;$('amt').blur()}};
$('sendCancel').onclick=closeSend;
$('sendSheet').onclick=e=>{if(e.target.id==='sendSheet')closeSend()};
$('sendForm').onsubmit=async e=>{
  e.preventDefault();const err=$('sendErr');err.textContent='';
  const raw=$('amt').value.replace(/,/g,'').trim(),amount=Math.round(parseFloat(raw)*100)/100;
  if(!/^\d*\.?\d+$/.test(raw)||!(amount>0)){err.textContent='Enter an amount above 0.';return}
  if(amount>1e9){err.textContent='That amount is too large.';return}
  const to=sendTo;if(!to||!me||to===me.player_id)return;
  $('sendGo').disabled=true;
  const big=amount>16,lossIdx=big?pickHype('loss'):null,winIdx=big?randOther(txs.find(t=>t.win_msg!=null)?.win_msg??null):null;
  try{await rpc('send_points',{p_player:me.player_id,p_token:me.token,p_to:to,p_amount:amount,p_loss_msg:lossIdx,p_win_msg:winIdx});closeSend();
    if(big)showHype('loss',nameOf(me.player_id),lossIdx);else toast(`Sent ${fmt(amount)} to ${nameOf(to)}`);
    fetchRoom()}
  catch(x){err.textContent=errText(x)}
  finally{$('sendGo').disabled=false}
};

/* ---------- reset & finish, each with an "are you sure" popup ---------- */
let confirmCb=null;
function askSure(title,text,onYes){$('confTitle').textContent=title;$('confText').textContent=text;confirmCb=onYes;$('confirmSheet').hidden=false;$('confNo').focus()}
function closeSure(){$('confirmSheet').hidden=true;confirmCb=null}
$('confNo').onclick=closeSure;
$('confirmSheet').onclick=e=>{if(e.target.id==='confirmSheet')closeSure()};
$('confYes').onclick=async()=>{const cb=confirmCb;if(!cb)return;$('confYes').disabled=true;
  try{await cb()}catch(x){toast(errText(x))}
  finally{$('confYes').disabled=false;if(confirmCb===cb)closeSure()}};
$('resetBtn').onclick=()=>askSure('Are you sure you want to reset scores?',"Everyone goes back to 0 and this game's history is cleared. Players stay in the game.",async()=>{
  await rpc('reset_room',{p_player:me.player_id,p_token:me.token});toast('Scores reset');fetchRoom()});
$('finishBtn').onclick=()=>askSure('Are you sure you want to finish this game?','Scores are locked, no one can send more points, and the results move to Game history.',async()=>{openValue()});
$('valQuick').innerHTML=['0.05','0.10','0.20','0.50','1.00','2.00'].map(v=>`<button type="button" data-v="${v}">$${v}</button>`).join('');
function openValue(){document.body.style.overflow='hidden';$('pointValue').value='';$('valueErr').textContent='';$('valueSheet').hidden=false;setTimeout(()=>$('pointValue').focus(),50)}
function closeValue(){document.body.style.overflow='';$('valueSheet').hidden=true}
$('valQuick').onclick=e=>{const b=e.target.closest('[data-v]');if(b){$('pointValue').value='$'+b.dataset.v;$('pointValue').focus()}};
$('valueCancel').onclick=closeValue;
$('noMoneyBtn').onclick=async()=>{const b=$('noMoneyBtn');b.disabled=true;$('valueErr').textContent='';
  try{await rpc('finish_game',{p_player:me.player_id,p_token:me.token,p_value:null});closeValue();toast('Game finished');fetchRoom()}
  catch(x){$('valueErr').textContent=errText(x)}finally{b.disabled=false}};
$('valueSheet').onclick=e=>{if(e.target.id==='valueSheet')closeValue()};
$('valueForm').onsubmit=async e=>{
  e.preventDefault();const err=$('valueErr');err.textContent='';
  const raw=$('pointValue').value.replace(/[$,\s]/g,''),v=parseFloat(raw);
  if(!/^\d*\.?\d+$/.test(raw)||!(v>0)){err.textContent='Enter a dollar amount above 0, like 0.10.';return}
  if(v>100000){err.textContent='That amount is too large.';return}
  $('valueGo').disabled=true;
  try{await rpc('finish_game',{p_player:me.player_id,p_token:me.token,p_value:v});closeValue();toast('Game finished');fetchRoom()}
  catch(x){err.textContent=errText(x)}
  finally{$('valueGo').disabled=false}
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('confirmSheet').hidden)closeSure();else if(!$('valueSheet').hidden)closeValue();else if(!$('sendSheet').hidden)closeSend()}});

$('reopenBtn').onclick=()=>askSure('Are you sure you want to re-open this game?','Everyone keeps their current points and can carry on sending. The game leaves Game history until it is finished again.',async()=>{
  const c=code;await rpc('reopen_game',{p_code:c});toast('Game re-opened');openRoom(c)});

/* ---------- settings & sub-games ---------- */
$('settingsBtn').onclick=()=>show('settings');
for(const b of document.querySelectorAll('[data-home]'))b.onclick=()=>home();
$('openSubgames').onclick=()=>{show('subgames');drawSubgames()};
$('sgBack').onclick=()=>show('settings');
let sgEditing=null;
async function drawSubgames(){
  await loadGroups();
  $('sgEmpty').hidden=groups.length>0;
  $('sgList').innerHTML=groups.map(g=>g.id===sgEditing
    ?`<form class="sg" data-id="${esc(g.id)}"><input value="${esc(g.name)}" maxlength="32" aria-label="Sub-game name"><button class="pri" type="submit">Save</button><button class="ghost" type="button" data-cancel>Cancel</button></form>`
    :`<div class="sg" data-id="${esc(g.id)}"><span class="nm">${esc(g.name)}</span><button class="ghost" type="button" data-edit>Edit name</button><button class="ghost del" type="button" data-del>Delete</button></div>`).join('');
  const f=$('sgList').querySelector('form input');if(f){f.focus();f.select()}
}
$('sgList').onclick=e=>{
  const row=e.target.closest('[data-id]');if(!row)return;const id=row.dataset.id,g=groups.find(x=>x.id===id);
  if(e.target.closest('[data-edit]')){sgEditing=id;$('sgErr').textContent='';drawSubgames()}
  else if(e.target.closest('[data-cancel]')){sgEditing=null;drawSubgames()}
  else if(e.target.closest('[data-del]'))askSure('Are you sure you want to delete this sub-game?',`“${g?.name}” will be removed. Its games stay in Game history and on the All games scoreboard.`,async()=>{await rpc('delete_group',{p_id:id});if(viewGroup===id)viewGroup='';toast('Sub-game deleted');drawSubgames()});
};
$('sgList').onsubmit=async e=>{e.preventDefault();const f=e.target,id=f.dataset.id,v=f.querySelector('input').value;$('sgErr').textContent='';
  try{await rpc('rename_group',{p_id:id,p_name:v});sgEditing=null;toast('Sub-game renamed');drawSubgames()}catch(x){$('sgErr').textContent=errText(x)}};
$('sgAdd').onsubmit=async e=>{e.preventDefault();$('sgErr').textContent='';const v=$('sgNew').value.trim();if(!v){$('sgErr').textContent='Type a name first.';return}
  try{await rpc('create_group',{p_name:v});$('sgNew').value='';toast('Sub-game added');drawSubgames()}catch(x){$('sgErr').textContent=errText(x)}};

$('resetAllBtn').onclick=()=>askSure('Are you sure you want to reset all games?','This erases every game, all game history and the whole scoreboard for everyone using the app.',async()=>{
  askSure('Are you really sure?',"This can't be undone. Every game, every result and every score will be gone for good.",async()=>{
    closeSure();const pin=await askPin('Enter the admin PIN to reset all games');if(!pin)return;
    await rpc('reset_all_games',{p_pin:pin});
    try{localStorage.removeItem('pr:ids')}catch{}
    toast('All games reset');home()});
});

/* ---------- admin PIN ---------- */
let pinResolve=null;
function askPin(title){
  return new Promise(res=>{
    pinResolve=res;$('pinTitle').textContent=title||'Enter the admin PIN';$('pinInput').value='';$('pinErr').textContent='';
    $('pinSheet').hidden=false;setTimeout(()=>$('pinInput').focus(),50);
  });
}
function closePin(v){$('pinSheet').hidden=true;const r=pinResolve;pinResolve=null;r&&r(v)}
$('pinCancel').onclick=()=>closePin(null);
$('pinSheet').onclick=e=>{if(e.target.id==='pinSheet')closePin(null)};
$('pinForm').onsubmit=async e=>{
  e.preventDefault();const p=$('pinInput').value.trim();if(!p){$('pinErr').textContent='Enter the PIN.';return}
  $('pinGo').disabled=true;
  try{const ok=await rpc('check_admin',{p_pin:p});if(ok)closePin(p);else{$('pinErr').textContent='Wrong PIN.';$('pinInput').select()}}
  catch(x){$('pinErr').textContent=errText(x)}finally{$('pinGo').disabled=false}
};

/* ---------- Settings > Players (kick by name) ---------- */
let adminPin=null;
$('openPlayers').onclick=async()=>{const pin=await askPin('Enter the admin PIN to manage players');if(!pin)return;adminPin=pin;show('players');drawPlayers()};
$('plBack').onclick=()=>{adminPin=null;show('settings')};
async function drawPlayers(){
  $('plMsg').textContent='Loading…';
  try{
    const list=await rpc('admin_players',{p_pin:adminPin});
    $('plMsg').textContent=list.length?'':'No players yet.';
    $('plList').innerHTML=list.map(p=>`<div class="pl" data-name="${esc(p.name)}"><span class="nm">${esc(p.name)}<small class="tip" style="margin:0">${p.banned?'Blocked':p.devices+' device'+(p.devices==1?'':'s')}</small></span>${p.banned?`<button type="button" class="ghost" data-unban>Unblock</button>`:`<button type="button" class="ghost kick" data-kick>Kick</button>`}</div>`).join('');
  }catch(x){$('plMsg').textContent=errText(x)}
}
$('plList').onclick=e=>{
  const row=e.target.closest('[data-name]');if(!row)return;const n=row.dataset.name;
  if(e.target.closest('[data-kick]'))askSure(`Are you sure you want to kick ${n}?`,`Every phone that has played as “${n}” goes back to the password screen, and the name “${n}” can't be used again until you unblock it.`,async()=>{
    const k=await rpc('kick_name',{p_pin:adminPin,p_name:n});toast(`${n} kicked${k?` from ${k} device${k==1?'':'s'}`:''}`);drawPlayers()});
  else if(e.target.closest('[data-unban]'))askSure(`Unblock ${n}?`,`The name “${n}” can be used again. Phones that were kicked still need the password to get back in.`,async()=>{
    await rpc('unban_name',{p_pin:adminPin,p_name:n});toast(`${n} unblocked`);drawPlayers()});
};

/* ---------- this device: checks in every few seconds ---------- */
function deviceId(){
  let d=null;try{d=localStorage.getItem('pr:dev')}catch{}
  if(!d){d=(crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16)));try{localStorage.setItem('pr:dev',d)}catch{}}
  return d;
}
let statusT=null,locked=false;
async function checkStatus(){
  if(!sb||locked||document.hidden)return;
  const names=[...new Set(Object.values(loadIds()).map(v=>v.name).filter(Boolean))];
  const {data}=await sb.rpc('device_status',{p_names:names});
  if(data==='kicked'||data==='bad_pass')lockOut(data);
}
/* back to the password screen: kicked, or the password was changed */
function lockOut(why){
  if(locked)return;locked=true;clearInterval(statusT);
  try{localStorage.removeItem('pr:pass');if(why==='kicked'){localStorage.removeItem('pr:dev');localStorage.removeItem('pr:ids');localStorage.removeItem('pr:name')}}catch{}
  for(const id of ['sendSheet','confirmSheet','valueSheet','pinSheet'])$(id).hidden=true;document.body.style.overflow='';
  stopRoom();sb=null;show('gate');
  $('gateErr').textContent=why==='kicked'?"You've been removed from the app. Enter the password to come back.":'The password has changed. Enter the new password.';
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkStatus()});

/* ---------- start ---------- */
function route(){if(!sb)return;const c=location.hash.slice(1).toUpperCase();if(isCode(c)){if(c!==code)openRoom(c)}else if(code)home()}
/* Password screen: asked once per device. The password is remembered on this
   device and checked again quietly each time the app opens; the database checks it on every change. */
let started=false;
function start(){
  locked=false;clearInterval(statusT);statusT=setInterval(checkStatus,8000);checkStatus();
  if(!started){started=true;window.addEventListener('hashchange',route)}
  const c=location.hash.slice(1).toUpperCase();
  if(isCode(c)){
    if(!loadIds()[c])$('joinCode').value=c;
    openRoom(c);
  }else home();
}
if(!window.supabase){show('nodb')}else{
  const opts={auth:{persistSession:false,autoRefreshToken:false}};
  const gateClient=window.supabase.createClient(SB_URL,SB_KEY,opts);
  const unlock=p=>{sb=window.supabase.createClient(SB_URL,SB_KEY,{...opts,global:{headers:{'x-app-pass':p,'x-device-id':deviceId()}}});start()};
  let saved=null;try{saved=localStorage.getItem('pr:pass')}catch{}
  if(saved){
    show('loading');$('loadMsg').textContent='Opening…';
    gateClient.rpc('check_pass',{p:saved}).then(({data,error})=>{
      if(error&&!data){$('loadMsg').textContent="Can't reach the server. Check your connection and reload.";return}
      if(data)unlock(saved);
      else{try{localStorage.removeItem('pr:pass')}catch{}show('gate');$('gateErr').textContent='The password has changed. Enter the new password.'}
    });
  }else show('gate');
  $('gateForm').onsubmit=async e=>{
    e.preventDefault();const err=$('gateErr'),p=$('gatePass').value;err.textContent='';
    if(!p){err.textContent='Enter the password.';return}
    $('gateGo').disabled=true;
    try{
      const {data,error}=await gateClient.rpc('check_pass',{p});
      if(error)throw error;
      if(!data){err.textContent='Wrong password. Try again.';$('gatePass').select();return}
      try{localStorage.setItem('pr:pass',p)}catch{}
      $('gatePass').value='';unlock(p);
    }catch(x){err.textContent=errText(x)}
    finally{$('gateGo').disabled=false}
  };
}
}
