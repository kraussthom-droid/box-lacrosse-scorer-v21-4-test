/* Offline-first. IndexedDB is the authoritative on-device event store. */
const DB='box-lacrosse-v2', STORE='state';let db, state, pendingEntry=null, syncing=false;
const $=id=>document.getElementById(id), uuid=()=>crypto.randomUUID(), escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function readState(){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get('app');r.onsuccess=()=>resolve(r.result||{games:[],activeId:null,syncUrl:'',syncKey:''});r.onerror=()=>reject(r.error)})}
function persist(){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(state,'app');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
const active=()=>state.games.find(g=>g.id===state.activeId);
function initRosters(){if(!state.rosters)state.rosters={};for(const team of LEAGUE_DATA.teams){if(!state.rosters[team.id])state.rosters[team.id]=team.roster.map(r=>({...r,teamId:team.id,dirty:false}));}}
function teamId(g,t){const name=(t?g.away:g.home).name;return LEAGUE_DATA.teams.find(x=>x.name.toLowerCase()===name.toLowerCase())?.id||name.toLowerCase().replace(/\s+/g,'-')}
function roster(g,t){const id=teamId(g,t);return g.rosterSnapshot?.[id]||state.rosters[id]||[]}
function gameAttendance(g,t){g.attendance=g.attendance||{};const id=teamId(g,t);if(!g.attendance[id])g.attendance[id]=Object.fromEntries(roster(g,t).map(r=>[r.id,true]));return g.attendance[id]}
function findPlayer(g,t,jersey){return roster(g,t).find(r=>r.jersey===String(jersey))}
function playerId(g,t,jersey){return findPlayer(g,t,jersey)?.id||''}
function enrichEvent(g,e){if(e.type==='goal'){e.scorerId=playerId(g,e.team,e.scorer);e.assistId=e.assist?playerId(g,e.team,e.assist):''}if(e.type==='penalty')e.playerId=playerId(g,e.team,e.player);if(e.type==='save'||e.type==='goalie_change')e.goalieId=playerId(g,e.team,e.goalie);if(e.type==='goal')e.goalieAgainstId=playerId(g,1-e.team,e.goalieAgainst);return e}
// V19: position-independent jersey pads. The game-day dressed list is authoritative.
const V19_FIELDS={scorer:()=>pendingEntry?.team,assist:()=>pendingEntry?.team,penPlayer:()=>pendingEntry?.team,newGoalieNumber:()=>changingTeam,editScorer:()=>Number($('editTeam').value),editAssist:()=>Number($('editTeam').value),editPlayer:()=>Number($('editTeam').value),editGoalie:()=>Number($('editTeam').value),homeGoalie:()=>0,awayGoalie:()=>1};
const V19_OPTIONAL=new Set(['assist','editAssist']);
function v19Dressed(g,t){if(!g)return [];const a=gameAttendance(g,t);return roster(g,t).filter(r=>a[r.id]!==false).sort((x,y)=>Number(x.jersey)-Number(y.jersey))}
function v19Player(g,t,n){return v19Dressed(g,t).find(r=>String(r.jersey)===String(n))}
function v19Require(g,t,n,label,optional=false){if(optional&&n==='')return true;if(!v19Player(g,t,n)){alert(label+' #'+(n||'?')+' is not on the dressed roster. Open Review players to activate or add the player.');return false}return true}
function v19Pad(id,t,allowNone=false){const el=$(id);if(!el)return;let pad=document.getElementById('v19-pad-'+id);if(!pad){pad=document.createElement('div');pad.id='v19-pad-'+id;el.insertAdjacentElement('afterend',pad);el.classList.add('padManaged');el.setAttribute('aria-hidden','true');el.tabIndex=-1}const setup=['homeGoalie','awayGoalie'].includes(id);const g=active();const rs=setup?[]:(g?v19Dressed(g,t):[]);if(setup){const name=$(t?'awayName':'homeName').value.trim();const team=LEAGUE_DATA.teams.find(x=>x.name.toLowerCase()===name.toLowerCase());const list=team?state.rosters[team.id]||team.roster:[];const draft=state.pregameDrafts?.[pregameKey()];const att=draft?.attendance?.[team?.id];rs.push(...list.filter(r=>!att||att[r.id]!==false).sort((x,y)=>Number(x.jersey)-Number(y.jersey)))}pad.innerHTML=rs.length?'<div class="playerPad">'+rs.map(r=>'<button type="button" data-jersey="'+escapeHTML(r.jersey)+'" class="'+(String(el.value)===String(r.jersey)?'picked':'')+'" title="'+escapeHTML(r.name)+'">#'+escapeHTML(r.jersey)+'<small>'+escapeHTML(r.name.split(' ').at(-1))+'</small></button>').join('')+(allowNone?'<button type="button" class="none '+(!el.value?'picked':'')+'" data-jersey="">No assist</button>':'')+'</div>':'<p class="playerPadEmpty">No players available. Check the game-day roster first.</p>';pad.onclick=e=>{const b=e.target.closest('button[data-jersey]');if(!b)return;el.value=b.dataset.jersey;v19Pad(id,t,allowNone)};}
function v19EntryPads(){const g=active();if(!g||!pendingEntry)return;const t=pendingEntry.team;if(pendingEntry.type==='goal'){v19Pad('scorer',t);v19Pad('assist',t,true)}else v19Pad('penPlayer',t)}
function v19EditPads(type){const t=Number($('editTeam').value);if(type==='goal'){v19Pad('editScorer',t);v19Pad('editAssist',t,true)}else if(type==='penalty')v19Pad('editPlayer',t);else v19Pad('editGoalie',t)}
function renderRosters(){const g=active();if(!g)return;$('rosterTeams').innerHTML=[0,1].map(t=>{const att=gameAttendance(g,t),rs=roster(g,t);return `<div class="card"><h3>${escapeHTML((t?g.away:g.home).name)} · ${rs.filter(r=>att[r.id]!==false).length}/${rs.length} playing</h3>${rs.map(r=>`<label style="display:flex;align-items:center;gap:9px;padding:5px 0"><input type="checkbox" data-attteam="${t}" data-attid="${escapeHTML(r.id)}" ${att[r.id]!==false?'checked':''} ${g.status==='final'?'disabled':''} style="width:22px;min-height:22px"><span>#${escapeHTML(r.jersey)} ${escapeHTML(r.name)}${r.goalie?' · G':''}</span></label>`).join('')||'<small>No master roster yet.</small>'}</div>`}).join('');$('addPlayerTeam').options[0].textContent=g.home.name;$('addPlayerTeam').options[1].textContent=g.away.name;$('addPlayerForm').querySelector('button').disabled=g.status==='final'}

const prettyTime=t=>{if(!t)return '';const [h,m]=t.split(':').map(Number);return `${h%12||12}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`};
function events(g){return g.events.filter(e=>!e.deleted)}
function totals(g,team){const ev=events(g);return {goals:ev.filter(e=>e.type==='goal'&&e.team===team).length,saves:ev.filter(e=>e.type==='save'&&e.team===team).length,penalties:ev.filter(e=>e.type==='penalty'&&e.team===team).length}}
function startingGoalie(g,t){return String((t?g.away:g.home).goalie||'')}
function currentGoalie(g,t){let n=startingGoalie(g,t);for(const e of events(g)){if(e.type==='goalie_change'&&e.team===t)n=String(e.goalie||'')}return n}
function validJersey(v,optional=false){return optional&&v===''||/^\d+$/.test(v)}
function markMeta(g,action,before,after){auditLog(g,action,before,after)}
function status(){const last=$('lastSync');if(last)last.textContent=state.lastSyncAt?'Last confirmed sync: '+new Date(state.lastSyncAt).toLocaleString():'No confirmed Google Sheets sync yet.';const count=state.games.reduce((n,g)=>n+g.events.filter(e=>e.dirty).length+(g.metaDirty?1:0),0);$('syncStatus').textContent=!navigator.onLine?`Offline · ${count} pending`:count?`${count} awaiting sync`:'Saved locally ✓';$('syncStatus').title='Local entries remain available offline'}
function show(view){['score','setup','events','summary','history','review'].forEach(n=>{$(n+'View').classList.toggle('hidden',n!==view);(($(n+'Tab'))&&$(n+'Tab').classList.toggle('secondary',n!==view))});render()}
function render(){const g=active();$('scoreView').querySelectorAll('button').forEach(b=>{if(['undoBtn','nextQ','prevQ'].includes(b.id))return});$('gameLabel').textContent=g?`${g.home.name} vs ${g.away.name}${g.scheduledStart?' · '+prettyTime(g.scheduledStart):''}`:'Create a game in Game Setup';$('quarterLabel').textContent=`Q${g?.quarter||1}`;$('quarterText').textContent=`Quarter ${g?.quarter||1}`;$('prevQ').disabled=!g||g.quarter===1;$('nextQ').disabled=!g||g.quarter===4;$('undoBtn').disabled=$('undoReviewBtn').disabled=!g||g.status==='final'||!events(g).length;$('gameStatus').textContent=g?.status==='final'?'Final':g?.status==='review'?'Pending review':'In progress';$('reviewBtn').disabled=!g;
$('teamCards').innerHTML=g?[0,1].map(t=>{const team=t?g.away:g.home,tot=totals(g,t);return `<div class="team" style="--tc:${team.color}"><b>${escapeHTML(team.name)}</b><div class="score">${tot.goals}</div><button data-action="goal" data-team="${t}" ${g.status==='final'?'disabled':''}>+ Goal</button><small>ACTIVE GOALIE #${escapeHTML(currentGoalie(g,t)||'NOT SET')}</small><button class="secondary" data-action="change_goalie" data-team="${t}" ${g.status==='final'?'disabled':''}>Change Goalie</button><small>GOALIE SAVES</small><div class="stat">${tot.saves}</div><button class="secondary" data-action="save" data-team="${t}" ${g.status==='final'?'disabled':''}>+1 Save</button><small>Penalties: ${tot.penalties}</small><button class="secondary" data-action="penalty" data-team="${t}" ${g.status==='final'?'disabled':''}>+ Penalty</button></div>`}).join(''):'<p>Set up your first game to begin.</p>';
$('quarterScores').innerHTML=[1,2,3,4].map(q=>`<div class="${g?.quarter===q?'active':''}"><small>Q${q}</small><br><b>${g?events(g).filter(e=>e.type==='goal'&&e.quarter===q&&e.team===0).length:0}–${g?events(g).filter(e=>e.type==='goal'&&e.quarter===q&&e.team===1).length:0}</b></div>`).join('');
const visibleEvents=g?events(g).filter(e=>($('eventFilter').value==='all'||e.type===$('eventFilter').value)&&($('eventTeamFilter').value==='all'||e.team===Number($('eventTeamFilter').value))):[]; $('eventCount').textContent=g?`${visibleEvents.length} matching events of ${events(g).length} saved · showing newest 40`:'No active game'; $('eventList').innerHTML=g?visibleEvents.slice().reverse().slice(0,40).map(e=>`<div class="event"><div class="between"><span>${e.type==='goal'?'🥍 Goal':e.type==='save'?'🧤 Save':e.type==='goalie_change'?'🔁 Goalie change':'🚩 Penalty'} · ${escapeHTML((e.team?g.away:g.home).name)} · Q${e.quarter}${e.remaining!==null?' · '+escapeHTML(e.remaining):''}</span><button class="secondary" data-delete="${e.id}" ${g.status==='final'?'disabled':''}>Remove</button></div><small>${e.type==='goal'?`#${escapeHTML(e.scorer)}${e.assist?' · Assist #'+escapeHTML(e.assist):' · Unassisted'} · ${e.goalType} · ${e.minute}'`:e.type==='penalty'?`#${escapeHTML(e.player)} · ${escapeHTML(e.infraction)} · ${e.duration||1} min · ${e.minute}'`:e.type==='goalie_change'?`New goalie #${escapeHTML(e.goalie)}`:`Goalie #${escapeHTML(e.goalie||'Unassigned')} save`}</small></div>`).join('')||'<small>No events yet.</small>':'<small>No active game.</small>';
if($('liveSummary'))$('liveSummary').innerHTML=g?buildLiveSummary(g):'<small>Start a game to see summaries.</small>';
if($('rosterSummary'))$('rosterSummary').textContent=g?[0,1].map(t=>{const a=gameAttendance(g,t);return (t?g.away:g.home).name+': '+roster(g,t).filter(r=>a[r.id]!==false).length+' playing'}).join(' · '):'Start a game to review rosters.';
$('gameHistory').innerHTML=state.games.slice().reverse().map(g=>`<div class="event between"><div><b>${escapeHTML(g.home.name)} ${totals(g,0).goals} – ${totals(g,1).goals} ${escapeHTML(g.away.name)}</b><br><small>${escapeHTML(g.date)}${g.scheduledStart?' · Scheduled '+prettyTime(g.scheduledStart):''}${g.actualStart?' · Actual '+prettyTime(g.actualStart):''} · ${g.status||'in progress'} · Q${g.quarter} · ${events(g).length} events</small></div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button data-open="${g.id}">Open</button><button class="secondary" data-attendance-edit="${g.id}">Edit attendance</button><button class="secondary" data-resync="${g.id}">Resync to Google Sheets</button><button class="warn" data-delete-game="${g.id}">Delete game</button></div></div>`).join('')||'<small>No games saved.</small>';status()}
async function commit(){await persist();render();if(navigator.onLine)sync().catch(()=>{})}
function elapsedTime(){const raw=$('remainingSec').value.trim(),m=Number($('remainingMin').value),s=raw===''?0:Number(raw);if($('remainingMin').value===''||!Number.isInteger(m)||!Number.isInteger(s)||m<0||m>12||s<0||s>59||m*60+s>720)return null;const elapsed=720-(m*60+s);return {remaining:raw===''?String(m).padStart(2,'0')+':--':`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`,secondsKnown:raw!=='',elapsed,minute:Math.max(1,Math.ceil(elapsed/60))}}
function clockPreview(){const t=elapsedTime();$('clockHelp').textContent=t?`Elapsed: ${Math.floor(t.elapsed/60)}:${String(t.elapsed%60).padStart(2,'0')} · Scoring minute ${t.minute}'`:'Enter a valid time from 12:00 to 00:00'}
function openEntry(type,team){pendingEntry={type,team};$('entryTitle').textContent=`${type==='goal'?'Goal':'Penalty'} · ${(team?active().away:active().home).name}`;$('goalFields').classList.toggle('hidden',type!=='goal');$('penaltyFields').classList.toggle('hidden',type!=='penalty');$('scorer').required=type==='goal';$('penPlayer').required=type==='penalty';$('remainingMin').value='';$('remainingSec').value='';$('scorer').value='';$('assist').value='';$('penPlayer').value='';$('goalType').value='EV';$('infraction').value='Slashing';$('penDuration').value='1';clockPreview();v19EntryPads();$('entryDialog').showModal()}
let changingTeam=null;
function openGoalieChange(t){const g=active();changingTeam=t;$('goalieTitle').textContent=`Change goalie · ${(t?g.away:g.home).name} (currently #${currentGoalie(g,t)||'none'})`;$('newGoalieNumber').value='';$('goalieQuarter').value=String(g.quarter);$('goalieMin').value='';$('goalieSec').value='';$('goalieChangeMode').value='substitution';v19Pad('newGoalieNumber',t);$('goalieDialog').showModal()}
$('cancelGoalie').onclick=()=>$('goalieDialog').close();
$('goalieForm').onsubmit=async ev=>{ev.preventDefault();const g=active();if(!g||g.status==='final')return;const n=$('newGoalieNumber').value.trim(),m=$('goalieMin').value.trim(),s=$('goalieSec').value.trim();if(!validJersey(n)){alert('Enter a goalie jersey number.');return}if(!v19Require(g,changingTeam,n,'Goalie'))return;if($('goalieChangeMode').value==='opening'){if(Number($('goalieQuarter').value)!==1||events(g).some(e=>e.type!=='goalie_change'||Number(e.quarter)!==1||e.elapsed!==0)){alert('Opening correction is only available before recorded play.');return}if(!confirm('Confirm no game time has elapsed.'))return;$('goalieDialog').close();await addEvent({type:'goalie_change',team:changingTeam,goalie:n,quarter:1,remaining:'12:00',elapsed:0});return}if(m===''){alert('Enter the game time for a substitution.');return}if(m!==''&&(!Number.isInteger(Number(m))||Number(m)<0||Number(m)>12||s!==''&&(!Number.isInteger(Number(s))||Number(s)<0||Number(s)>59)||Number(m)*60+Number(s||0)>720)){alert('Enter a valid scoreboard time.');return}const remaining=m===''?null:String(m).padStart(2,'0')+':'+(s===''?'--':String(s).padStart(2,'0'));$('goalieDialog').close();await addEvent({type:'goalie_change',team:changingTeam,goalie:n,quarter:Number($('goalieQuarter').value),remaining,elapsed:m===''?null:720-(Number(m)*60+Number(s||0))})};
async function addEvent(e){const g=active();if(g.status==='final')return;enrichEvent(g,e);g.events.push({...e,id:uuid(),quarter:e.quarter||g.quarter,createdAt:new Date().toISOString(),deleted:false,dirty:true,version:1});await commit()}
// Reconcile roster additions against server-confirmed IDs, including players created in V12.
function localRosterAdditions(){const seeds=new Set(LEAGUE_DATA.teams.flatMap(t=>t.roster.map(r=>r.id)));return Object.values(state.rosters||{}).flat().filter(r=>r.id&&r.teamId&&r.dirty&&!seeds.has(r.id)&&(!state.confirmedRosterIds||!state.confirmedRosterIds.includes(r.id)))}
function mergeServerRosters(rows){
  let added=0,updated=0;
  for(const r of rows||[]){
    if(!r.id||!r.teamId||!r.name)continue;
    const rs=state.rosters[r.teamId]||(state.rosters[r.teamId]=[]);
    const existing=rs.find(x=>x.id===r.id);
    if(existing){
      // Never overwrite a locally added player that has not yet been confirmed by the server.
      if(existing.dirty && !(state.confirmedRosterIds||[]).includes(r.id))continue;
      const jersey=String(r.jersey),name=String(r.name),goalie=!!r.goalie;
      if(existing.jersey!==jersey||existing.name!==name||!!existing.goalie!==goalie){
        existing.jersey=jersey;existing.name=name;existing.goalie=goalie;updated++;
      }
      continue;
    }
    // Do not create a second local identity for a matching player.
    if(rs.some(x=>String(x.jersey)===String(r.jersey)&&String(x.name).toLowerCase()===String(r.name).toLowerCase()))continue;
    rs.push({...r,jersey:String(r.jersey),goalie:!!r.goalie,dirty:false});added++;
  }
  return {added,updated,received:Array.isArray(rows)?rows.length:0};
}
async function sync(force=false){if(syncing){if(force)$('notice').textContent='Sync already running; please wait.';return}if(!navigator.onLine){if(force)$('notice').textContent='Offline: sync will resume when connected.';return}if(!state.syncUrl||!state.syncKey){if(force)$('notice').textContent='Enter and save the Apps Script URL and sync key first.';return}syncing=true;if(force)$('notice').textContent='Contacting Google Sheets…';try{if(!state.confirmedRosterIds)state.confirmedRosterIds=[];const rosterBatch=localRosterAdditions();const games=state.games.filter(g=>!g.importHold&&(g.metaDirty||g.events.some(e=>e.dirty)));if(!games.length){if(force)$('notice').textContent='No game to sync. Start or open a game first.';return}for(const g of games){const batch=g.events.filter(e=>e.dirty),snapshot=batch.map(e=>({id:e.id,version:e.version||0})),gameVersion=g.version||0;const payload={key:state.syncKey,game:{id:g.id,date:g.date,home:g.home,away:g.away,quarter:g.quarter,status:g.status||'in_progress',verifiedHome:g.verifiedHome,verifiedAway:g.verifiedAway,finalizedAt:g.finalizedAt||'',audit:g.audit||[],scheduledStart:g.scheduledStart||'',actualStart:g.actualStart||'',referees:g.referees||[]},events:batch,rosterUpdates:rosterBatch,attendance:g.attendance||{},gameRosters:g.rosterSnapshot||null,rosterCorrection:g.rosterCorrection===true,includeRosters:force};const response=await fetch(state.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),redirect:'follow'});if(!response.ok)throw Error('HTTP '+response.status);const result=await response.json();if(!result.ok)throw Error(result.error||'Sync rejected');if(!Array.isArray(result.rosterConfirmed))throw Error('Apps Script is not V12.1 yet; roster confirmation missing. Update deployment first.');const confirmed=new Set(result.rosterConfirmed);for(const r of rosterBatch){if(!confirmed.has(r.id))throw Error('Player '+r.name+' was not confirmed in Rosters');if(!state.confirmedRosterIds.includes(r.id))state.confirmedRosterIds.push(r.id);const live=(state.rosters[r.teamId]||[]).find(x=>x.id===r.id);if(live)live.dirty=false}const sent=new Map(snapshot.map(e=>[e.id,e.version]));for(const e of g.events){if(sent.has(e.id)&&sent.get(e.id)===(e.version||0))e.dirty=false}if((g.version||0)===gameVersion)g.metaDirty=false;const rosterResult=mergeServerRosters(result.masterRosters);state.lastSyncAt=new Date().toISOString();await persist();if(force)$('notice').textContent='Server confirmed sync: '+rosterBatch.length+' player additions verified in Rosters; '+rosterResult.received+' master roster records received; '+rosterResult.updated+' existing players updated; '+rosterResult.added+' new players added.'}}catch(e){$('notice').textContent='Sync pending: '+e.message}finally{syncing=false;status()}}
// V18: explicitly restore one complete saved game, including previously synced events.
// This never edits the local game or its sync/dirty flags. The server upserts by game/event ID.
async function resyncSavedGame(gameId){
  const g=state.games.find(x=>x.id===gameId);
  if(!g)return;
  if(syncing){alert('Another sync is running. Please try again.');return}
  if(!navigator.onLine){alert('Connect to the internet before resyncing.');return}
  if(!state.syncUrl||!state.syncKey){alert('Save the Google Sheets URL and sync key first.');return}
  if(!confirm(`Resend the complete saved game ${g.home.name} vs ${g.away.name} (${g.date}) to Google Sheets? This restores all ${g.events.length} recorded events and attendance, including corrections. It will not change the saved game on this iPad.`))return;
  syncing=true;
  const btn=document.querySelector('button[data-resync="'+CSS.escape(gameId)+'"]');
  if(btn){btn.disabled=true;btn.textContent='Resyncing…'}
  try{
    const payload={key:state.syncKey,game:{id:g.id,date:g.date,home:g.home,away:g.away,quarter:g.quarter,status:g.status||'in_progress',verifiedHome:g.verifiedHome,verifiedAway:g.verifiedAway,finalizedAt:g.finalizedAt||'',audit:g.audit||[],scheduledStart:g.scheduledStart||'',actualStart:g.actualStart||'',referees:g.referees||[]},events:g.events,rosterUpdates:[],attendance:g.attendance||{},gameRosters:g.rosterSnapshot||null,rosterCorrection:g.rosterCorrection===true,includeRosters:false};
    const response=await fetch(state.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),redirect:'follow'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const result=await response.json();
    if(!result.ok)throw Error(result.error||'Google Sheets rejected the upload');
    if(Number(result.received)!==g.events.length)throw Error('Unexpected event confirmation from server');
    delete g.importHold;state.lastSyncAt=new Date().toISOString();await persist();
    $('notice').textContent='Saved game restored: '+result.received+' events sent for '+g.home.name+' vs '+g.away.name+'. Check Games, Events and Game_Attendance in Google Sheets.';
    alert('Google Sheets accepted '+result.received+' events for this game. Check the Events tab, then rebuild season statistics.');
  }catch(err){$('notice').textContent='Saved-game resync failed: '+err.message;alert('Resync failed: '+err.message)}
  finally{syncing=false;render()}
}
$('gameHistory').addEventListener('click',ev=>{const b=ev.target.closest('button[data-resync]');if(b)resyncSavedGame(b.dataset.resync)});
$('scoreTab').onclick=()=>show('score');$('setupTab').onclick=()=>{const g=active();if(g){$('activeReferee1').value=(g.referees||[])[0]||'';$('activeReferee2').value=(g.referees||[])[1]||'';$('officialsGameLabel').textContent='Editing officials for '+g.home.name+' vs '+g.away.name;$('saveSetupReferees').disabled=g.status==='final';}else{$('officialsGameLabel').textContent='No active game to edit.';$('saveSetupReferees').disabled=true;$('activeReferee1').value='';$('activeReferee2').value='';}show('setup');v19Pad('homeGoalie',0);v19Pad('awayGoalie',1);pregameStatus()};$('historyTab').onclick=()=>show('history');$('eventsTab').onclick=()=>show('events');$('summaryTab').onclick=()=>show('summary');$('summaryReviewBtn').onclick=()=>{$('reviewBtn').click()};$('teamCards').onclick=async ev=>{const b=ev.target.closest('button[data-action]');if(!b||!active()||active().status==='final')return;const team=Number(b.dataset.team);if(b.dataset.action==='save'){const goalie=currentGoalie(active(),team);if(!goalie){alert('Set an active goalie before recording saves.');return}if(!v19Require(active(),team,goalie,'Active goalie'))return;await addEvent({type:'save',team,goalie,remaining:null})}else if(b.dataset.action==='change_goalie')openGoalieChange(team);else openEntry(b.dataset.action,team)};
$('entryForm').onsubmit=async ev=>{ev.preventDefault();const t=elapsedTime();if(!t){clockPreview();return}const e={...pendingEntry,...t};if(e.type==='goal'){e.scorer=$('scorer').value.trim();e.assist=$('assist').value.trim();e.goalType=$('goalType').value;e.goalieAgainst=currentGoalie(active(),1-e.team);if(!/^\d+$/.test(e.scorer)||e.assist&&!/^\d+$/.test(e.assist))return}else{e.player=$('penPlayer').value.trim();e.infraction=$('infraction').value;e.duration=Number($('penDuration').value);if(!/^\d+$/.test(e.player))return}if(e.type==='goal'){if(!v19Require(active(),e.team,e.scorer,'Scorer')||!v19Require(active(),e.team,e.assist,'Assist',true))return}else if(!v19Require(active(),e.team,e.player,'Penalized player'))return;$('entryDialog').close();await addEvent(e)};
$('infraction').onchange=()=>{if($('infraction').value==='Dangerous Shot')$('penDuration').value='2'};$('editInfraction').onchange=()=>{if($('editInfraction').value==='Dangerous Shot')$('editPenDuration').value='2'};
$('cancelEntry').onclick=()=>$('entryDialog').close();$('remainingMin').oninput=clockPreview;$('remainingSec').oninput=clockPreview;

function goalieStats(g,t){
 const ev=events(g), m=new Map();
 const ensure=n=>{n=String(n||'').trim();if(!n)return null;if(!m.has(n))m.set(n,{jersey:n,saves:0,ga:0});return m.get(n)};
 ensure(startingGoalie(g,t));
 for(const e of ev){if(e.type==='goalie_change'&&e.team===t)ensure(e.goalie);if(e.type==='save'&&e.team===t){const x=ensure(e.goalie);if(x)x.saves++}if(e.type==='goal'&&e.team!==t){const x=ensure(e.goalieAgainst);if(x)x.ga++}}
 return [...m.values()];
}
function buildLiveSummary(g){
 const ev=events(g), names=[g.home.name,g.away.name];
 const goals=ev.filter(e=>e.type==='goal'),pen=ev.filter(e=>e.type==='penalty');
 const score=goals.slice().sort((a,b)=>a.quarter-b.quarter||(a.elapsed??0)-(b.elapsed??0)).map(e=>`<div class="event">Q${e.quarter} · ${escapeHTML(e.remaining??'—')} · <b>${escapeHTML(names[e.team])}</b> #${escapeHTML(e.scorer)}${e.assist?' (A #'+escapeHTML(e.assist)+')':''}</div>`).join('')||'<small>No goals recorded.</small>';
 const penalties=pen.slice().sort((a,b)=>a.quarter-b.quarter||(a.elapsed??0)-(b.elapsed??0)).map(e=>`<div class="event">Q${e.quarter} · ${escapeHTML(e.remaining??'—')} · <b>${escapeHTML(names[e.team])}</b> #${escapeHTML(e.player)} · ${escapeHTML(e.infraction)} · ${Number(e.duration)||1} min</div>`).join('')||'<small>No penalties recorded.</small>';
 const goalie=[0,1].map(t=>goalieStats(g,t).map(x=>{const shots=x.saves+x.ga;return `<div class="event">${escapeHTML(names[t])} #${escapeHTML(x.jersey)} · ${x.saves} saves · ${x.ga} GA · ${shots} shots · ${shots?(100*x.saves/shots).toFixed(1)+'%':'—'} SV%</div>`}).join('')).join('')||'<small>No goalie statistics yet.</small>';
 return `<details><summary><b>Goals (${goals.length})</b></summary>${score}</details><details><summary><b>Penalties (${pen.length})</b></summary>${penalties}</details><details><summary><b>Goalies / Save percentage</b></summary>${goalie}</details><small>Save percentage uses saves ÷ (saves + recorded goals against). Goals with no assigned goalie are excluded.</small>`;
}
$('eventFilter').onchange=render;
$('eventTeamFilter').onchange=render;
$('saveSetupReferees').onclick=async()=>{const g=active();if(!g){alert('Names entered. Start a new game to apply them.');return}if(g.status==='final'){alert('Reopen the game before changing referees.');return}g.referees=[$('activeReferee1').value.trim(),$('activeReferee2').value.trim()];g.metaDirty=true;g.version=(g.version||0)+1;await commit();alert('Referees saved for '+g.home.name+' vs '+g.away.name);};
$('saveReferees').onclick=async()=>{const g=active();if(!g||g.status==='final')return;g.referees=[1,2,3].map(n=>$('referee'+n).value.trim());g.metaDirty=true;g.version=(g.version||0)+1;await commit();alert('Referee names saved on this iPad.');};

$('nextQ').onclick=async()=>{const g=active();if(g&&g.status!=='final'&&g.quarter<4){g.quarter++;g.version=(g.version||0)+1;g.metaDirty=true;await commit()}};$('prevQ').onclick=async()=>{const g=active();if(g&&g.status!=='final'&&g.quarter>1){g.quarter--;g.version=(g.version||0)+1;g.metaDirty=true;await commit()}};
const undoLastEvent=async()=>{const g=active();if(!g||g.status==='final')return;const e=events(g).at(-1);if(e){e.deleted=true;e.dirty=true;e.version=(e.version||0)+1;await commit()}};$('undoBtn').onclick=undoLastEvent;$('undoReviewBtn').onclick=undoLastEvent;
$('eventList').onclick=async ev=>{const b=ev.target.closest('button[data-delete]');if(!b)return;const e=active().events.find(e=>e.id===b.dataset.delete);if(e&&active().status!=='final'&&confirm('Remove this event?')){e.deleted=true;e.dirty=true;e.version=(e.version||0)+1;await commit()}};
$('captureStart').onclick=()=>{$('actualStart').value=new Date().toTimeString().slice(0,5)};
function fillTeam(which,name){const t=LEAGUE_DATA.teams.find(x=>x.name===name);if(!t)return;$(which+'Name').value=t.name;$(which+'Color').value=t.color}
// V20 schedule selector. Static/offline schedule; future Sheets refresh can replace this source.
const v20Schedule=LEAGUE_DATA.schedule||[];
function v20ScheduleLabel(s){const dt=new Date(s.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});const time=prettyTime(s.start);return `${dt} · ${time} · ${s.team1&&s.team2?s.team1+' / '+s.team2:s.label||'Teams TBA'}`}
function v20LoadSchedule(s){$('pregameRosterDialog').classList.add('hidden');if(!s)return; $('gameDate').value=s.date;$('scheduledStart').value=s.start;$('actualStart').value='';$('homeGoalie').value='';$('awayGoalie').value='';$('homeCaptain').value='';$('awayCaptain').value='';$('confirmHomeAway').checked=false;
if(s.team1&&s.team2){fillTeam('home',s.team1);fillTeam('away',s.team2);$('presetNotice').textContent='Matchup loaded. Home and away are NOT confirmed; verify and check the confirmation box.'}
else{$('homeName').value='';$('awayName').value='';$('presetNotice').textContent='Playoff slot loaded: '+(s.label||'teams to be announced')+'. Enter both confirmed teams and verify home/away before starting.'}
v19Pad('homeGoalie',0);v19Pad('awayGoalie',1);pregameStatus()}
$('scheduledGameSelect').innerHTML=v20Schedule.map(s=>`<option value="${s.id}">${escapeHTML(v20ScheduleLabel(s))}</option>`).join('');
$('loadScheduledGame').onclick=()=>v20LoadSchedule(v20Schedule.find(s=>s.id===$('scheduledGameSelect').value));
$('clearScheduledGame').onclick=()=>{$('gameDate').value=new Date().toLocaleDateString('en-CA');$('scheduledStart').value='';$('actualStart').value='';['homeName','awayName','homeGoalie','awayGoalie','homeCaptain','awayCaptain'].forEach(id=>$(id).value='');$('confirmHomeAway').checked=false;$('presetNotice').textContent='Manual setup: enter both teams, then confirm home/away.';v19Pad('homeGoalie',0);v19Pad('awayGoalie',1);pregameStatus()};
$('homeName').addEventListener('change',()=>{$('confirmHomeAway').checked=false;v19Pad('homeGoalie',0)});$('awayName').addEventListener('change',()=>{$('confirmHomeAway').checked=false;v19Pad('awayGoalie',1)});
$('swapTeams').onclick=()=>{$('pregameRosterDialog').classList.add('hidden');$('confirmHomeAway').checked=false;const hn=$('homeName').value,hc=$('homeColor').value,hg=$('homeGoalie').value,hcap=$('homeCaptain').value;$('homeName').value=$('awayName').value;$('homeColor').value=$('awayColor').value;$('awayName').value=hn;$('awayColor').value=hc;$('homeGoalie').value=$('awayGoalie').value;$('awayGoalie').value=hg;$('homeCaptain').value=$('awayCaptain').value;$('awayCaptain').value=hcap;v19Pad('homeGoalie',0);v19Pad('awayGoalie',1);pregameStatus()};

// Pregame attendance is stored as a draft, never as an unfinished game.
// Drafts are keyed by the two selected teams, regardless of home/away order.
function pregameNames(){return [$('homeName').value.trim(),$('awayName').value.trim()]}
function pregameKey(){return pregameNames().slice().sort().join('|')}
function pregameDraft(){state.pregameDrafts=state.pregameDrafts||{};const key=pregameKey();return state.pregameDrafts[key]||(state.pregameDrafts[key]={attendance:{},reviewed:false})}
function pregameGame(){const [home,away]=pregameNames();return {home:{name:home},away:{name:away},attendance:pregameDraft().attendance,rosterSnapshot:pregameDraft().rosterSnapshot}}
function pregameStatus(){if(!state)return;const names=pregameNames();const ok=names.every(n=>LEAGUE_DATA.teams.some(t=>t.name===n))&&names[0]!==names[1];const status=$('pregameRosterStatus');if(!ok){status.textContent='Choose two different league teams to review attendance.';return}const d=pregameDraft(),g=pregameGame();status.textContent=(d.reviewed?'Reviewed':'Not yet reviewed')+' · '+names.map((n,t)=>n+': '+v19Dressed(g,t).length+' dressed').join(' · ')}
function renderPregameRosters(){const g=pregameGame();$('pregameRosterTeams').innerHTML=[0,1].map(t=>{const att=gameAttendance(g,t),rs=roster(g,t);return '<div class="card"><h3>'+escapeHTML((t?g.away:g.home).name)+' · '+rs.filter(r=>att[r.id]!==false).length+'/'+rs.length+' dressed</h3>'+rs.map(r=>'<label style="display:flex;align-items:center;gap:9px;padding:5px 0"><input type="checkbox" data-preteam="'+t+'" data-preid="'+escapeHTML(r.id)+'" '+(att[r.id]!==false?'checked':'')+' style="width:22px;min-height:22px"><span>#'+escapeHTML(r.jersey)+' '+escapeHTML(r.name)+(r.goalie?' · G':'')+'</span></label>').join('')+'</div>'}).join('');$('pregameAddPlayerTeam').options[0].textContent=g.home.name;$('pregameAddPlayerTeam').options[1].textContent=g.away.name;pregameStatus()}
$('pregameRosterBtn').onclick=()=>{const [h,a]=pregameNames();if(!LEAGUE_DATA.teams.some(t=>t.name===h)||!LEAGUE_DATA.teams.some(t=>t.name===a)||h===a){alert('Select two different league teams first.');return}renderPregameRosters();$('pregameRosterDialog').classList.remove('hidden');$('pregameRosterDialog').scrollIntoView({behavior:'smooth',block:'start'})};
$('closePregameRoster').onclick=async()=>{pregameDraft().reviewed=true;await persist();$('pregameRosterDialog').classList.add('hidden');pregameStatus();v19Pad('homeGoalie',0);v19Pad('awayGoalie',1);pregameStatus()};
$('pregameRosterTeams').onchange=async ev=>{const input=ev.target.closest('input[data-preid]');if(!input)return;const g=pregameGame();gameAttendance(g,Number(input.dataset.preteam))[input.dataset.preid]=input.checked;await persist();renderPregameRosters()};
$('pregameAddPlayerForm').onsubmit=async ev=>{ev.preventDefault();await v214Add('pregameAddPlayer',true);};
['homeName','awayName'].forEach(id=>$(id).addEventListener('input',pregameStatus));pregameStatus();
$('newGame').onclick=async()=>{if(!pregameDraft().reviewed){alert('Review both pregame rosters and tap Done before starting.');return}if(!$('confirmHomeAway').checked){alert('Please verify home and away, then check the confirmation box before starting.');return}const home=$('homeName').value.trim()||'Home',away=$('awayName').value.trim()||'Away';if(!LEAGUE_DATA.teams.some(t=>t.name===home)||!LEAGUE_DATA.teams.some(t=>t.name===away)||home===away){alert('Select two different, valid league teams before starting.');return}const hg=$('homeGoalie').value.trim(),ag=$('awayGoalie').value.trim(),hc=$('homeCaptain').value.trim(),ac=$('awayCaptain').value.trim();if(!validJersey(hg)||!validJersey(ag)||!validJersey(hc,true)||!validJersey(ac,true)){alert('Enter starting goalie jersey numbers for both teams; captains may be blank.');return}if(!v19Require(pregameGame(),0,hg,'Starting goalie')||!v19Require(pregameGame(),1,ag,'Starting goalie'))return;const g={id:uuid(),date:$('gameDate').value||new Date().toISOString().slice(0,10),scheduledStart:$('scheduledStart').value,actualStart:$('actualStart').value,home:{name:home,color:$('homeColor').value,goalie:hg,captain:hc},away:{name:away,color:$('awayColor').value,goalie:ag,captain:ac},quarter:1,referees:[$('setupReferee1').value.trim(),$('setupReferee2').value.trim()],status:'in_progress',verifiedHome:null,verifiedAway:null,audit:[],events:[],metaDirty:true,version:1};g.rosterSnapshot=Object.fromEntries([0,1].map(t=>[teamId(g,t),structuredClone(roster(pregameGame(),t))]));g.attendance=structuredClone(pregameDraft().attendance);gameAttendance(g,0);gameAttendance(g,1);delete state.pregameDrafts[pregameKey()];state.games.push(g);state.activeId=g.id;$('setupReferee1').value='';$('setupReferee2').value='';await commit();show('score')};
$('gameHistory').addEventListener('click',async ev=>{
 const b=ev.target.closest('button[data-delete-game]');if(!b)return;
 const g=state.games.find(x=>x.id===b.dataset.deleteGame);if(!g||syncing)return;
 if(prompt(`Delete LOCAL game ${g.home.name} ${totals(g,0).goals} – ${totals(g,1).goals} ${g.away.name} (${g.date})? All its pending uploads will be removed. Any records already in Google Sheets remain. Type DELETE to confirm.`)!=='DELETE')return;
 if(syncing)return;syncing=true;const oldGames=state.games,oldActive=state.activeId;
 try{state.games=state.games.filter(x=>x.id!==g.id);if(state.activeId===g.id)state.activeId=null;await persist();render();}
 catch(e){state.games=oldGames;state.activeId=oldActive;alert('Deletion failed: '+e.message)}finally{syncing=false;status()}
});
$('gameHistory').onclick=async ev=>{const b=ev.target.closest('button[data-open]');if(!b)return;state.activeId=b.dataset.open;await commit();show('score')};
// Dedicated roster-only refresh. Unlike ordinary sync, it always asks for the master roster
// and never silently treats an absent masterRosters response as an empty download.
async function refreshMasterRosters(){
  const notice=$('notice'), button=$('refreshRosters');
  if(syncing){notice.textContent='Another sync is still running. Wait for it to finish, then press Refresh rosters again.';return}
  if(!navigator.onLine){notice.textContent='Roster refresh failed: iPad is offline.';return}
  if(!state.syncUrl||!state.syncKey){notice.textContent='Roster refresh failed: save the Apps Script URL and sync key first.';return}
  syncing=true;button.disabled=true;notice.textContent='Refreshing rosters… requesting master roster from Google Sheets.';
  try{
    const payload={key:state.syncKey,action:'readRosters'};
    const response=await fetch(state.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),redirect:'follow'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const result=await response.json();
    if(!result.ok)throw Error(result.error||'Server rejected the refresh');
    if(!Array.isArray(result.masterRosters))throw Error('Server did not return masterRosters. Check that the deployed Code.gs includes readMasterRosters_ and includeRosters support.');
    if(result.masterRosters.length===0)throw Error('Server returned an empty master roster; no local records were changed.');
    const rows=result.masterRosters, next=Object.fromEntries(LEAGUE_DATA.teams.map(t=>[t.id,[]])), ids=new Set();
    for(const r of rows){if(!r.id||!r.name||!next[r.teamId]||ids.has(r.id)||String(r.jersey)==='')throw Error('Invalid or duplicate roster record; no changes made.');ids.add(r.id);next[r.teamId].push({...r,jersey:String(r.jersey),dirty:false});}
    if(Object.values(next).some(rs=>!rs.length))throw Error('At least one team is missing from Google Sheets; no changes made.');
    const old=Object.values(state.rosters).flat(), removed=old.filter(r=>!ids.has(r.id));
    if(!confirm('Replace local master rosters with '+rows.length+' Google Sheets players? '+removed.length+' local-only players will be removed from future rosters. Historical attendance is not changed.'))return;
    for(const g of state.games){if(g.status==='final'&&!g.rosterSnapshot)g.rosterSnapshot=Object.fromEntries([0,1].map(t=>[teamId(g,t),roster(g,t).map(r=>({...r}))]));}
    state.rosters=next;state.confirmedRosterIds=Array.from(ids);state.pregameDrafts={};
    await persist();render();if(active())renderRosters();
    notice.textContent='Roster refresh complete: '+rows.length+' players received; '+removed.length+' local-only players removed.';
  }catch(e){notice.textContent='Roster refresh FAILED: '+e.message}
  finally{syncing=false;button.disabled=false;status()}
}
$('refreshRosters').onclick=refreshMasterRosters;$('saveSync').onclick=async()=>{state.syncUrl=$('syncUrl').value.trim();state.syncKey=$('syncKey').value.trim();await persist();$('notice').textContent='Sync settings saved locally (not yet verified)';status()};$('syncNow').onclick=async()=>{await sync(true)};
$('clearTestGames').onclick=async()=>{if(syncing){alert('A sync is currently running. Wait until it finishes, then try again.');return}if(!confirm('Delete ALL games and pending uploads stored on this iPad? This cannot be undone. Your Google Sheets data will NOT be deleted.'))return;const typed=prompt('Type CLEAR to confirm deleting every local game:');if(typed!=='CLEAR'){if(typed!==null)alert('Reset canceled.');return}const button=$('clearTestGames');button.disabled=true;try{state.games=[];state.activeId=null;state.lastSyncAt=null;await persist();render();show('setup');$('resetNotice').textContent='Local games and pending uploads cleared. Google Sheets sync settings preserved.';$('notice').textContent='Local test history cleared; Google Sheets was not modified.'}catch(e){alert('Reset failed: '+e.message+'. Do not clear Safari data.')}finally{button.disabled=false}};
$('exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),games:state.games},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='lacrosse-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)};
window.addEventListener('online',()=>{status();sync()});window.addEventListener('offline',status);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
(async()=>{try{db=await openDB();state=await readState();initRosters();$('gameDate').value=new Date().toLocaleDateString('en-CA');$('syncUrl').value=state.syncUrl;$('syncKey').value=state.syncKey;render();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});sync()}catch(e){document.body.insertAdjacentHTML('afterbegin','<p class="error">Local storage unavailable: '+escapeHTML(e.message)+'. Do not score a live game.</p>')}})();

// V5 audit and finalization. All changes are persisted in IndexedDB before any network attempt.
let editingId=null;
function auditLog(g,action,before,after){g.audit=g.audit||[];g.audit.push({id:uuid(),at:new Date().toISOString(),action,before,after});g.version=(g.version||0)+1;g.metaDirty=true}
function auditResults(g){const h=totals(g,0).goals,a=totals(g,1).goals;const issues=[];if(g.verifiedHome===null||g.verifiedHome===undefined||g.verifiedAway===null||g.verifiedAway===undefined)issues.push('Enter and save both verified scoreboard totals.');else if(h!==g.verifiedHome||a!==g.verifiedAway)issues.push(`Score mismatch: recorded ${h}–${a}, verified ${g.verifiedHome}–${g.verifiedAway}.`);for(const e of events(g)){if(e.quarter<1||e.quarter>4)issues.push('An event has an invalid quarter.');if(e.type!=='save'&&e.type!=='goalie_change'&&(!Number.isInteger(e.elapsed)||e.elapsed<0||e.elapsed>720))issues.push('An event has an invalid time.');if(e.type==='goal'&&!/^\d+$/.test(e.scorer||''))issues.push('A goal is missing a scorer number.');if(e.type==='save'&&!validJersey(String(e.goalie||'')))issues.push('A save has no assigned goalie.');if(e.type==='goalie_change'&&!validJersey(String(e.goalie||'')))issues.push('A goalie change has no goalie number.');if(e.type==='penalty'&&(!/^\d+$/.test(e.player||'')||!e.infraction))issues.push('A penalty is incomplete.')}return [...new Set(issues)]}
function renderReview(){const g=active();if(!g)return;const ht=totals(g,0),at=totals(g,1);$('reviewTitle').textContent=`${g.home.name} vs ${g.away.name} · ${g.date} · ${g.status==='final'?'FINAL':'Pending review'}`;$('reviewTotals').innerHTML=`<div class="quarter">${[1,2,3,4].map(q=>`<div>Q${q}<br>${events(g).filter(e=>e.type==='goal'&&e.quarter===q&&e.team===0).length}–${events(g).filter(e=>e.type==='goal'&&e.quarter===q&&e.team===1).length}</div>`).join('')}</div><p><b>Goals: ${ht.goals}–${at.goals}</b> · Saves: ${ht.saves}–${at.saves} · Penalties: ${ht.penalties}–${at.penalties}</p>`;$('reviewHomeCaptainLabel').textContent=g.home.name+' captain #';$('reviewAwayCaptainLabel').textContent=g.away.name+' captain #';[1,2,3].forEach(n=>{$('referee'+n).value=(g.referees||[])[n-1]||'';$('referee'+n).disabled=g.status==='final'});$('saveReferees').disabled=g.status==='final';$('reviewHomeCaptain').value=g.home.captain||'';$('reviewAwayCaptain').value=g.away.captain||'';$('reviewHomeCaptain').disabled=g.status==='final';$('reviewAwayCaptain').disabled=g.status==='final';$('saveCaptains').disabled=g.status==='final';$('verifiedHome').value=g.verifiedHome??'';$('verifiedAway').value=g.verifiedAway??'';$('verifiedHome').disabled=g.status==='final';$('verifiedAway').disabled=g.status==='final';$('verifyScores').disabled=g.status==='final';const issues=auditResults(g);$('auditMessage').className=issues.length?'auditBad':'auditGood';$('auditMessage').textContent=issues.length?issues.join(' '):'✓ Audit checks passed. Ready to finalize.';$('reviewEvents').innerHTML=events(g).slice().sort((a,b)=>a.quarter-b.quarter||((a.elapsed||0)-(b.elapsed||0))).map(e=>`<div class="event between"><div><b>Q${e.quarter} · ${escapeHTML((e.team?g.away:g.home).name)} · ${e.type}</b><br><small>${e.remaining??'No time'} · ${e.type==='goal'?`#${escapeHTML(e.scorer)}${e.assist?' assist #'+escapeHTML(e.assist):''} · ${escapeHTML(e.goalType)}`:e.type==='penalty'?`#${escapeHTML(e.player)} · ${escapeHTML(e.infraction)} · ${e.duration||1} min`:e.type==='goalie_change'?`New goalie #${escapeHTML(e.goalie)}`:`Save by goalie #${escapeHTML(e.goalie||'unassigned')}`}</small></div><button class="secondary" data-edit="${e.id}" ${g.status==='final'?'disabled':''}>Edit</button></div>`).join('')||'<p>No events recorded.</p>';$('finalizeBtn').classList.toggle('hidden',g.status==='final');$('finalizeBtn').disabled=issues.length>0;$('reopenBtn').classList.toggle('hidden',g.status!=='final')}
$('reviewBtn').onclick=async()=>{const g=active();if(!g)return;if(g.status==='in_progress'||!g.status){auditLog(g,'mark_pending_review',g.status,'review');g.status='review';await commit()}renderReview();show('review')};$('backReview').onclick=()=>show('score');
$('saveCaptains').onclick=async()=>{const g=active();if(!g||g.status==='final')return;const h=$('reviewHomeCaptain').value.trim(),a=$('reviewAwayCaptain').value.trim();if(!validJersey(h,true)||!validJersey(a,true)){alert('Use jersey numbers only.');return}const before=[g.home.captain||'',g.away.captain||''];g.home.captain=h;g.away.captain=a;markMeta(g,'update_captains',before,[h,a]);await commit();renderReview()};
$('verifyScores').onclick=async()=>{const g=active();if(!g||g.status==='final')return;const h=$('verifiedHome').value,a=$('verifiedAway').value;if(h===''||a===''||!Number.isInteger(Number(h))||!Number.isInteger(Number(a))||Number(h)<0||Number(a)<0){alert('Enter valid nonnegative scores for both teams.');return}const before={home:g.verifiedHome,away:g.verifiedAway};g.verifiedHome=Number(h);g.verifiedAway=Number(a);auditLog(g,'verify_score',before,{home:g.verifiedHome,away:g.verifiedAway});await commit();renderReview()};
$('finalizeBtn').onclick=async()=>{const g=active();if(!g||g.status==='final')return;const issues=auditResults(g);if(issues.length){alert(issues.join(' '));return}if(!confirm(`Finalize ${g.home.name} ${totals(g,0).goals} – ${totals(g,1).goals} ${g.away.name}? The game will be locked until reopened for corrections.`))return;auditLog(g,'finalize','review','final');g.status='final';g.finalizedAt=new Date().toISOString();await commit();renderReview()};
$('reopenBtn').onclick=async()=>{const g=active();if(!g||g.status!=='final')return;if(!confirm('Reopen this final game for corrections? The change will be recorded in the audit history.'))return;auditLog(g,'reopen','final','review');g.status='review';g.finalizedAt=null;await commit();renderReview()};
$('reviewEvents').onclick=ev=>{const b=ev.target.closest('button[data-edit]');const g=active();if(!b||!g||g.status==='final')return;const e=g.events.find(e=>e.id===b.dataset.edit);if(!e)return;editingId=e.id;$('editTeam').value=String(e.team);$('editQuarter').value=String(e.quarter);$('editClock').classList.toggle('hidden',e.type==='save'||e.type==='goalie_change');$('editMin').required=!['save','goalie_change'].includes(e.type);$('editSave').classList.toggle('hidden',e.type!=='save'&&e.type!=='goalie_change');$('editGoalie').value=e.goalie||'';$('editGoal').classList.toggle('hidden',e.type!=='goal');$('editPenalty').classList.toggle('hidden',e.type!=='penalty');const [m,s]=(e.remaining||'').split(':');$('editMin').value=m===''?'':Number(m);$('editSec').value=(!s||s==='--')?'':Number(s);$('editScorer').value=e.scorer||'';$('editAssist').value=e.assist||'';$('editGoalType').value=e.goalType||'EV';$('editPlayer').value=e.player||'';$('editInfraction').value=e.infraction||'Other';$('editPenDuration').value=String(e.duration|| (e.infraction==='Dangerous Shot'?2:1));v19EditPads(e.type);$('editDialog').showModal()};
$('editTeam').onchange=()=>{const g=active(),e=g?.events.find(x=>x.id===editingId);if(!e)return;for(const id of ['editScorer','editAssist','editPlayer','editGoalie'])$(id).value='';v19EditPads(e.type)}; $('cancelEdit').onclick=()=>$('editDialog').close();$('editForm').onsubmit=async ev=>{ev.preventDefault();const g=active();if(!g||g.status==='final')return;const e=g.events.find(x=>x.id===editingId);if(!e)return;const et=Number($('editTeam').value);if(e.type==='goal'&&(!v19Require(g,et,$('editScorer').value.trim(),'Scorer')||!v19Require(g,et,$('editAssist').value.trim(),'Assist',true)))return;if(e.type==='penalty'&&!v19Require(g,et,$('editPlayer').value.trim(),'Penalized player'))return;if((e.type==='save'||e.type==='goalie_change')&&!v19Require(g,et,$('editGoalie').value.trim(),'Goalie'))return;const before=structuredClone(e),rawMin=$('editMin').value.trim(),rawSec=$('editSec').value.trim(),sec=rawSec===''?0:Number(rawSec),t=Number(rawMin)*60+sec;if(e.type!=='save'&&e.type!=='goalie_change'&&(rawMin===''||!Number.isInteger(Number(rawMin))||!Number.isInteger(sec)||t<0||t>720||sec>59||sec<0)){alert('Time must be between 12:00 and 00:00.');return}e.team=Number($('editTeam').value);e.quarter=Number($('editQuarter').value);if(e.type!=='save'&&e.type!=='goalie_change'){e.remaining=String(rawMin).padStart(2,'0')+':'+(rawSec===''?'--':String(sec).padStart(2,'0'));e.secondsKnown=rawSec!=='';e.elapsed=720-t;e.minute=Math.max(1,Math.ceil(e.elapsed/60))}if(e.type==='save'||e.type==='goalie_change'){e.goalie=$('editGoalie').value.trim();if(!validJersey(e.goalie)){alert('Enter the goalie jersey number.');return}}if(e.type==='goal'){e.scorer=$('editScorer').value.trim();e.assist=$('editAssist').value.trim();e.goalType=$('editGoalType').value;e.goalieAgainst=before.team===e.team&&before.quarter===e.quarter?before.goalieAgainst:currentGoalie(g,1-e.team);if(!/^\d+$/.test(e.scorer)||e.assist&&!/^\d+$/.test(e.assist)){alert('Use jersey numbers only.');return}}if(e.type==='penalty'){e.player=$('editPlayer').value.trim();e.infraction=$('editInfraction').value;e.duration=Number($('editPenDuration').value);if(!/^\d+$/.test(e.player)){alert('Enter the penalized player number.');return}}enrichEvent(g,e);e.version=(e.version||0)+1;e.dirty=true;auditLog(g,'edit_event',before,structuredClone(e));$('editDialog').close();await commit();renderReview()};

// Printable offline report: read-only; never changes game data.
$('printReport').onclick=()=>{const g=active();if(g)window.open('./report.html?game='+encodeURIComponent(g.id),'_blank')};

// V12: per-game attendance and permanent master roster additions.
$('rosterBtn').onclick=()=>{if(!active())return;renderRosters();$('rosterDialog').showModal()};
$('closeRoster').onclick=()=>$('rosterDialog').close();
$('rosterTeams').onchange=async ev=>{const input=ev.target.closest('input[data-attid]');const g=active();if(!input||!g||g.status==='final')return;gameAttendance(g,Number(input.dataset.attteam))[input.dataset.attid]=input.checked;g.version=(g.version||0)+1;g.metaDirty=true;await commit();renderRosters()};
$('addPlayerForm').onsubmit=async ev=>{ev.preventDefault();await v214Add('addPlayer',false);};

// Opening-clock changes before any recorded play replace the initial goalie for attendance purposes.
function attendanceParticipation(g,t,pid,confirmedOpening=new Set()){
 const ev=events(g);let opening=playerId(g,t,startingGoalie(g,t));let playSeen=false;
 for(const e of ev){
  const openingChange=e.type==='goalie_change'&&Number(e.quarter)===1&&((e.elapsed!==null&&e.elapsed!==undefined&&e.elapsed!==''&&Number(e.elapsed)===0)||confirmedOpening.has(e.id))&&!playSeen;
  if(openingChange){if(Number(e.team)===t){const next=e.goalieId||playerId(g,t,e.goalie);if(next)opening=next;}continue;}
  playSeen=true;
  if([e.scorerId,e.assistId,e.playerId,e.goalieId,e.goalieAgainstId].includes(pid))return true;
  // Legacy events may lack IDs; resolve against the historical roster.
  const et=Number(e.team);
  if(e.type==='goal'&&[playerId(g,et,e.scorer),playerId(g,et,e.assist),playerId(g,1-et,e.goalieAgainst)].includes(pid))return true;
  if(e.type==='penalty'&&playerId(g,et,e.player)===pid)return true;
  if((e.type==='save'||e.type==='goalie_change')&&playerId(g,et,e.goalie)===pid)return true;
 }
 return opening===pid;
}
// V21.2: correct existing attendance without touching events or game status.
$('gameHistory').addEventListener('click',ev=>{
 const b=ev.target.closest('button[data-attendance-edit]');if(!b)return;
 const g=state.games.find(x=>x.id===b.dataset.attendanceEdit);if(!g)return;
 const dialog=$('historyAttendanceDialog');
 $('historyAttendanceTitle').textContent=g.home.name+' vs '+g.away.name+' · '+g.date;
 const confirmedOpening=new Set();
 for(const e of events(g)){if(e.type!=='goalie_change'||Number(e.quarter)!==1)break; if(e.elapsed==null||e.elapsed===''){if(confirm('Was the untimed opening goalie change for '+(Number(e.team)?g.away:g.home).name+' to #'+e.goalie+' made before any game time elapsed? Select Cancel if the original goalie played.'))confirmedOpening.add(e.id);else break;}else if(Number(e.elapsed)!==0)break;}
 $('historyAttendanceRows').innerHTML=[0,1].map(t=>{
 const id=teamId(g,t),a=g.attendance?.[id]||{},rs=roster(g,t);
 return '<h3>'+escapeHTML((t?g.away:g.home).name)+'</h3>'+Object.entries(a).map(([pid,playing])=>{
 const r=rs.find(x=>x.id===pid);const used=attendanceParticipation(g,t,pid,confirmedOpening);
 return '<label style="display:flex;gap:8px;align-items:center"><input style="width:24px;min-height:24px" type="checkbox" data-team="'+escapeHTML(id)+'" data-player="'+escapeHTML(pid)+'" '+(playing?'checked':'')+' '+(used?'disabled':'')+'>'+escapeHTML(r?'#'+r.jersey+' '+r.name:pid)+(used?' (recorded participation)':'')+'</label>';
 }).join('');}).join('');
 $('historyAttendanceSave').onclick=async()=>{
 if(syncing){alert('Wait for the current sync to finish.');return;}
 const changes=[...$('historyAttendanceRows').querySelectorAll('input:not(:disabled)')].filter(x=>g.attendance[x.dataset.team][x.dataset.player]!==x.checked).map(x=>({teamId:x.dataset.team,playerId:x.dataset.player,playing:x.checked}));
 if(!changes.length){dialog.close();return;}
 if(!navigator.onLine||!state.syncUrl||!state.syncKey){alert('Connect to Google Sheets before saving historical corrections.');return;}
 if(!confirm('Save '+changes.length+' attendance correction(s) to Google Sheets and this device? Events and scores will not change.'))return;
 syncing=true;$('historyAttendanceSave').disabled=true;
 try{const response=await fetch(state.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:state.syncKey,action:'correctAttendance',gameId:g.id,changes}),redirect:'follow'});if(!response.ok)throw Error('HTTP '+response.status);const result=await response.json();if(!result.ok||result.corrected!==changes.length)throw Error(result.error||'Unexpected confirmation');for(const c of changes)g.attendance[c.teamId][c.playerId]=c.playing;await persist();dialog.close();render();alert('Attendance corrected on Google Sheets and this device.');}catch(e){alert('Correction not fully confirmed: '+e.message+'. Check Google Sheets before retrying.');}finally{syncing=false;$('historyAttendanceSave').disabled=false;}
 };
 dialog.showModal();
});
$('historyAttendanceCancel').onclick=()=>$('historyAttendanceDialog').close();

async function v214Add(prefix,pre){
 const g=pre?pregameGame():active();if(!g||g.status==='final')return;
 const t=Number($(prefix+'Team').value),id=teamId(g,t),jersey=$(prefix+'Jersey').value.trim(),mode=$(prefix+'Mode').value;
 let name=$(prefix+'Name').value.trim(),goalie=$(prefix+'Goalie').checked,source=null;
 if(mode==='borrow'){source=Object.values(state.rosters).flat().find(r=>r.id===$(prefix+'Borrow').value);if(!source||source.teamId===id){alert('Choose a player from another team.');return}name=source.name;}
 if(!validJersey(jersey)||!name){alert('Enter jersey and player name.');return}
 const rs=roster(g,t);if(rs.some(r=>Number(r.jersey)===Number(jersey)||r.name.toLowerCase()===name.toLowerCase())||source&&[0,1].some(k=>roster(g,k).some(r=>r.id===source.id))){alert('Duplicate jersey, name or player already assigned to this game.');return}
 const player={id:source?source.id:uuid(),teamId:id,jersey,name,goalie,dirty:mode==='permanent',version:1,assignment:mode,originalTeam:source?.teamId||id};
 if(!g.rosterSnapshot)g.rosterSnapshot=Object.fromEntries([0,1].map(k=>[teamId(g,k),structuredClone(roster(g,k))]));
 gameAttendance(g,t)[player.id]=true;g.rosterSnapshot[id].push(player);
 if(mode==='permanent')(state.rosters[id]||(state.rosters[id]=[])).push({...player});
 if(pre){pregameDraft().rosterSnapshot=g.rosterSnapshot;pregameDraft().reviewed=false;await persist();renderPregameRosters();}else{g.version=(g.version||0)+1;g.metaDirty=true;await commit();renderRosters();}
 $(prefix+'Name').value='';$(prefix+'Jersey').value='';v214Options(prefix);
}
function v214Options(prefix){const pre=prefix==='pregameAddPlayer',g=pre?pregameGame():active();if(!g)return;const id=teamId(g,Number($(prefix+'Team').value));const borrow=$(prefix+'Mode').value==='borrow';const sel=$(prefix+'Borrow');sel.innerHTML='<option value="">Choose league player</option>'+Object.values(state.rosters||{}).flat().filter(r=>r.teamId!==id).map(r=>'<option value="'+escapeHTML(r.id)+'">'+escapeHTML(r.teamId+' · #'+r.jersey+' '+r.name)+'</option>').join('');sel.hidden=!borrow;$(prefix+'Name').required=!borrow;$(prefix+'Name').hidden=borrow;}
for(const prefix of ['pregameAddPlayer','addPlayer']){for(const suffix of ['Mode','Team'])$(prefix+suffix).addEventListener('change',()=>v214Options(prefix));$(prefix+'Borrow').addEventListener('change',()=>{const r=Object.values(state.rosters||{}).flat().find(r=>r.id===$(prefix+'Borrow').value);if(r){$(prefix+'Jersey').value=r.jersey;$(prefix+'Goalie').checked=!!r.goalie;}});}

// V21.4.3: game-only corrections; permanent rosters are never modified.
function correctionRoster(g,from,id,to){
 if(g.status==='final')throw Error('Reopen the game first.');
 const src=teamId(g,from),r=roster(g,from).find(x=>x.id===id);
 if(!r||!['borrow','guest'].includes(r.assignment))throw Error('Only borrowed players and guests can be removed or transferred.');
 if(events(g).some(e=>[e.scorerId,e.assistId,e.playerId,e.goalieId,e.goalieAgainstId].includes(id))||String(startingGoalie(g,from))===String(r.jersey)||String((from?g.away:g.home).captain||'')===String(r.jersey))throw Error('Player has recorded participation or a starting assignment. Correct those first.');
 const dest=to===null?null:teamId(g,to);
 if(dest&&roster(g,to).some(x=>x.id===id||Number(x.jersey)===Number(r.jersey)||x.name.toLowerCase()===r.name.toLowerCase()))throw Error('Destination has a duplicate player or jersey.');
 if(!g.rosterSnapshot)throw Error('Game roster snapshot missing.');
 gameAttendance(g,from);if(dest)gameAttendance(g,to);
 g.rosterSnapshot[src]=g.rosterSnapshot[src].filter(x=>x.id!==id);delete g.attendance[src][id];
 if(dest){g.rosterSnapshot[dest].push({...r,teamId:dest});g.attendance[dest][id]=true;}
 g.rosterCorrection=true;auditLog(g,dest?'transfer_game_player':'remove_game_player',{team:src,player:r},{team:dest,id});
}
function correctionGoalie(g,t,id,first,last){
 if(g.status==='final')throw Error('Reopen the game first.');
 const r=roster(g,t).find(x=>x.id===id&&x.goalie);if(!r||gameAttendance(g,t)[id]===false)throw Error('Select a dressed goalie.');
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last>4||first>last)throw Error('Invalid quarter range.');
 const affected=events(g).filter(e=>e.quarter>=first&&e.quarter<=last&&((e.type==='save'&&e.team===t)||(e.type==='goal'&&e.team===1-t)));
 const before=affected.map(e=>structuredClone(e));
 for(const e of affected){if(e.type==='save'){e.goalie=String(r.jersey);e.goalieId=id;}else{e.goalieAgainst=String(r.jersey);e.goalieAgainstId=id;}e.dirty=true;e.version=(e.version||0)+1;}
 auditLog(g,'correct_goalie_quarters',before,{team:t,id,first,last,eventIds:affected.map(e=>e.id)});return affected.length;
}
$('correctionBtn').onclick=()=>{const g=active();if(!g||g.status==='final'){alert('Reopen for corrections first.');return;}const t=Number(prompt('Team: 1 = '+g.home.name+', 2 = '+g.away.name));if(![1,2].includes(t))return;const mode=prompt('Enter MOVE, REMOVE or GOALIE');if(!mode)return;const team=t-1;const rs=roster(g,team).filter(r=>mode.toUpperCase()==='GOALIE'?r.goalie&&gameAttendance(g,team)[r.id]!==false:['borrow','guest'].includes(r.assignment));const n=prompt('Enter jersey number:\n'+rs.map(r=>r.jersey+' '+r.name).join('\n'));if(n===null)return;const r=rs.find(x=>String(x.jersey)===n.trim());if(!r){alert('Player not found.');return;} (async()=>{try{if(mode.toUpperCase()==='GOALIE'){const first=Number(prompt('First quarter (1–4)')),last=Number(prompt('Last quarter (1–4)'));if(!confirm('Reassign all saves and goals against in Q'+first+'–Q'+last+' to '+r.name+'? Scores will not change.'))return;correctionGoalie(g,team,r.id,first,last);}else if(['MOVE','REMOVE'].includes(mode.toUpperCase())){if(!confirm(mode+' '+r.name+' for this game only?'))return;correctionRoster(g,team,r.id,mode.toUpperCase()==='MOVE'?1-team:null);}else return;await persist();render();renderReview();alert('Correction saved locally. Review summary and finalize again before syncing.');}catch(e){alert(e.message);}})();};

// V21.4.4: additive, local-only backup restore.
function validateBackup(data){
 if(!data||!Array.isArray(data.games)||!data.games.length)throw Error('Backup must contain a nonempty games array.');
 const ids=new Set(),eventIds=new Set();
 for(const g of data.games){
  if(!g||typeof g.id!=='string'||!g.id||ids.has(g.id)||typeof g.date!=='string'||!g.home||!g.away||typeof g.home.name!=='string'||typeof g.away.name!=='string'||!Array.isArray(g.events)||![1,2,3,4].includes(g.quarter))throw Error('Invalid or duplicate game in backup.');
  ids.add(g.id);
  for(const e of g.events){if(!e||typeof e.id!=='string'||!e.id||eventIds.has(e.id)||![0,1].includes(e.team)||![1,2,3,4].includes(e.quarter)||!['goal','save','penalty','goalie_change'].includes(e.type))throw Error('Invalid or duplicate event in '+g.date);eventIds.add(e.id);}
 }
 return data.games;
}
$('importBtn').onclick=()=>$('importFile').click();
$('importFile').onchange=async()=>{
 const file=$('importFile').files[0];$('importFile').value='';if(!file)return;
 try{
  if(syncing)throw Error('Wait for current sync to finish.');
  const incoming=validateBackup(JSON.parse(await file.text()));
  const existing=new Set(state.games.map(g=>g.id));const fresh=incoming.filter(g=>!existing.has(g.id));
  const preview=incoming.map(g=>g.date+' '+g.home.name+' '+totals(g,0).goals+' – '+totals(g,1).goals+' '+g.away.name+(existing.has(g.id)?' (skip existing)':'')).join('\n');
  if(!fresh.length){alert('All games already exist. Nothing imported.');return;}
  const used=new Set(state.games.flatMap(g=>g.events.map(e=>e.id)));if(fresh.some(g=>g.events.some(e=>used.has(e.id))))throw Error('Event ID conflicts with a saved game.');
  if(!confirm('Import '+fresh.length+' new games locally? Existing games and connection settings stay unchanged. Imported games will not auto-sync.\n\n'+preview))return;
  if(syncing)throw Error('Wait for current sync to finish.');
  const previous=state.games;state.games=previous.concat(fresh.map(g=>({...g,importHold:true})));
  try{await persist();}catch(err){state.games=previous;throw err;}
  $('importNotice').textContent='Imported '+fresh.length+' games; skipped '+(incoming.length-fresh.length)+'. Held from automatic sync. Use History to review or explicitly resend a complete game.';
  render();alert($('importNotice').textContent);
 }catch(err){$('importNotice').textContent='Import failed: '+err.message;alert($('importNotice').textContent);}
};
