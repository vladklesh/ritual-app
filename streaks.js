"use strict";
// Confirmed daily streaks and optional exact-time abstinence tracker.
// Personal imports are read only from the user's authenticated private inbox.
const QUIT_DAY_MS=86400000;
function quitTracker(h){return h && T("quit_trackers").find(t=>t.habit_id===h.id);}
function quitConfirmedStats(h, day=today()){
  if(!h.quitResetId)return null;
  const rows=T("quit_confirmations").filter(r=>r.habit_id===h.id&&r.resetId===h.quitResetId&&r.day<=day);
  const statuses=new Map(rows.map(r=>[r.day,r.status]));
  const yes=[...statuses].filter(([,status])=>status==="yes").map(([d])=>d).sort();
  let end=statuses.has(day)?day:addDays(day,-1), streak=0;
  while(statuses.get(end)==="yes"){streak++;end=addDays(end,-1);}
  let best=0,run=0,prev=null;
  for(const d of yes){run=prev&&daysBetween(prev,d)===1?run+1:1;best=Math.max(best,run);prev=d;}
  return {streak,best,marked:statuses.has(day),ever:statuses.size>0};
}
function quitConfirmStatus(h,status,day=today()){
  if(!h.quitResetId||day<h.quitResetDay)return;
  const rows=T("quit_confirmations"), r=rows.find(x=>x.habit_id===h.id&&x.resetId===h.quitResetId&&x.day===day);
  if(r)r.status=status;
  else rows.push({habit_id:h.id,resetId:h.quitResetId,day,status});
}
function trackerStats(t,now=Date.now()){
  const elapsed=Math.max(0,now-Date.parse(t.startedAt));
  const historyBest=t.history.reduce((m,r)=>Math.max(m,Number.isFinite(r.durationMs)?Math.floor(r.durationMs/QUIT_DAY_MS):0),0);
  const currentDays=Math.floor(elapsed/QUIT_DAY_MS);
  return {elapsed,currentDays,best:Math.max(Number(t.recordDays)||0,historyBest,currentDays),percent:Math.min(100,elapsed/(t.goalDays*QUIT_DAY_MS)*100)};
}
function trackedQuitDays(h){
  const t=quitTracker(h);
  if(t)return trackerStats(t).currentDays;
  const c=quitConfirmedStats(h);
  return c?c.streak:null;
}
function trackedQuitBest(h){
  const t=quitTracker(h);
  if(t)return trackerStats(t).best;
  const c=quitConfirmedStats(h);
  return c?c.best:null;
}
function quitStatText(h){
  const c=quitConfirmedStats(h);
  if(c&&!c.ever&&!quitTracker(h))return "0 дн. · нет отметок";
  const label=quitDays(h)+" дн. · рекорд "+quitBest(h);
  return c&&!c.marked&&!quitTracker(h)?label+" · сегодня —":label;
}
function quitTrackerAnswer(h,a,day=today()){
  const t=quitTracker(h);
  if(t){
    if(a==="y"){setStatus(h.id,"yes",day);return true;}
    trackerReset(h,a==="s"?"sex":"slip",Date.now(),"",day);
    return true;
  }
  if(!h.quitResetId)return false;
  const status=a==="y"?"yes":"no";
  quitConfirmStatus(h,status,day);
  setStatus(h.id,status,day);
  save();
  return true;
}
function trackerReset(h,kind,now=Date.now(),note="",day=today()){
  const t=quitTracker(h);if(!t||!Number.isFinite(now)||now<Date.parse(t.startedAt)||now>Date.now()+60000)return false;
  const s=trackerStats(t,now),at=new Date(now).toISOString();
  const id="local-"+now+"-"+Math.random().toString(36).slice(2,8);
  const previous={startedAt:t.startedAt,attempt:t.attempt,recordDays:t.recordDays};
  const priorBest=trackerStats(t,Date.parse(t.startedAt)).best;
  t.history.push({id,at,type:"episode",kind,durationMs:s.elapsed,record:s.currentDays>priorBest,note:note.slice(0,500),previous});
  t.startedAt=at;t.attempt+=1;t.recordDays=Math.max(t.recordDays,s.currentDays);
  T("abstain_log").push({id:nextId("abstain_log"),habit_id:h.id,day,kind,at,trackerEvent:id});
  setStatus(h.id,"no",day);
  save();
  return true;
}
function trackerUndoToday(h,day=today()){
  const t=quitTracker(h);if(!t)return false;
  const row=t.history.filter(r=>r.type==="episode"&&r.previous&&r.at===t.startedAt).pop();
  if(!row||isoDay(new Date(row.at))!==day)return false;
  t.startedAt=row.previous.startedAt;t.attempt=row.previous.attempt;t.recordDays=row.previous.recordDays;
  t.history=t.history.filter(r=>r!==row);
  S.db.abstain_log=T("abstain_log").filter(r=>r.trackerEvent!==row.id);
  save();
  return true;
}
// An import ID is recorded once in backup tables. Never rewrite another tracker or consume
// a manifest partially. Existing habit/abstinence logs and alcohol counters stay unchanged.
function applyQuitReset(data){
  if(data==null)return false;
  const validId=x=>typeof x==="string"&&/^[A-Za-z0-9._-]{1,100}$/.test(x);
  const validDate=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
  const validTime=x=>typeof x==="string"&&/(Z|[+-]\d\d:\d\d)$/.test(x)&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=Date.now()+60000;
  const validText=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
  if(data.version!==1||!validId(data.id)||!validDate(data.resetDay)||data.resetDay>today()||!Array.isArray(data.resets)||data.resets.length>15)throw new Error("QUIT FORMAT");
  if(T("quit_imports").some(r=>r.key===data.id))return false;
  const resolved=[],ids=new Set();
  for(const r of data.resets){
    if(!r||!Number.isInteger(r.habitId)||!validText(r.habitName,100)||ids.has(r.habitId)||/алкогол/i.test(r.habitName))throw new Error("QUIT RESET");
    const h=habits().find(x=>x.id===r.habitId&&x.name===r.habitName&&x.kind==="quit"&&x.active!==0);
    if(!h)throw new Error("QUIT HABIT");
    if(h.quitResetId||quitTracker(h))throw new Error("QUIT EXISTING");
    ids.add(h.id);resolved.push(h);
  }
  let seed=null,target=null;
  if(data.tracker!=null){
    const t=data.tracker;
    target=resolved.find(h=>h.id===t.habitId&&h.name===t.habitName&&isAbstain(h.name));
    if(!target||!validTime(t.startedAt)||!Number.isInteger(t.attempt)||t.attempt<1||t.attempt>100000||!Number.isInteger(t.recordDays)||t.recordDays<0||t.recordDays>36500||!Number.isInteger(t.goalDays)||t.goalDays<1||t.goalDays>36500||!Array.isArray(t.history)||t.history.length>100)throw new Error("QUIT TRACKER");
    const seen=new Set(),history=t.history.map((r,i)=>{
      if(!r||!validTime(r.at)||Date.parse(r.at)>Date.parse(t.startedAt)||!validText(r.durationLabel,100)||typeof r.record!=="boolean"||seen.has(r.at))throw new Error("QUIT HISTORY");
      seen.add(r.at);
      return {id:"import-"+i,at:new Date(r.at).toISOString(),type:"episode",durationLabel:r.durationLabel,record:r.record,imported:true};
    });
    seed={habit_id:target.id,startedAt:new Date(t.startedAt).toISOString(),attempt:t.attempt,recordDays:t.recordDays,goalDays:t.goalDays,history,importedHistoryCount:history.length};
  }
  const snapshots=resolved.map(h=>({habit_id:h.id,previousSince:h.since==null?null:h.since}));
  for(const h of resolved){h.quitResetId=data.id;h.quitResetDay=data.resetDay;h.since=null;}
  if(seed)T("quit_trackers").push(seed);
  T("quit_imports").push({key:data.id,day:today(),snapshots});
  save();
  return true;
}
function trackerDuration(ms){
  const n=Math.floor(Math.max(0,ms)/1000);
  return {d:Math.floor(n/86400),h:Math.floor(n%86400/3600),m:Math.floor(n%3600/60),s:n%60};
}
function trackerDurationLabel(ms){
  const v=trackerDuration(ms);
  return v.d?v.d+" дн. "+v.h+" ч.":v.h?v.h+" ч. "+v.m+" мин.":v.m+" мин. "+v.s+" сек.";
}
function trackerDateLabel(iso){
  return new Date(iso).toLocaleString("ru-RU",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"});
}
function openQuitTracker(h,keepTop=false){
  const t=quitTracker(h);if(!t)return;
  const old=document.getElementById("quittracker-overlay");
  const top=keepTop&&old?old.scrollTop:0;
  if(old){if(old.cleanup)old.cleanup();old.remove();}
  const overlay=document.createElement("section");
  overlay.id="quittracker-overlay";
  overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");
  overlay.style.cssText="position:fixed;inset:0;background:#080808;color:#fff;z-index:140;overflow:auto;padding:max(12px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));box-sizing:border-box;-webkit-overflow-scrolling:touch";
  const accent="#d82d64",card="background:#1b191d;border-radius:20px;padding:14px;margin:10px 0";
  const history=t.history.slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const rows=history.map(r=>'<div style="'+card+';display:flex;align-items:flex-start;gap:12px"><strong style="font-size:27px;color:'+accent+'">'+(r.type==="comment"?"✎":r.record?"🏅":"↻")+'</strong><div style="min-width:0;flex:1"><strong>'+esc(trackerDateLabel(r.at))+'</strong><div class="dim" style="text-align:left;margin-top:4px">'+(r.type==="comment"?"Заметка":'Серия: '+esc(r.durationLabel||trackerDurationLabel(r.durationMs))+(r.record?' · новый рекорд':'')+(r.kind==="sex"?' · 💋':''))+'</div>'+(r.note?'<div style="overflow-wrap:anywhere;white-space:pre-wrap;margin-top:6px">'+esc(r.note)+'</div>':"")+'</div><button data-history-id="'+esc(r.id)+'" aria-label="Редактировать заметку" style="padding:8px">✎</button></div>').join("");
  overlay.innerHTML='<header style="display:flex;align-items:center;justify-content:space-between;gap:8px"><button id="qtrackBack" aria-label="Назад" style="font-size:24px;padding:8px">‹</button><strong>'+esc(h.name)+'</strong><button id="qtrackGoal" style="padding:8px" aria-label="Изменить цель">⋯</button></header>'+
    '<div style="text-align:right;color:#aaa;margin:18px 4px 2px">Цель: <b style="color:'+accent+'">'+t.goalDays+' дн.</b></div>'+
    '<div id="qtrackRing" style="width:min(72vw,330px);aspect-ratio:1;border-radius:50%;margin:12px auto;display:grid;place-items:center"><div style="width:86%;height:86%;border-radius:50%;background:#080808;display:grid;place-items:center"><div style="text-align:center"><span style="font-size:clamp(54px,15vw,86px)">🌳</span><div id="qtrackPct" style="color:#aaa;font-size:14px"></div></div></div></div>'+
    '<div id="qtrackClock" style="font-size:clamp(29px,9vw,52px);font-variant-numeric:tabular-nums;font-weight:700;color:'+accent+';text-align:center;letter-spacing:-.03em"></div><div style="display:flex;justify-content:center;gap:20px;color:#aaa;font-size:12px;letter-spacing:.06em;margin-bottom:20px">Дни · Часы · Мин · Сек</div>'+
    '<div style="display:grid;grid-template-columns:1fr minmax(100px,1.3fr) 1fr;gap:6px;align-items:center;text-align:center"><div>Попытка<br><b style="font-size:25px;color:'+accent+'">'+t.attempt+'</b></div><button id="qtrackReset" style="padding:18px 7px;background:#1b191d;border-radius:30px;font-weight:700">Сбросить</button><div>Рекорд<br><b id="qtrackBest" style="font-size:25px;color:'+accent+'"></b> дн.</div></div>'+
    '<div class="dim" style="margin:12px 0">Начало: '+esc(trackerDateLabel(t.startedAt))+'</div>'+
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:24px 0 8px"><strong style="font-size:22px">История</strong><button id="qtrackComment" style="color:'+accent+';padding:6px">Добавить заметку</button></div>'+
    (t.importedHistoryCount?'<div class="dim" style="text-align:left">Перенесено '+t.importedHistoryCount+' видимых событий. Более ранние записи не импортированы.</div>':"")+
    (rows||'<div class="dim">Пока нет записей</div>');
  document.body.appendChild(overlay);overlay.scrollTop=top;
  const paint=()=>{
    if(!overlay.isConnected){overlay.cleanup();return;}
    const stat=trackerStats(t), v=trackerDuration(stat.elapsed);
    overlay.querySelector("#qtrackClock").textContent=[v.d,v.h,v.m,v.s].map(pad).join(":");
    overlay.querySelector("#qtrackBest").textContent=stat.best;
    overlay.querySelector("#qtrackPct").textContent=Math.floor(stat.percent)+"% цели";
    overlay.querySelector("#qtrackRing").style.background="conic-gradient("+accent+" "+stat.percent+"%,#232127 0)";
  };
  const id=setInterval(paint,1000);overlay.cleanup=()=>clearInterval(id);paint();
  overlay.querySelector("#qtrackBack").onclick=()=>{overlay.cleanup();overlay.remove();renderStats();const fold=document.querySelector('[data-quit-detail]');if(fold)fold.open=true;};
  overlay.querySelector("#qtrackGoal").onclick=()=>{
    const val=prompt("Цель в днях",String(t.goalDays));if(val===null)return;
    const goal=Number(val);if(!Number.isInteger(goal)||goal<1||goal>36500)return alert("Введите целое число от 1 до 36500");
    t.goalDays=goal;save();openQuitTracker(h,true);
  };
  overlay.querySelector("#qtrackReset").onclick=()=>{
    if(!confirm("Записать завершение текущей серии и начать новую?"))return;
    if(trackerReset(h,"slip"))openQuitTracker(h);
  };
  overlay.querySelector("#qtrackComment").onclick=()=>{
    const note=prompt("Заметка");if(!note||!note.trim())return;
    const now=Date.now();t.history.push({id:"comment-"+now+"-"+Math.random().toString(36).slice(2,8),at:new Date(now).toISOString(),type:"comment",note:note.trim().slice(0,500)});
    save();openQuitTracker(h,true);
  };
  overlay.querySelectorAll("[data-history-id]").forEach(b=>b.onclick=()=>{
    const r=t.history.find(x=>x.id===b.dataset.historyId);if(!r)return;
    const note=prompt("Изменить заметку",r.note||"");if(note===null)return;
    r.note=note.trim().slice(0,500);save();openQuitTracker(h,true);
  });
}
function quitStatsHtml(){
  return habits().filter(h=>h.active!==0&&h.kind==="quit").map(h=>{
    const tracked=quitTracker(h),wrap=tracked?'button type="button" data-qtracker="'+h.id+'"':'div',end=tracked?"button":"div";
    return "<"+wrap+' style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;width:100%;text-align:left"><span>'+esc(h.name)+'</span><strong style="text-align:right">'+esc(quitStatText(h))+(tracked?' ›':'')+'</strong></'+end+'>';
  }).join("");
}
