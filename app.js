{
const SB_URL='https://wfkhzurgrcyzefgzbxib.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indma2h6dXJncmN5emVmZ3pieGliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMjUyNjYsImV4cCI6MjExMjcwMTI2Nn0.kKdsXTBzTuxSQBGA77eCbyA4rYARZB6BfTrlaF_ADMg';
const $=s=>document.getElementById(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLORS=['#ff6b2c','#6c5ce7','#00a8a8','#e84393','#2d98da','#c47f00','#8854d0','#20bf6b'];
const fmt=n=>(Math.round(n*100)/100).toLocaleString(undefined,{maximumFractionDigits:2});
const isCode=c=>/^[A-Z0-9]{6}$/.test(c);

let sb=null,code=null,room=null,players=new Map(),txs=[],chan=null,sendTo=null,me=null,loadSeq=0,refetchT=null;

/* identities saved on this phone: {CODE:{player_id,token,name,roomName,at}} */
function loadIds(){try{return JSON.parse(localStorage.getItem('pr:ids')||'{}')}catch{return {}}}
function saveId(c,v){const a=loadIds();a[c]=v;try{localStorage.setItem('pr:ids',JSON.stringify(a))}catch{}}
function lastName(){try{return localStorage.getItem('pr:name')||''}catch{return ''}}
function setLastName(n){try{localStorage.setItem('pr:name',n)}catch{}}

function show(v){for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==v}
function toast(m){const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,2400)}
function colorFor(id){let h=0;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return COLORS[h%COLORS.length]}
function cleanName(s){return s.trim().replace(/\s+/g,' ').slice(0,24)}
function errText(e){
  const m=(e&&(e.message||e.details))||'';
  if(m.includes('room_not_found'))return 'No room with that code.';
  if(m.includes('name_taken'))return 'Someone in this room already has that name. Pick another.';
  if(m.includes('not_authorised'))return "This phone isn't recognised for this room. Rejoin with a new name.";
  if(m.includes('not_owner'))return 'Only the person who made the room can reset it.';
  if(m.includes('bad_name')||m.includes('bad_room_name'))return 'Names must be 1–24 characters.';
  if(/fetch|network/i.test(m))return 'No connection. Check your internet and try again.';
  return 'Something went wrong. Try again.';
}
function ago(t){const s=(Date.now()-t)/1000;if(s<60)return 'now';if(s<3600)return Math.floor(s/60)+'m';if(s<86400)return Math.floor(s/3600)+'h';return new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'})}
async function rpc(fn,args){const {data,error}=await sb.rpc(fn,args);if(error)throw error;return data}

/* ---------- home ---------- */
function home(msg){
  stopRoom();show('home');
  $('joinName').value||=lastName();$('newName').value||=lastName();
  $('joinErr').textContent=msg||'';
  const rs=Object.entries(loadIds()).map(([c,v])=>({code:c,...v})).sort((a,b)=>(b.at||0)-(a.at||0));
  $('myRoomsWrap').hidden=!rs.length;
  $('myRooms').innerHTML=rs.map(r=>`<button type="button" data-code="${esc(r.code)}"><span>${esc(r.roomName||'Room')}<br><small style="letter-spacing:0">as ${esc(r.name)}</small></span><small>${esc(r.code)}</small></button>`).join('');
}
function tab(join){$('tabJoin').setAttribute('aria-selected',join);$('tabNew').setAttribute('aria-selected',!join);$('joinForm').hidden=!join;$('newForm').hidden=join}
$('tabJoin').onclick=()=>tab(true);$('tabNew').onclick=()=>tab(false);
$('myRooms').onclick=e=>{const b=e.target.closest('button[data-code]');if(b)location.hash=b.dataset.code};

async function doJoin(c,name){
  const r=await rpc('join_room',{p_code:c,p_name:name});
  const {data}=await sb.from('rooms').select('name').eq('code',r.room).maybeSingle();
  saveId(r.room,{player_id:r.player_id,token:r.token,name,roomName:data?.name||'Room',at:Date.now()});
  setLastName(name);return r.room;
}
$('joinForm').onsubmit=async e=>{
  e.preventDefault();const err=$('joinErr');err.textContent='';
  const c=$('joinCode').value.trim().toUpperCase(),name=cleanName($('joinName').value);
  if(!isCode(c)){err.textContent='Room codes are 6 letters or numbers.';return}
  if(loadIds()[c]){location.hash=c;return}
  if(!name){err.textContent='Enter your name.';return}
  const b=e.submitter;if(b)b.disabled=true;
  try{location.hash=await doJoin(c,name)}catch(x){err.textContent=errText(x)}finally{if(b)b.disabled=false}
};
$('newForm').onsubmit=async e=>{
  e.preventDefault();const err=$('newErr');err.textContent='';
  const rn=$('newRoom').value.trim().slice(0,32),name=cleanName($('newName').value);
  if(!rn){err.textContent='Give the room a name.';return}
  if(!name){err.textContent='Enter your name.';return}
  const b=e.submitter;if(b)b.disabled=true;
  try{
    const r=await rpc('create_room',{p_room_name:rn,p_name:name});
    saveId(r.room,{player_id:r.player_id,token:r.token,name,roomName:rn,at:Date.now()});setLastName(name);
    location.hash=r.room;
  }catch(x){err.textContent=errText(x)}finally{if(b)b.disabled=false}
};

/* ---------- room ---------- */
function stopRoom(){if(chan){sb.removeChannel(chan);chan=null}players=new Map();txs=[];room=null;code=null;me=null}
async function fetchRoom(){
  const c=code,seq=++loadSeq;
  const [p,t]=await Promise.all([
    sb.from('players').select('id,name,created_at').eq('room_code',c),
    sb.from('transfers').select('id,from_id,to_id,amount,created_at').eq('room_code',c).order('created_at',{ascending:false}).limit(1000)
  ]);
  if(c!==code||seq!==loadSeq)return;
  if(p.error||t.error){$('boardHint').textContent="Can't reach the room right now — scores may be out of date.";return}
  players=new Map(p.data.map(x=>[x.id,x]));
  txs=t.data.map(x=>({...x,amount:Number(x.amount),at:Date.parse(x.created_at)}));
  $('boardHint').dataset.err='';render();
}
function scheduleFetch(){clearTimeout(refetchT);refetchT=setTimeout(fetchRoom,150)}
async function openRoom(c){
  stopRoom();code=c;show('loading');$('loadMsg').textContent='Opening room…';
  const {data,error}=await sb.from('rooms').select('code,name,owner_id').eq('code',c).maybeSingle();
  if(code!==c)return;
  if(error){$('loadMsg').textContent="Can't reach the server. Check your connection and reload.";return}
  if(!data){history.replaceState(null,'',location.pathname);home('No room with code '+c+'.');return}
  room=data;me=loadIds()[c]||null;
  if(me){me={...me,roomName:room.name,at:Date.now()};saveId(c,me)}
  $('roomCode').textContent=c;$('roomName').textContent=room.name;
  show('room');$('board').innerHTML='';$('hist').innerHTML='';
  await fetchRoom();
  chan=sb.channel('room-'+c)
    .on('postgres_changes',{event:'*',schema:'public',table:'transfers',filter:'room_code=eq.'+c},scheduleFetch)
    .on('postgres_changes',{event:'*',schema:'public',table:'players',filter:'room_code=eq.'+c},scheduleFetch)
    .subscribe(s=>{if(s==='SUBSCRIBED')scheduleFetch()});
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&code)fetchRoom()});
setInterval(()=>{if(!document.hidden&&code)fetchRoom()},30000);

function nameOf(id){return players.get(id)?.name||'Someone'}
function render(){
  if(!room)return;
  const myId=me&&players.has(me.player_id)?me.player_id:null;
  if(me&&!myId&&players.size)me=null;
  $('resetBtn').hidden=!myId||room.owner_id!==myId;
  const bal=new Map([...players.keys()].map(k=>[k,0]));
  for(const t of txs){bal.set(t.from_id,(bal.get(t.from_id)||0)-t.amount);bal.set(t.to_id,(bal.get(t.to_id)||0)+t.amount)}
  $('joinHere').hidden=!!myId;
  if(!myId&&!$('joinHereName').value)$('joinHereName').value=lastName();
  const rows=[...bal.entries()].sort((a,b)=>b[1]-a[1]||nameOf(a[0]).localeCompare(nameOf(b[0])));
  $('board').innerHTML=rows.map(([id,v])=>{
    const r=Math.round(v*100)/100,cls=r>0?'up':r<0?'down':'even';
    const lbl=r>0?'up':r<0?'owes':'even';
    const n=nameOf(id),mine=id===myId;
    return `<button type="button" class="row${mine?' mine':''}" data-id="${esc(id)}"${mine||!myId?' disabled style="cursor:default"':''}>
      <span class="av" style="background:${colorFor(id)}">${esc(n.charAt(0).toUpperCase())}</span>
      <span class="nm">${esc(n)}<small>${mine?'You':myId?'Tap to send points':''}</small></span>
      <span class="bal ${cls}">${r>0?'+':r<0?'−':''}${fmt(Math.abs(r))}<small>${lbl}</small></span></button>`}).join('');
  $('boardHint').textContent=rows.length<2?'Share the room code so friends can join.':'';
  const h=txs.slice(0,60);
  $('histEmpty').hidden=h.length>0;
  $('hist').innerHTML=h.map(t=>`<li><span class="t"><b>${esc(t.from_id===myId?'You':nameOf(t.from_id))}</b> → <b>${esc(t.to_id===myId?'You':nameOf(t.to_id))}</b> · <b>${fmt(t.amount)}</b></span><time>${ago(t.at)}</time>${t.from_id===myId?`<button type="button" class="ghost" data-undo="${esc(t.id)}">Undo</button>`:''}</li>`).join('');
}
$('board').onclick=e=>{const b=e.target.closest('.row');if(!b||b.disabled)return;openSend(b.dataset.id)};
$('hist').onclick=async e=>{const b=e.target.closest('[data-undo]');if(!b||!me)return;b.disabled=true;
  try{await rpc('undo_transfer',{p_player:me.player_id,p_token:me.token,p_transfer:b.dataset.undo});toast('Transfer undone');fetchRoom()}catch(x){b.disabled=false;toast(errText(x))}};
$('joinHereForm').onsubmit=async e=>{e.preventDefault();const err=$('joinHereErr');err.textContent='';
  const name=cleanName($('joinHereName').value);if(!name){err.textContent='Enter your name.';return}
  try{await doJoin(code,name);me=loadIds()[code];fetchRoom()}catch(x){err.textContent=errText(x)}};
$('backBtn').onclick=()=>{history.replaceState(null,'',location.pathname);home()};
function inviteLink(){return location.origin+location.pathname+'#'+code}
$('copyCode').onclick=async()=>{
  const url=inviteLink(),text=`Join my points room "${room?.name||''}" — code ${code}`;
  try{if(navigator.share){await navigator.share({title:'Points room',text,url});return}}catch(x){if(x?.name==='AbortError')return}
  try{await navigator.clipboard.writeText(url);$('copyLbl').textContent='Link copied';setTimeout(()=>$('copyLbl').textContent='Invite',1500)}catch{toast('Room code: '+code)}
};

/* ---------- send sheet ---------- */
$('quick').innerHTML=[10,25,50,100].map(n=>`<button type="button" data-q="${n}">${n}</button>`).join('');
function openSend(id){sendTo=id;$('sendTitle').textContent='Send points to '+nameOf(id);$('amt').value='';$('sendErr').textContent='';$('sendSheet').hidden=false;setTimeout(()=>$('amt').focus(),50)}
function closeSend(){$('sendSheet').hidden=true;sendTo=null}
$('quick').onclick=e=>{const b=e.target.closest('[data-q]');if(b){$('amt').value=b.dataset.q;$('amt').focus()}};
$('sendCancel').onclick=closeSend;
$('sendSheet').onclick=e=>{if(e.target.id==='sendSheet')closeSend()};
$('sendForm').onsubmit=async e=>{
  e.preventDefault();const err=$('sendErr');err.textContent='';
  const raw=$('amt').value.replace(/,/g,'').trim(),amount=Math.round(parseFloat(raw)*100)/100;
  if(!/^\d*\.?\d+$/.test(raw)||!(amount>0)){err.textContent='Enter an amount above 0.';return}
  if(amount>1e9){err.textContent='That amount is too large.';return}
  const to=sendTo;if(!to||!me||to===me.player_id)return;
  $('sendGo').disabled=true;
  try{await rpc('send_points',{p_player:me.player_id,p_token:me.token,p_to:to,p_amount:amount});closeSend();toast(`Sent ${fmt(amount)} to ${nameOf(to)}`);fetchRoom()}
  catch(x){err.textContent=errText(x)}
  finally{$('sendGo').disabled=false}
};

/* ---------- reset ---------- */
$('resetBtn').onclick=()=>$('confirmSheet').hidden=false;
$('confNo').onclick=()=>$('confirmSheet').hidden=true;
$('confYes').onclick=async()=>{$('confYes').disabled=true;
  try{await rpc('reset_room',{p_player:me.player_id,p_token:me.token});toast('Scores reset');fetchRoom()}
  catch(x){toast(errText(x))}
  finally{$('confYes').disabled=false;$('confirmSheet').hidden=true}};

/* ---------- start ---------- */
function route(){const c=location.hash.slice(1).toUpperCase();if(isCode(c)){if(c!==code)openRoom(c)}else if(code)home()}
if(!window.supabase){show('nodb')}else{
  sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  window.addEventListener('hashchange',route);
  const c=location.hash.slice(1).toUpperCase();
  if(isCode(c)){
    if(!loadIds()[c])$('joinCode').value=c;
    openRoom(c);
  }else home();
}
}
