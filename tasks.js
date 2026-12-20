"use strict";
// ================================================================== 🧳 ЦЕЛИ · СФЕРЫ · ПРОЕКТЫ · ЗАДАЧИ
let tv = {v: "main"};
const TEXT = {};                                  // экраны из других файлов (итоги месяца)
const tgo = (v, o) => { tv = Object.assign({v}, o || {}); renderTasks(); };
const sphIcon = g => (SPHERES.find(s => s.k === g.sphere) || {ic: "▫️"}).ic;
// «ДО 31.12.2033 · текст», «ПЕРСПЕКТИВА 2030+ · текст» → {t: текст, d: срок, k: ключ сортировки}
function goalSplit(g) {
  const s = String(g.text || ""), m = s.match(/^\s*((?:ДО|К)\s+(\d{1,2})\.(\d{1,2})\.(\d{4})|ПЕРСПЕКТИВА\s+(\d{4})\+?)\s*[·•\-–—:]\s*(.+)$/is);
  if (!m) return {t: s, d: "", k: "9999"};
  const k = m[4] ? `${m[4]}-${pad(+m[3])}-${pad(+m[2])}` : `${m[5]}-12-31~`;
  return {t: m[6].trim(), d: m[1].trim().toUpperCase(), k};
}
const gsort = (a, b) => goalSplit(a).k.localeCompare(goalSplit(b).k) || (a.pos || 0) - (b.pos || 0) || a.id - b.id;
const goalsTop = () => T("goals").filter(g => g.grp === "top6").sort(gsort);
const goalsAll = () => T("goals").filter(g => g.grp === "top100").sort(gsort);
function goalCard(g, pre, act) {
  const s = goalSplit(g);
  return `<button class="gl" data-a="${_acts.push(act) - 1}">${pre}${g.done_on ? "✅" : "⬜"} ${sphIcon(g)} ${esc(s.t)}${s.d ? `<div class="gd">${esc(s.d)}</div>` : ""}${g.detail ? `<div class="gx">↳ ${esc(g.detail.slice(0, 260))}</div>` : ""}</button>`;
}
const gtog = g => () => { g.done_on = g.done_on ? null : today(); save(); renderTasks(); };
const PER = 6;

function renderTasks() {
  _acts = [];
  ({...TEXT, main: tMain, goals: tGoals, glist: tGlist, gedit: tGedit, gone: tGone, spheres: tSpheres, sph: tSph, projects: tProjects, tasks: tTasks}[tv.v] || tMain)();
}
function daykEveningSummary() {
  const day = today(), events = T("plan").filter(e => e.day === day);
  const planned = events.filter(e => !e.actual);
  const done = planned.filter(e => e.progress === 100).length;
  const partial = planned.filter(e => e.progress > 0 && e.progress < 100).length;
  const missed = planned.filter(e => e.progress === 0).length;
  const pending = planned.filter(e => e.progress == null).length;
  const minutes = events.filter(e => e.actual).reduce((n,e) => n + Math.max(0,(+e.to||0)-(+e.from||0)),0);
  const unfinished = planned.filter(e => e.progress !== 100).slice(0,5).map(e => "• " + String(e.title || "").slice(0,65)).join("\\n");
  return "ИТОГ " + day + "\\nГотово: " + done + " | Частично: " + partial + " | Не сделано: " + missed + " | Без отметки: " + pending +
    "\\nФакт: " + Math.round(minutes/60*10)/10 + " ч" + (unfinished ? "\\nОсталось:\\n" + unfinished : "");
}
const horizons=["5 лет","Год","3 месяца","1 месяц","Неделя"];
function goalHorizon(g){if(horizons.includes(g.horizon))return g.horizon;const k=goalSplit(g).k;if(k==="9999")return "Год";const d=daysBetween(today(),k.slice(0,10));return d<=7?"Неделя":d<=31?"1 месяц":d<=93?"3 месяца":d<=366?"Год":"5 лет";}
function hubEdit(obj,key,label,after){askText(label,t=>{obj[key]=t.trim();save();if(after)after();else renderTasks();return true;},{val:obj[key]||""});}
function hubAddGoal(h){askText("Название цели",t=>{if(!t.trim())return false;const g={id:nextId("goals"),grp:"top100",text:t.trim(),horizon:h,done_on:null};T("goals").push(g);save();setTimeout(()=>tgo("hubgoal",{id:g.id}),40);return true;});}
function tMain(){
 const gs=T("goals").filter(g=>!g.hubArchived&&!g.done_on);
 W('<div class="title">🎯 Цели</div>'+horizons.map(h=>'<div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;color:#aaa;margin:14px 0 5px"><span>'+h+'</span>'+B("＋",()=>hubAddGoal(h),"btn sm")+'</div>'+gs.filter(g=>goalHorizon(g)===h).map(g=>B(esc(goalSplit(g).t),()=>tgo("hubgoal",{id:g.id}))).join("")).join("")+
 '<div class="title" style="margin-top:24px">📁 Прочее</div>'+T("hub_categories").filter(c=>!c.archived).map(c=>B(esc(c.name),()=>tgo("hubcat",{id:c.id}))).join("")+B("＋ Категория",()=>askText("Название категории",t=>{if(!t.trim())return false;T("hub_categories").push({id:nextId("hub_categories"),name:t.trim()});save();renderTasks();return true;}))+B("Scalp_BingX",()=>tgo("scalp"))+B("📥 Неразобранные записи",()=>tgo("hubinbox"))+B("📦 Архив",()=>tgo("hubarchive")));
}
function hubSphere(o){choose("Сфера",SPHERES.map(s=>[s.ic+" "+s.nm,()=>{o.sphere=s.k;save();closeTop();renderTasks();}]));}
function hubNotes(o,type){const ns=T("hub_notes").filter(n=>n.owner===type&&n.ownerId===o.id&&!n.archived);return '<div class="dim">Заметки</div>'+ns.map(n=>B(esc(n.title),()=>tgo("hubnote",{id:n.id}))).join("")+B("＋ Заметка",()=>askText("Название заметки",t=>{if(!t.trim())return false;const n={id:nextId("hub_notes"),owner:type,ownerId:o.id,title:t.trim(),body:""};T("hub_notes").push(n);save();setTimeout(()=>tgo("hubnote",{id:n.id}),40);return true;}));}
function hubGoal(){const g=T("goals").find(x=>x.id===tv.id);if(!g)return tgo("main");const ps=T("projects").filter(p=>p.goal_id===g.id).map(p=>p.id);const ts=T("tasks").filter(t=>t.goal_id===g.id||ps.includes(t.project_id));W('<div class="title">'+esc(goalSplit(g).t)+'</div>'+B("✏️ Название",()=>hubEdit(g,"text","Название"))+B(goalHorizon(g),()=>choose("Срок",horizons.map(h=>[h,()=>{g.horizon=h;save();closeTop();renderTasks();}])) )+B(sphIcon(g)+" Сфера",()=>hubSphere(g))+B("✏️ Результат",()=>hubEdit(g,"detail","Конкретный результат"))+'<div class="pre">'+esc(g.detail||"")+'</div><div class="dim">Задачи</div>'+ts.map(t=>B((t.done?"✅ ":"⬜ ")+esc(t.text),()=>taskSheet(t))).join("")+B("＋ Задача",()=>askText("Конкретная задача",t=>{if(!t.trim())return false;T("tasks").push({id:nextId("tasks"),goal_id:g.id,text:t.trim(),done:0});save();renderTasks();return true;}))+hubNotes(g,"goal")+B(g.done_on?"Вернуть цель":"✅ Завершить цель",()=>{g.done_on=g.done_on?null:today();g.hubArchived=false;save();tgo("main");})+B("📦 Архивировать",()=>{if(confirm("Убрать цель в архив?")){g.hubArchived=true;save();tgo("main");}})+B("⬅",()=>tgo("main")));}
function hubCat(){const c=T("hub_categories").find(x=>x.id===tv.id);if(!c)return tgo("main");W('<div class="title">'+esc(c.name)+'</div>'+B("✏️ Название",()=>hubEdit(c,"name","Название"))+B(sphIcon(c)+" Сфера",()=>hubSphere(c))+hubNotes(c,"cat")+B("📦 Архивировать",()=>{if(confirm("Архивировать категорию?")){c.archived=true;save();tgo("main");}})+B("⬅",()=>tgo("main")));}
function hubNote(){const n=T("hub_notes").find(x=>x.id===tv.id);if(!n)return tgo("main");const back=()=>tgo(n.owner==="goal"?"hubgoal":"hubcat",{id:n.ownerId});W('<div class="title">'+esc(n.title)+'</div>'+B("✏️ Название",()=>hubEdit(n,"title","Название"))+'<textarea id="hub-body" rows="12" style="width:100%;box-sizing:border-box">'+esc(n.body||"")+'</textarea>'+B("Сохранить",()=>{n.body=document.getElementById("hub-body").value;save();renderTasks();})+B("📦 Архивировать",()=>{if(confirm("Архивировать заметку?")){n.archived=true;save();back();}})+B("⬅",back));}
function hubInbox(){W('<div class="title">Неразобранные записи</div>'+T("idea_inbox").map(n=>'<div class="pre">'+esc(n.text)+'</div>').join("")+B("＋ Запись",()=>askText("Запись",t=>{if(!t.trim())return false;T("idea_inbox").push({id:Date.now(),text:t.trim(),created:today()});save();renderTasks();return true;}))+B("⬅",()=>tgo("main")));}
function hubArchive(){W('<div class="title">Архив</div>'+T("goals").filter(g=>g.hubArchived||g.done_on).map(g=>B(esc(g.text),()=>tgo("hubgoal",{id:g.id}))).join("")+T("hub_categories").filter(c=>c.archived).map(c=>B("Вернуть: "+esc(c.name),()=>{c.archived=false;save();renderTasks();})).join("")+T("hub_notes").filter(n=>n.archived).map(n=>B("Вернуть: "+esc(n.title),()=>{n.archived=false;save();renderTasks();})).join("")+B("Задачи без цели",()=>tgo("tasks"))+B("⬅",()=>tgo("main")));}
Object.assign(TEXT,{hubgoal:hubGoal,hubcat:hubCat,hubnote:hubNote,hubinbox:hubInbox,hubarchive:hubArchive});
// ---- цели
function tGoals() {
  const top = goalsTop(), done = goalsAll().filter(g => g.done_on).length;
  W(`<div class="title">🎯 ГЛАВНЫЕ ЦЕЛИ</div><div class="dim">НАЖМИ, ЧТОБЫ ОТМЕТИТЬ · ТОП-100: ${done}/${goalsAll().length}</div>` + top.map(g => goalCard(g, "", gtog(g))).join("") +
    `<div class="r2">${B("📋 ВСЕ ЦЕЛИ", () => tgo("glist", {p: 0}))}${B("➕ ЦЕЛЬ", () => askText("НАПИШИ НОВУЮ ЦЕЛЬ", t => {
      if (!t.trim()) return false; const pos = goalsAll().reduce((m, g) => Math.max(m, g.pos || 0), 0) + 1;
      T("goals").push({id: nextId("goals"), grp: "top100", text: t.trim().slice(0, 300), detail: null, pos, done_on: null, sphere: null}); save(); renderTasks(); return true; }))}
    ${B("✏️", () => tgo("gedit", {top: true}))}</div>` + B("⬅", () => tgo("main")));
}
function tGlist() {
  const all = goalsAll(), pages = Math.max(Math.ceil(all.length / PER), 1), p = Math.min(Math.max(tv.p, 0), pages - 1), chunk = all.slice(p * PER, (p + 1) * PER);
  W(`<div class="title">📋 ЦЕЛИ · ${p + 1}/${pages}</div>` + chunk.map((g, i) => goalCard(g, `${p * PER + i + 1}. `, gtog(g))).join("") + `
    <div class="r2">${p > 0 ? B("◀", () => tgo("glist", {p: p - 1})) : ""}${B("✏️", () => tgo("gedit", {top: false, p}))}${p < pages - 1 ? B("▶", () => tgo("glist", {p: p + 1})) : ""}</div>` + B("⬅", () => tgo("goals")));
}
function tGedit() {
  const list = tv.top ? goalsTop() : goalsAll().slice(tv.p * PER, (tv.p + 1) * PER);
  W(`<div class="title">✏️ КАКУЮ ЦЕЛЬ ПРАВИМ?</div>` + list.map(g => B(`${sphIcon(g)} ${esc(goalSplit(g).t.slice(0, 45))}`, () => tgo("gone", {id: g.id, top: tv.top, p: tv.p}))).join("") + B("⬅", () => tv.top ? tgo("goals") : tgo("glist", {p: tv.p})));
}
function tGone() {
  const g = T("goals").find(x => x.id === tv.id); if (!g) return tgo("goals");
  W(`<div class="pre">${esc(sphIcon(g) + " " + g.text + (g.detail ? "\n↳ " + g.detail : "\n↳ КОНКРЕТИКИ НЕТ"))}</div>
    <div class="r2">${B("✏️ НАЗВАНИЕ", () => askText("НОВОЕ НАЗВАНИЕ ЦЕЛИ?", t => { if (!t.trim()) return false; g.text = t.trim().slice(0, 300); save(); renderTasks(); return true; }, {val: g.text}))}
    ${B("📌 КОНКРЕТИКА", () => askText("КОНКРЕТИКА: ЧТО ИМЕННО ДОЛЖНО ПОЛУЧИТЬСЯ, КАК ИЗМЕРЮ, КАКИЕ ШАГИ?", t => { g.detail = t.trim() || null; save(); renderTasks(); return true; }, {val: g.detail || ""}))}</div>
    <div class="cats">${BALANCE_SPHERES.map(s => B(s.ic, () => { g.sphere = s.k; save(); renderTasks(); })).join("")}</div>
    <div class="r2">${B("🗑", () => { if (confirm("УДАЛИТЬ ЦЕЛЬ?")) { S.db.goals = T("goals").filter(x => x !== g); save(); tgo("goals"); } })}${B("⬅", () => tgo("gedit", {top: tv.top, p: tv.p}))}</div>`);
}
// ---- сферы
function tSpheres() {
  W(`<div class="title">🧭 КОЛЕСО БАЛАНСА</div><div class="balance-wheel">` +
    BALANCE_SPHERES.map((s,i) => `<button class="balance-sector" style="--angle:${i * 360 / BALANCE_SPHERES.length}deg" data-a="${_acts.push(() => tgo("sph", {k:s.k})) - 1}" aria-label="${s.nm}"><span>${s.ic}</span><small>${s.nm}</small></button>`).join("") +
    `<div class="balance-center">МОЙ<br>БАЛАНС</div></div><div class="dim">Выбери сферу, чтобы увидеть цели для развития</div>` + B("⬅", () => tgo("main")));
}
function tSph() {
  const s = BALANCE_SPHERES.find(x => x.k === tv.k), inf = SPH_INFO[tv.k], gl = T("goals").filter(g => s && s.keys.includes(g.sphere)).sort((a, b) => (a.pos || 0) - (b.pos || 0));
  const L = [`${s.ic} ${s.nm}`, inf.intro, "", "ЧТО ВАЖНО УЧЕСТЬ:", ...inf.qs.map(q => "• " + q), "", gl.length ? "ЦЕЛИ:" : "ЦЕЛЕЙ ПОКА НЕТ. ✏️ В 🎯 — НАЗНАЧИТЬ СФЕРУ", ...gl.sort(gsort).map(g => { const s = goalSplit(g); return `${g.done_on ? "✅" : "⬜"} ${s.t.slice(0, 90)}${s.d ? "\n   " + s.d : ""}`; })];
  W(`<div class="pre">${esc(L.join("\n"))}</div>` + B("⬅", () => tgo("spheres")));
}
// ---- проекты
function tProjects() {
  const ps = T("projects").filter(p => p.active !== 0), L = ["🧳 ПРОЕКТЫ (ПОДЦЕЛИ)"];
  ps.forEach(p => { const g = p.goal_id ? T("goals").find(x => x.id === p.goal_id) : null; L.push(`• ${p.name}${g ? " → 🎯 " + g.text.slice(0, 40) : ""}`); });
  if (!ps.length) L.push("ПРОЕКТОВ ПОКА НЕТ");
  W(`<div class="pre">${esc(L.join("\n"))}</div>` + ps.map(p => B(`❌ ${esc(p.name.slice(0, 30))}`, () => { if (confirm("УБРАТЬ ПРОЕКТ?")) { p.active = 0; save(); renderTasks(); } })).join("") +
    B("➕", () => askText("НАЗВАНИЕ ПРОЕКТА?", n => {
      if (!n.trim()) return false;
      const add = gid => { T("projects").push({id: nextId("projects"), name: n.trim().slice(0, 40), goal_id: gid || null, active: 1}); save(); renderTasks(); };
      setTimeout(() => choose("К КАКОЙ ЦЕЛИ ОТНОСИТСЯ?", goalsTop().map(g => [goalSplit(g).t.slice(0, 45), () => { closeTop(); add(g.id); }]).concat([["БЕЗ ЦЕЛИ", () => { closeTop(); add(null); }]])), 30);
      return true; })) + B("⬅", () => tgo("main")));
}
// ---- задачи (можно отправить в 📅 план)
function tTasks() {
  const ts = T("tasks").filter(t => !t.done).sort((a, b) => (a.day || "").localeCompare(b.day || "") || a.id - b.id);
  const pn = t => { const p = t.project_id > 0 ? T("projects").find(x => x.id === t.project_id) : null; return p ? p.name : t.project_id === 0 ? "♾️" : ""; };
  W(`<div class="title">✅ ЗАДАЧИ</div>` + (ts.map(t => B(`${t.day ? ddmm(t.day) + " " : ""}${esc(t.text.slice(0, 36))}${pn(t) ? " · " + esc(pn(t)) : ""}`, () => taskSheet(t))).join("") || `<div class="dim">ОТКРЫТЫХ НЕТ</div>`) +
    B("➕ ЗАДАЧА", taskNew) + B("⬅", () => tgo("main")));
}
function taskNew() {
  const ps = T("projects").filter(p => p.active !== 0);
  const go = pid => askText("НАЗВАНИЕ ЗАДАЧИ?", n => {
    if (!n.trim()) return false;
    setTimeout(() => askText("КОГДА? ПРИМЕР: 12.11 ИЛИ ЗАВТРА (ПУСТО = БЕЗ ДАТЫ)", d => {
      const day = d.trim() ? parseDateText(d) : null; if (d.trim() && !day) { toast("НЕ ПОНЯЛ ДАТУ"); return false; }
      T("tasks").push({id: nextId("tasks"), day, text: n.trim().slice(0, 80), project_id: pid, done: 0}); save(); renderTasks(); return true;
    }, {val: today()}), 30); return true;
  });
  choose("ПРОЕКТ?", ps.map(p => [p.name.slice(0, 40), () => { closeTop(); go(p.id); }]).concat([["♾️ ПРИВЫЧКИ", () => { closeTop(); go(0); }], ["⛓️‍💥 БЕЗ ПРОЕКТА", () => { closeTop(); go(-1); }]]));
}
function taskSheet(t) {
  sheetOf(b => `<div class="stt">${esc(t.text)}${t.day ? "\n" + ddmm(t.day) : ""}</div>
    ${b("✅ СДЕЛАНО", () => { t.done = 1; save(); closeTop(); renderTasks(); }, "btn")}
    ${b("📅 В ПЛАН", () => { closeTop(); askText("ВО СКОЛЬКО? ПРИМЕР: 14:00", s => {
      const f = parseClock(s); if (!f) { toast("НЕ ПОНЯЛ. ПРИМЕР: 14:00"); return false; }
      const m = hm2m(f), day = t.day && t.day >= today() ? t.day : today();
      T("plan").push({id: nextId("plan"), day, from: m, to: Math.min(1440, m + 25), title: t.text, color: PCOL[3], nopomo: false}); save(); toast("ДОБАВЛЕНО В 📅 " + ddmm(day) + " " + f); return true; }); }, "btn")}
    ${b("🗑", () => { S.db.tasks = T("tasks").filter(x => x !== t); save(); closeTop(); renderTasks(); }, "btn")}`);
}

function scalpTarget(rows,i){let v=null;for(let j=0;j<=i;j++){const r=rows[j];if(r.goal!=null)v=r.goal;else if(v!=null&&r.growth!=null)v=Math.round(v*(1+r.growth/100)*100)/100;}return v;}
const scalpFields=[["pct","%"],["leverage","Плечо"],["roe","ROE"],["deposit","Деп"],["goal","Цель"],["pnl","PnL"]];
function scalpValid(k,v){return Number.isFinite(v)&&(!["goal","deposit","pct","leverage"].includes(k)||v>=0)&&(k!=="pct"||v<=100);}
function scalpPick(k,label,rows,initial,done){
 const values=[...new Set(rows.slice().reverse().map(r=>r[k]).filter(v=>v!=null&&scalpValid(k,v)))].slice(0,8);
 const next=v=>{closeTop();setTimeout(()=>done(v),40);};
 choose(label,values.map(v=>[String(v),()=>next(v)]).concat([["✏️ Новое",()=>{closeTop();setTimeout(()=>askText(label,t=>{const v=t.trim()===""?null:Number(t.replace(",","."));if(v!==null&&!scalpValid(k,v))return false;setTimeout(()=>done(v),40);return true;},{val:String(initial??"")}),40);}],["Пропустить",()=>next(null)]]));
}
function scalpAdd(rows){
 choose("День",Array.from({length:8},(_,i)=>{const d=addDays(today(),-i);return [ddmm(d)+(i===0?" · Сегодня":""),()=>{closeTop();const existing=rows.find(r=>r.day===d);const draft={...existing,day:d};let i=0;const next=()=>{if(i===scalpFields.length){if(existing)Object.assign(existing,draft);else rows.push(draft);save();renderTasks();return;}const [k,label]=scalpFields[i++];scalpPick(k,label,rows,draft[k],v=>{if(v!==null){draft[k]=v;if(k==="goal")delete draft.growth;}next();});};setTimeout(next,40);}];}));
}
function tScalp(){
 const rows=T("scalp_journal").sort((a,b)=>a.day.localeCompare(b.day));
 const num=v=>v==null?"—":String(Math.round(v*100)/100);
 const fields=scalpFields;
 let h='<div class="title">Scalp_BingX</div><div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:12px;white-space:nowrap"><thead><tr>'+["День",...fields.map(f=>f[1]),"Δ"].map(x=>'<th style="padding:6px">'+x+'</th>').join("")+'</tr></thead><tbody>';
 rows.forEach((r,i)=>{const goal=scalpTarget(rows,i);h+='<tr><td style="padding:6px">'+esc(ddmm(r.day))+'</td>'+fields.map(([k,label])=>'<td style="padding:3px;text-align:right"><button style="font-size:12px;padding:5px;min-height:32px" data-a="'+(_acts.push(()=>scalpPick(k,label,rows,k==="goal"?goal:r[k],v=>{if(v===null)return;r[k]=v;if(k==="goal")delete r.growth;save();renderTasks();}))-1)+'">'+num(k==="goal"?goal:r[k])+'</button></td>').join("")+'<td style="padding:5px">'+num(r.deposit!=null&&goal!=null?r.deposit-goal:null)+'</td></tr>';});
 h+='</tbody></table></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'+B("➕",()=>scalpAdd(rows))+B("⏬",()=>askText("ИЗМЕНЕНИЕ ЦЕЛИ В ДЕНЬ, %",t=>{const g=Number(t.replace(",","."));if(!t.trim()||!Number.isFinite(g)||g<=-100||!rows.length||scalpTarget(rows,rows.length-1)==null)return false;setTimeout(()=>askText("СКОЛЬКО СЛЕДУЮЩИХ ДНЕЙ?",t=>{const n=Number(t);if(!Number.isInteger(n)||n<1||n>366)return false;const last=rows[rows.length-1].day;for(let i=1;i<=n;i++)rows.push({day:addDays(last,i),growth:g});save();renderTasks();return true;},{val:"30"}),40);return true;}))+'</div>'+B("⬅",()=>tgo("main"));
 W(h);
}
TEXT.scalp=tScalp;
