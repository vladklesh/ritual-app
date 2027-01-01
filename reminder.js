"use strict";
// Foreground reminders only. A PWA cannot schedule native background alarms on iOS.
// Never transmit task title/details; even the local reminder ledger contains only event keys.
const DayKReminder = (() => {
  const KEY = "dayk-reminder-v1";
  const SNOOZE_MS = 10 * 60 * 1000;
  let ledger = {day:"", entries:{}, quietUntil:0}, overlay = null, current = null, timer = null;
  const eventKey = e => String(e.day) + ":" + String(e.id) + ":" + String(e.from);
  const localDay = d => d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  const checkItems = e => [e.bundleItems, e.checklist].filter(a => Array.isArray(a)).flat();
  const hasUnchecked = e => checkItems(e).some(i => !i.done && !i.checked);
  const needsEditor = e => hasUnchecked(e) || !!e.reviewMode;
  const eligible = e => {
    if (!e || e.actual || e.work || e.shopBooking || e.healthSleep || e.hiddenDuplicate ||
        e.mb || e.progress === 100 || e.progress === 0 || e.reminder === false ||
        !Number.isInteger(e.from) || !Number.isInteger(e.to) || e.from < 0 ||
        e.from >= 1440 || e.to <= e.from || !String(e.title || "").trim()) return false;
    if (typeof isMb === "function" && isMb(e)) return false;
    if (checkItems(e).length && !hasUnchecked(e)) return false;
    if (e.reminder === true) return true;
    // Automatic mode avoids passive/routine/repeating entries and old generated workload.
    return !e.rep && !e.daykHourly && !e.daykAutoFill && e.discoverIndex == null &&
      !/^(?:(?:блоги|сон|отдых|📝\s*сон)(?:\s|$|[·:])|блог[аи]?\s+\d+\/|scalp\b|sleep\b)/i.test(String(e.title || "").trim());
  };
  function due(events, now, state) {
    const day = localDay(now), ms = now.getTime(), minute = now.getHours()*60+now.getMinutes();
    state = state?.day === day ? state : {entries:{},quietUntil:0};
    if (state.quietUntil > ms) return null;
    return events.filter(e => {
      if (!eligible(e) || e.day !== day || minute < e.from) return false;
      const rec = state.entries?.[eventKey(e)];
      if (rec?.dismissed || rec?.snoozeAt > ms) return false;
      if (rec?.snoozeAt) return ms - rec.snoozeAt <= 60*60*1000;
      // Do not surface yesterday's tasks or a queue of hours-old tasks on reopening.
      return minute <= Math.min(1439, e.from + Math.max(15, Math.min(60,e.to-e.from)));
    }).sort((a,b) => Number(b.reminder === true)-Number(a.reminder === true) ||
      Number(!!b.daykFocus)-Number(!!a.daykFocus) || b.from-a.from || Number(a.id)-Number(b.id))[0] || null;
  }
  function load(day) {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && d.day === day && d.entries && typeof d.entries === "object") ledger = d;
    } catch (_) {}
    if (ledger.day !== day) ledger = {day, entries:{}, quietUntil:0};
  }
  function put(key, value, quietUntil=0) {
    const day = localDay(new Date());
    if (ledger.day !== day) load(day);
    ledger.entries[key] = value;
    ledger.quietUntil = quietUntil;
    try { localStorage.setItem(KEY, JSON.stringify(ledger)); } catch (_) {}
  }
  function close() {
    overlay?.remove();
    overlay = null;
    current = null;
  }
  function lookup(key) { return T("plan").find(x => eventKey(x) === key); }
  function openTask(entry) {
    const key = eventKey(entry);
    try {
      tab = "plan"; screen = "plan"; pday = entry.day; pv = "1";
      render();
      const live = lookup(key);
      if (live) openEv(live.id,live.day,live.from);
    } catch (_) {}
  }
  function action(kind) {
    const key = current, entry = key && lookup(key);
    if (!entry || !eligible(entry)) { close(); return; }
    const now = Date.now();
    if (kind === "snooze") {
      put(key,{snoozeAt:now+SNOOZE_MS},now+SNOOZE_MS);
      close();
      return;
    }
    put(key,{dismissed:true},now+SNOOZE_MS);
    close();
    if (kind === "open" || (kind === "done" && needsEditor(entry))) {
      openTask(entry);
    } else if (kind === "done") {
      // Only a deliberate tap can mark the existing calendar row done. No date or title changes.
      entry.progress=100;
      save();
      render();
    }
  }
  function show(entry) {
    current = eventKey(entry);
    const el = document.createElement("section");
    el.id="dayk-reminder";
    el.setAttribute("role","dialog");
    el.setAttribute("aria-modal","true");
    el.setAttribute("aria-labelledby","dayk-reminder-title");
    el.innerHTML = `<style>#dayk-reminder{position:fixed;inset:0;z-index:2147483640;
      display:flex;flex-direction:column;justify-content:center;align-items:center;
      padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));
      box-sizing:border-box;overflow-y:auto;background:#080808;color:white;text-align:center}
      #dayk-reminder .dkr-box{max-width:460px;width:100%;margin:auto}
      #dayk-reminder .dkr-icon{font-size:54px;margin-bottom:12px}
      #dayk-reminder .dkr-time{font-size:14px;color:#a3a3a3;font-variant-numeric:tabular-nums}
      #dayk-reminder h1{font-size:clamp(23px,7vw,34px);line-height:1.2;overflow-wrap:anywhere;margin:16px 0 24px}
      #dayk-reminder button{width:100%;min-height:54px;border:0;border-radius:14px;margin:6px 0;padding:12px 10px;
      color:#fff;background:#2c2c2c;font-size:17px;font-weight:600;touch-action:manipulation}
      #dayk-reminder button[data-r="done"],#dayk-reminder button.dkr-primary{background:#16794e}
      #dayk-reminder button[data-r="dismiss"]{background:transparent;color:#aaa}
      #dayk-reminder .dkr-note{font-size:13px;margin:16px 0;color:#a3a3a3}</style>
      <div class="dkr-box"><div class="dkr-icon" aria-hidden="true">🔔</div>
      <div class="dkr-time" id="dayk-reminder-time"></div>
      <h1 id="dayk-reminder-title"></h1>
      <button type="button" data-r="open">Открыть задачу</button>
      <button type="button" data-r="done">✅ Выполнено</button>
      <button type="button" data-r="snooze">⏰ Через 10 минут</button>
      <button type="button" data-r="dismiss">Закрыть напоминание</button>
      <p class="dkr-note">Отметка меняет календарь только по нажатию «Выполнено».</p></div>`;
    // Never interpolate user-supplied values into markup.
    el.querySelector("#dayk-reminder-title").textContent=String(entry.title);
    const mins=entry.to-entry.from;
    const time=typeof m2hm==="function"?m2hm(entry.from):"";
    el.querySelector("#dayk-reminder-time").textContent="ПОРА НАЧАТЬ · "+time+" · "+mins+" мин";
    if (needsEditor(entry)) {
      el.querySelector('[data-r="done"]').remove();
      el.querySelector('[data-r="open"]').classList.add("dkr-primary");
      el.querySelector(".dkr-note").textContent=entry.reviewMode?"Отметь результат в календаре.":"Отметь пункты в самой задаче.";
    }
    el.querySelectorAll("button[data-r]").forEach(b=>b.onclick=()=>action(b.dataset.r));
    el.addEventListener("keydown",ev=>{
      if(ev.key==="Escape"){ev.preventDefault();action("dismiss");}
      if(ev.key==="Tab"){
        const b=Array.from(el.querySelectorAll("button"));
        const first=b[0],last=b[b.length-1];
        if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}
        else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}
      }
    });
    document.body.appendChild(el);
    overlay=el;
    // Best-effort sound/vibration only; iOS/browser permission and silent mode may prevent it.
    try { if (typeof beep === "function") beep(1); } catch (_) {}
    try { el.querySelector("button").focus({preventScroll:true}); } catch (_) {}
  }
  function tick() {
    if (document.hidden) return;
    const now=new Date(),day=localDay(now);
    if (ledger.day!==day) load(day);
    if (overlay) {
      const entry=lookup(current);
      if (!entry || entry.day!==day || !eligible(entry)) close();
      else return;
    }
    // Never disrupt an active timer/training or a different editing sheet.
    if (typeof S==="undefined" || !S.db || typeof screen!=="undefined" &&
        (screen==="run" || screen==="train") || document.querySelector(".sheet")) return;
    const event=due(T("plan"),now,ledger);
    if (event) show(event);
  }
  function init() {
    if (timer !== null) return;
    load(localDay(new Date()));
    timer = setInterval(tick, 5000);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();});
    window.addEventListener("focus",tick);
    tick();
  }
  return {init, due, eligible, eventKey};
})();
