"use strict";
// ================================================================== 📊 СТАТИСТИКА · ИСТОРИЯ · ИТОГИ МЕСЯЦА · ВЕЧЕРНЯЯ СВОДКА · ПРАЙМИНГ
const lastN = (n) => [...Array(n).keys()].map(k => addDays(today(), -k));

// ---------------------------------------------------------------- привычки
function logIndex() {                            // habit_id → {yes:Set, no:Set}
  const m = {};
  T("habit_logs").filter(r=>!r.autoMissed && ["yes","no"].includes(r.status)).forEach(r => { const o = m[r.habit_id] = m[r.habit_id] || {yes: new Set(), no: new Set(), first: r.day}; (r.status === "yes" ? o.yes : o.no).add(r.day); if (r.day < o.first) o.first = r.day; });
  return m;
}
function habitStat(o) {
  if (!o) return {streak: 0, y7: 0, n7: 0, y30: 0, best: 0, yAll: 0, nAll: 0, first: null};
  let d = o.yes.has(today()) || o.no.has(today()) ? today() : addDays(today(), -1), streak = 0;
  while (o.yes.has(d)) { streak++; d = addDays(d, -1); }
  const c = (s, n) => lastN(n).filter(x => s.has(x)).length;
  const days = [...o.yes].sort(); let best = 0, run = 0, prev = null;
  days.forEach(x => { run = prev && daysBetween(prev, x) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = x; });
  return {streak, y7: c(o.yes, 7), n7: c(o.no, 7), y30: c(o.yes, 30), best, yAll: o.yes.size, nAll: o.no.size, first: o.first};
}
function morningCompleteDays(n) {
  let cnt = 0;
  lastN(n).forEach(d => {
    const wd = (dObj(d).getDay() + 6) % 7;
    const steps = habits().filter(h => h.active !== 0 && h.kind === "morning" && !h.custom && (!h.on_date || h.on_date === d) && !(wd === 6 && h.name === TRAINING));
    if (!steps.length) return;
    const st = statusMap(d);
    if (steps.every(h => st[h.id] === "yes")) cnt++;
  });
  return cnt;
}
const quitBest = h => Math.max(T("quit_log").filter(r => r.habit_id === h.id).reduce((m, r) => Math.max(m, r.streak || 0), 0), quitDays(h));

function statsText() {
  const L = ["📊 СТАТИСТИКА", ""], idx = logIndex();
  const runs = S.runs.filter(r => r.day >= addDays(today(), -6) && r.day <= today() && r.routine === "УТРО");
  if (runs.length) L.push(`📱 Утро в приложении: ${runs.length} запусков за 7 дн., до конца ${runs.filter(r => r.full).length}`, "");
  L.push(`☀ Утро полностью: ${morningCompleteDays(7)}/7 за неделю, ${morningCompleteDays(30)}/30 за месяц`, "");
  const hs = habits().filter(h => h.active !== 0 && ["daily", "evening"].includes(h.kind) && !SPECIAL.includes(h.name) && !h.on_date);
  if (hs.length) { L.push("Привычки (серия · ✅ 7 дн. · ❌ 7 дн. · % за 30 дн.):"); hs.forEach(h => { const s = habitStat(idx[h.id]); L.push(`• ${h.name}: 🔥${s.streak} · ${s.y7} · ${s.n7} · ${Math.round(s.y30 / 30 * 100)}%`); }); L.push(""); }
  const qs = habits().filter(h => h.active !== 0 && h.kind === "quit");
  if (qs.length) { L.push("Отказался от (дней подряд, рекорд):"); qs.forEach(h => L.push(`• ${h.name}: ${quitDays(h)} (рекорд ${quitBest(h)})`)); L.push(""); }
  const tk = T("tasks").filter(t => t.day && t.day >= addDays(today(), -6) && t.day <= today());
  L.push(`Задачи за 7 дней: ${tk.filter(t => t.done).length}/${tk.length}`);
  const pl = lastN(7).flatMap(d => T("pomo_log").filter(l => l.day === d));
  if (pl.length) L.push(`🍅 за 7 дней: ✅ ${pl.filter(l => l.status === "yes").length} · ❌ ${pl.filter(l => l.status === "no").length}`);
  const kiss = T("abstain_log").filter(r => r.kind === "sex" && r.day >= addDays(today(), -29)).length;
  if (kiss) L.push(`💋 за 30 дней: ${kiss}`);
  const sl = T("sleep_log").filter(r => r.day >= addDays(today(), -6) && r.sleep_h > 0), wk = T("sleep_log").filter(r => r.day >= addDays(today(), -6) && r.wake);
  const ns = T("sleep_log").filter(r => r.day >= addDays(today(), -29) && r.nosleep).length;
  if (sl.length || wk.length || ns) {
    L.push("", "Сон:");
    if (sl.length) L.push(`• средний за 7 дней: ${(sl.reduce((s, r) => s + r.sleep_h, 0) / sl.length).toFixed(1)} ч (${sl.length} зап.)`);
    if (wk.length) { const avg = Math.floor(wk.reduce((s, r) => s + hm2m(r.wake), 0) / wk.length); L.push(`• средний подъём: ${m2hm(avg)}`); }
    if (ns) L.push(`• дней без сна за 30 дней: ${ns}`);
  }
  const mm = monthMoney(today().slice(0, 7));
  if (mm.n || mm.spend) L.push("", `💼 ${MON[+today().slice(5, 7) - 1]}: ${mm.n} см. · ставка ${fmtRub(mm.e)} · бонусы ${fmtRub(mm.t)} · траты ${fmtRub(mm.spend)} · итого ${fmtRub(mm.net)}`);
  return L.join("\n");
}
// ---------------------------------------------------------------- вся история
function historyRows() {
  const days = [].concat(T("work_days").map(w => w.day), T("spend_log").map(r => r.day), T("set_logs").map(r => r.day), T("habit_logs").map(r => r.day)).filter(Boolean).sort();
  if (!days.length) return [];
  const y0 = +days[0].slice(0, 4), y1 = +today().slice(0, 4), out = [];
  const trainDays = {}; T("set_logs").filter(r=>Number(r.reps)>0).forEach(r => { (trainDays[r.day.slice(0, 4)] = trainDays[r.day.slice(0, 4)] || new Set()).add(r.day); });
  for (let y = y1; y >= y0; y--) {
    const yy = String(y), ws = T("work_days").filter(w => w.day.startsWith(yy) && (w.hours != null || w.earned != null));
    const e = ws.reduce((s, w) => s + (w.earned || 0), 0), t0 = ws.reduce((s, w) => s + (w.tips || 0), 0), h = ws.reduce((s, w) => s + (w.hours || 0), 0);
    const shop = T("shop_inc").filter(r => r.day.startsWith(yy)).reduce((s, r) => s + (r.amount || 0), 0);
    const sp = T("spend_log").filter(r => r.day.startsWith(yy)).reduce((s, r) => s + (r.amount || 0), 0);
    const hl = T("habit_logs").filter(r => r.day.startsWith(yy) && !r.autoMissed);
    out.push({yy, n: ws.length, h, e, t: t0 + shop, sp, net: e + t0 + shop - sp, train: trainDays[yy] ? trainDays[yy].size : 0, yes: hl.filter(r => r.status === "yes").length, no: hl.filter(r => r.status === "no").length});
  }
  return out;
}
function spendByCat(yy) {
  const m = {}; T("spend_log").filter(r => r.day.startsWith(yy) && r.amount > 0).forEach(r => { const k = r.cat || "—"; m[k] = (m[k] || 0) + r.amount; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${CAT_ICON[k] || "▫️"} ${fmtN(v)}`).join(" · ");
}
let habitWeekOffset = 0;
function renderHabitWeek() {
  const d = dObj(today()), wd = (d.getDay() + 6) % 7;
  const monday = addDays(today(), -wd + habitWeekOffset * 7);
  const dates = Array.from({length: 7}, (_, i) => addDays(monday, i));
  const hs = habits().filter(h => h.active !== 0 && ["morning", "daily", "evening", "night"].includes(h.kind) && !SPECIAL.includes(h.name) && h.name !== N_START);
  const days = ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
  const header = '<tr><th>ПРИВЫЧКА</th>' + dates.map((d,i) => '<th>' + days[i] + '<br>' + d.slice(8) + '</th>').join('') + '</tr>';
  const rows = hs.map(h => '<tr><td>' + esc(h.name.split("\n")[0].slice(0,24)) + '</td>' + dates.map(d => {
    if (d > today() || (h.on_date && h.on_date !== d) || (h.name === TRAINING && dObj(d).getDay() === 0)) return '<td>·</td>';
    const st = statusMap(d)[h.id], auto = T("habit_logs").some(r=>r.day===d&&r.habit_id===h.id&&r.autoMissed), sign = auto ? "—" : st === "yes" ? "✅" : st === "no" ? "❌" : "—";
    return '<td><button class="habit-cell" data-h="' + h.id + '" data-d="' + d + '">' + sign + '</button></td>';
  }).join('') + '</tr>').join('');
  return '<div class="sec">СТАТИСТИКА 📊</div><div class="acts"><button id="weekprev">←</button><span>' + monday + ' — ' + dates[6] + '</span><button id="weeknext">→</button></div><div class="habit-week-scroll" style="overflow-x:auto"><table class="tbl habit-week">' + header + rows + '</table></div><div class="dim">Нажми: — → ✅ → ❌ → —.</div>';
}
function progressProgramsHtml() {
  const nr=T("nicotine_reviews").slice().sort((a,b)=>a.day.localeCompare(b.day));
  const dr=T("discover_reviews").slice().sort((a,b)=>a.day.localeCompare(b.day));
  const weeks=[...new Set(nr.map(r=>nicotineWeek(r.day)))].filter(w=>w>=0).sort((a,b)=>a-b);
  const nicotine=weeks.map(w=>{
    const records=nr.filter(r=>nicotineWeek(r.day)===w&&r.ml!=null&&Number.isFinite(Number(r.ml)));
    const total=records.reduce((a,r)=>a+Number(r.ml),0);
    const rated=records.filter(r=>r.craving!=null&&Number.isFinite(Number(r.craving)));
    const avg=rated.length?(rated.reduce((a,r)=>a+Number(r.craving),0)/rated.length).toFixed(1):"—";
    const target=records.reduce((a,r)=>a+nicotineDailyTarget(r.day),0);
    return "НЕДЕЛЯ "+(w+1)+": "+total.toFixed(1)+" мл за "+records.length+"/7 дн. · тяга "+avg+"/10 · ориентир за отмеченные дни "+target.toFixed(1)+" мл";
  });
  const january=nr.filter(r=>r.day>="2027-01-01"&&r.day<=today()&&r.ml===0&&r.first==="none");
  nicotine.push("Подтверждённые дни без вейпа с 1 января: "+january.length);
  const grouped={};
  dr.forEach(r=>{const k=r.topic||"Другое";(grouped[k]||(grouped[k]=[])).push(r);});
  const ranked=Object.entries(grouped).map(([k,rs])=>({
    k,n:rs.length,interest:rs.reduce((a,r)=>a+Number(r.interest||0),0)/rs.length,
    satisfaction:rs.reduce((a,r)=>a+Number(r.satisfaction||0),0)/rs.length,
    repeat:rs.filter(r=>r.repeat==="yes").length
  })).sort((a,b)=>(b.interest+b.satisfaction)-(a.interest+a.satisfaction));
  const interests=ranked.map(r=>r.k+": интерес "+r.interest.toFixed(1)+"/5 · после "+r.satisfaction.toFixed(1)+"/5 · повторить "+r.repeat+"/"+r.n);
  const next=dr.length>=14?"14/14: выбери 1–2 направления из рейтинга и составь новый цикл. Автоматически новый цикл не создаётся.":"Оценено "+dr.length+"/14 экспериментов. Следующий цикл — после завершения текущего.";
  return '<div class="sec">🚭 ПЕРЕЗАГРУЗКА 90</div><div class="pre">'+esc(nicotine.join("\n")||"Пока нет записей")+'</div>'+
    '<div class="dim">Неполные недели не сравнивай с полным недельным лимитом. Уменьшение мл не гарантирует пропорционального снижения усвоенного никотина.</div>'+
    '<div class="sec">🔎 НАЙТИ СВОЁ · РЕЙТИНГ</div><div class="pre">'+esc(interests.join("\\n")||"Пока нет оценок")+'</div>'+
    '<div class="dim">'+esc(next)+'</div>';
}
let statsPeriod="month";
function renderStats() {
  _acts = [];
  const rows = historyRows(), idx = logIndex();
  const hs = habits().filter(h => h.active !== 0 && h.kind !== "morning" && !SPECIAL.includes(h.name));
  const all = hs.map(h => { const s = habitStat(idx[h.id]); return s.yAll + s.nAll ? `• ${esc(h.name.split("\n")[0].slice(0, 34))}: ✅${s.yAll} ❌${s.nAll} · ${Math.round(s.yAll / (s.yAll + s.nAll) * 100)}% · РЕКОРД 🔥${s.best}${s.first ? " · С " + s.first.slice(0, 7) : ""}` : ""; }).filter(Boolean);
  const d=today(), ym=d.slice(0,7);
  const from=statsPeriod==="week"?addDays(d,-6):statsPeriod==="month"?ym+"-01":statsPeriod==="year"?d.slice(0,4)+"-01-01":"0000-01-01";
  const within=r=>r.day&&r.day>=from&&r.day<=d;
  const ws=T("work_days").filter(r=>within(r)&&(r.hours!=null||r.earned!=null));
  const income=ws.reduce((n,r)=>n+Number(r.earned||0)+Number(r.tips||0),0)+T("shop_inc").filter(within).reduce((n,r)=>n+Number(r.amount||0),0);
  const spend=T("spend_log").filter(within).reduce((n,r)=>n+Number(r.amount||0),0);
  const mm={e:income,t:0,spend,net:income-spend,n:ws.length};
  const recent=S.runs.filter(r=>within(r)&&r.routine==="УТРО");
  const tk=T("tasks").filter(within);
  const workouts=new Set(T("set_logs").filter(r=>within(r)&&Number(r.reps)>0).map(r=>r.day)).size;
  const checks=S.runs.filter(within).flatMap(r=>r.steps||[]).map(st=>st.showerChecks).filter(Boolean);
  const count=k=>checks.length?checks.filter(c=>c[k]).length:"—";
  const line=(label,value)=>'<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0"><span>'+esc(label)+'</span><strong>'+esc(String(value))+'</strong></div>';
  const fold=(label,html)=>'<details style="margin:14px 0;padding:12px;background:#1c1c1c;border-radius:12px"><summary style="cursor:pointer">'+label+'</summary>'+html+'</details>';
  shell('<div class="title">📊 СТАТИСТИКА</div><div style="display:flex;gap:4px">'+[["week","7 дней"],["month","Месяц"],["year","Год"],["all","Всё"]].map(([k,l])=>'<button data-period="'+k+'" style="flex:1;padding:10px 4px;border-radius:8px;background:'+(statsPeriod===k?"#555":"#222")+'">'+l+'</button>').join("")+'</div><div class="sec">💰 ФИНАНСЫ</div>'+
    line("Доход",fmtRub(mm.e+mm.t))+line("Расходы",fmtRub(mm.spend))+line("Остаток",fmtRub(mm.net))+line("Смен",mm.n)+
    '<div class="sec">💪 ЗДОРОВЬЕ</div>'+line("Тренировки (дни)",workouts)+
    '<div class="sec">🚿 УХОД</div>'+line("Контрастные циклы",checks.length?checks.reduce((n,c)=>n+["cold1","cold2","cold3"].filter(k=>c[k]).length,0):"—")+line("🦷 Зубы",count("teeth"))+line("🧴 Волосы",count("hair"))+line("Ретиналь",count("retil"))+
    '<div class="sec">📈 ЭФФЕКТИВНОСТЬ</div>'+line("Утренние ритуалы (записи)",recent.length)+line("Задачи",tk.filter(t=>t.done).length+"/"+tk.length)+
    fold("Привычки · неделя",renderHabitWeek())+
    fold("🚭 Никотин / 🔎 Найти своё",progressProgramsHtml())+
    fold("Отказ от привычек",habits().filter(h=>h.active!==0&&h.kind==="quit").map(h=>line(h.name,quitDays(h)+" дн. · рекорд "+quitBest(h))).join(""))+
    fold("История финансов",rows.map(r=>B(r.yy+" · "+r.n+" см. · "+fmtN(r.net)+"₽",()=>{tab="work";screen="work";wv={v:"rmenu",yy:r.yy};render();})).join(""))+
    fold("Привычки за всё время",'<div class="pre">'+all.join("\n")+'</div>')+
    fold("Расходы по категориям",rows.map(r=>line(r.yy,spendByCat(r.yy)||"—")).join(""))+
    B("📊💪 ТРЕНИРОВКИ",()=>{screen="tstats";render();})+B("⬅",()=>{screen="set";tab="set";render();}));
  document.querySelectorAll("[data-a]").forEach(b => b.onclick = () => _acts[+b.dataset.a]());
  document.querySelectorAll("[data-period]").forEach(b=>b.onclick=()=>{statsPeriod=b.dataset.period;renderStats();});
  document.getElementById("weekprev").onclick = () => { habitWeekOffset--; renderStats(); };
  document.getElementById("weeknext").onclick = () => { habitWeekOffset++; renderStats(); };
  document.querySelectorAll(".habit-cell").forEach(b => b.onclick = () => {
    const h = habits().find(x => String(x.id) === b.dataset.h), d = b.dataset.d;
    if (!h || d > today()) return;
    const old = T("habit_logs").some(r=>r.day===d&&r.habit_id===h.id&&r.autoMissed) ? null : statusMap(d)[h.id];
    const next = old === "yes" ? "no" : old === "no" ? null : "yes";
    const body = document.getElementById("body");
    const weekScroll = b.closest(".habit-week-scroll");
    const top = body ? body.scrollTop : 0, left = weekScroll ? weekScroll.scrollLeft : 0;
    setStatus(h.id, next, d);
    const manual=T("habit_logs").find(r=>r.day===d&&r.habit_id===h.id); if(manual&&manual.autoMissed){delete manual.autoMissed;save();}
    b.textContent = next === "yes" ? "✅" : next === "no" ? "❌" : "—";
    b.blur();
    if (body) body.scrollTop = top;
    if (weekScroll) weekScroll.scrollLeft = left;
    requestAnimationFrame(() => {
      if (body && body.isConnected) body.scrollTop = top;
      if (weekScroll && weekScroll.isConnected) weekScroll.scrollLeft = left;
    });
  });
}

// ---------------------------------------------------------------- вечерняя сводка
function eveningSummary() {
  const d = today(), st = statusMap(d), mins = new Set(T("min_log").filter(r => r.day === d).map(r => r.habit_id));
  const hs = habits().filter(h => h.kind !== "quit" && st[h.id]);
  const yes = hs.filter(h => st[h.id] === "yes" && !mins.has(h.id)).length, mn = hs.filter(h => st[h.id] === "yes" && mins.has(h.id)).length, no = hs.filter(h => st[h.id] === "no").length;
  const wk = new Set(T("set_logs").filter(r => r.day >= addDays(d, -6)).map(r => r.day)).size;
  return `📊 СЕГОДНЯ: ✅ ${yes} · ⚡ ${mn} · ❌ ${no}\n💪 НЕДЕЛЯ: ${wk} ИЗ 6`;
}
function evTick() {
  if (document.hidden || document.querySelector(".sheet") || screen === "run" || screen === "train") return;
  const n = new Date(), hm = hmNow();
  if (hm >= "21:30" && !kvGet("evsum:" + today())) { kvPut("evsum:" + today(), "1"); toast(eveningSummary()); return; }
  // последнее воскресенье месяца: задача и приглашение на итоги
  const d = new Date(); const sun = d.getDay() === 0 && new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getMonth() !== d.getMonth();
  const ym = today().slice(0, 7);
  if (sun && !kvGet("rev_task:" + ym)) {
    kvPut("rev_task:" + ym, "1");
    T("tasks").push({id: nextId("tasks"), day: today(), text: "🗓 Итоги месяца", project_id: -1, done: 0}); save();
  }
  if (sun && hm >= "10:00" && !kvGet("rev_msg:" + ym)) {
    kvPut("rev_msg:" + ym, "1");
    sheetOf(b => `<div class="stt">🗓 СЕГОДНЯ ИТОГИ МЕСЯЦА: 1 ЧАС\nОПРОС ПО ${SPHERES.length} СФЕРАМ. ВСЁ ИЗ «ДАЛЬШЕ» СТАНЕТ ЗАДАЧАМИ НА СЛЕДУЮЩИЙ МЕСЯЦ</div><div class="acts">${b("▶ НАЧАТЬ", () => { closeTop(); reviewStart(); })}${b("⏳", closeTop)}</div>`);
  }
}

// ---------------------------------------------------------------- 🗓 итоги месяца
function reviewSteps() {
  const s = [];
  SPHERES.forEach(p => { s.push([p.k, "ach", `${p.ic} ${p.nm}\nЧЕГО ДОСТИГ ЗА МЕСЯЦ?`]); s.push([p.k, "next", `${p.ic} ${p.nm}\nЧТО ДЕЛАЕШЬ В СЛЕДУЮЩЕМ МЕСЯЦЕ? КАЖДЫЙ ШАГ С НОВОЙ СТРОКИ`]); });
  s.push([null, "block", "ЧТО МЕШАЛО В ЭТОМ МЕСЯЦЕ И НА ЧТО УШЛО ВРЕМЯ?"], [null, "lesson", "ГЛАВНЫЙ ВЫВОД МЕСЯЦА?"]);
  return s;
}
function reviewStart() {
  const steps = reviewSteps(), ym = today().slice(0, 7), next = [];
  S.db.reviews = T("reviews").filter(r => r.ym !== ym);
  const step = i => {
    if (i >= steps.length) return reviewFinish(next);
    const [k, kind, q] = steps[i];
    const done = t => { if (t && t.trim()) { T("reviews").push({id: nextId("reviews"), ym, sphere: k, kind, text: t.trim()}); if (kind === "next") t.split("\n").forEach(l => { l = l.replace(/^[\s\-•–—]+/, "").trim(); if (l) next.push([k, l.slice(0, 80)]); }); save(); } setTimeout(() => step(i + 1), 30); };
    askText(`ШАГ ${i + 1}/${steps.length}\n\n${q}`, t => { done(t); return true; }, {ml: true, extra: [["⏭ ПРОПУСТИТЬ", () => done("")]]});
  };
  step(0);
}
function reviewFinish(next) {
  const first = new Date(); first.setDate(1); first.setMonth(first.getMonth() + 1);
  const nm = isoDay(first), dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  next.forEach(([k, line], i) => {
    const day = addDays(nm, Math.min(Math.floor(i * dim / Math.max(next.length, 1)), dim - 1)), sp = SPHERES.find(s => s.k === k);
    T("tasks").push({id: nextId("tasks"), day, text: `${sp ? sp.ic : ""} ${line}`.trim(), project_id: -1, done: 0});
  });
  save(); toast(`✅ ИТОГИ СОХРАНЕНЫ\nЗАДАЧ НА СЛЕДУЮЩИЙ МЕСЯЦ: ${next.length}`);
  if (screen === "tasks") renderTasks();
}
function tRevs() {
  const yms = [...new Set(T("reviews").map(r => r.ym))].sort().reverse();
  W(`<div class="title">📜 ПРОШЛЫЕ ИТОГИ</div>` + (yms.map(ym => B(`${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`, () => tgo("rev", {ym}))).join("") || `<div class="dim">ПОКА НЕТ</div>`) + B("⬅", () => tgo("main")));
}
function tRev() {
  const rs = T("reviews").filter(r => r.ym === tv.ym), L = [`🗓 ${MON[+tv.ym.slice(5, 7) - 1]} ${tv.ym.slice(0, 4)}`];
  const kn = {ach: "ДОСТИГ", next: "ДАЛЬШЕ", block: "МЕШАЛО", lesson: "ВЫВОД"};
  rs.forEach(r => { const sp = SPHERES.find(s => s.k === r.sphere); L.push(`\n${sp ? sp.ic + " " : ""}${kn[r.kind]}:\n${r.text}`); });
  W(`<div class="pre" style="font-size:16px">${esc(L.join("\n"))}</div>` + B("⬅", () => tgo("revs")));
}
Object.assign(TEXT, {revs: tRevs, rev: tRev});

// ---------------------------------------------------------------- 🎧 прайминг внутри приложения
async function savePrimingFile(f) {
  const buf = await f.arrayBuffer();
  await idbPut("priming", {type: f.type || "audio/mpeg", name: f.name, buf});
  S.priming = {name: f.name, size: f.size}; save();
}
let primingEl = null;
async function playPriming() {
  if (primingEl && !primingEl.paused) { primingEl.pause(); return; }
  let o = null; try { o = await idbGet("priming"); } catch (e) {}
  if (!o) { toast("НЕТ ФАЙЛА. ⚙ → 🎧 ПРАЙМИНГ-ФАЙЛ"); return; }
  primingEl = new Audio(URL.createObjectURL(new Blob([o.buf], {type: o.type})));
  primingEl.play().catch(() => toast("НЕ УДАЛОСЬ ВКЛЮЧИТЬ ЗВУК"));
}

// ---------------------------------------------------------------- ⏱ свободный таймер
function freeTimer(sec) {
  const end = Date.now() + sec * 1000;
  const w = sheetOf(b => `<div class="stt">⏱</div><div class="cd" id="ftc">${fmt(sec)}</div><div class="acts">${b("✕", () => { clearInterval(iv); w.close(); })}</div>`);
  const el = w.querySelector("#ftc");
  const iv = setInterval(() => {
    const left = (end - Date.now()) / 1000;
    if (left <= 0) { clearInterval(iv); beep(3); el.textContent = "⏰ ВРЕМЯ ВЫШЛО"; } else el.textContent = fmt(left);
  }, 250);
}
function timerMenu() { choose("ВРЕМЯ?", [[ "30 с", 30], ["45 с", 45], ["1 мин", 60], ["90 с", 90], ["2 мин", 120], ["3 мин", 180]].map(x => [x[0], () => { closeTop(); freeTimer(x[1]); }])); }
