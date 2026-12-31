"use strict";
// ================================================================== РАБОТА · ЗП · ПЕРЕВОДЫ · ТРАТЫ (перенос из бота)
const TAX_RATE = 0.06;                           // налог удерживает только MCG
const SPEND_CATS = [["e", "🍱"], ["h", "🏠"], ["s", "📱"], ["b", "💊"], ["t", "🚇"], ["w", "😍"], ["v", "🛍️"]];
const CAT_ICON = Object.fromEntries(SPEND_CATS);
const fmtN = x => String(Math.round(x || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const fmtRub = x => fmtN(x) + "₽";
const ddmm = iso => iso.slice(8) + "." + iso.slice(5, 7);
const gnum = x => String(Math.round(x * 100) / 100);
const kvGet = k => (S.kv || {})[k];
const kvPut = (k, v) => { S.kv = S.kv || {}; S.kv[k] = v; save(); };

// ---------------------------------------------------------------- разбор ввода
function parseSum(t) {                           // «456», «560+670+750», «1 200 + 300»
  t = String(t || "").trim().replace(/\s*\+\s*/g, "+");
  let total = 0;
  for (let p of t.split("+")) {
    p = p.trim();
    if (/^\d{1,3}(?: \d{3})+(?:,\d+)?$/.test(p)) p = p.replace(/ /g, "");
    if (!/^\d+(?:[,.]\d+)?$/.test(p)) return null;
    total += parseFloat(p.replace(",", "."));
  }
  return Math.round(total * 100) / 100;
}
function parseHours(t) {                           // «7 30» = 7ч30м, «7,5», «8»
  t = String(t).trim().replace(",", ".");
  let m = t.match(/^(\d{1,2})[\s:](\d{1,2})$/), x = null;
  if (m) { const h = +m[1], mi = +m[2]; x = mi < 60 ? h + mi / 60 : null; }
  else if (/^\d{1,2}(?:\.\d{1,2})?$/.test(t)) x = parseFloat(t);
  return x == null || !(x > 0 && x <= 24) ? null : Math.round(x * 100) / 100;
}
function parseRange(t) {                         // «7:00 - 3:00» → ["07:00","03:00",часы], через полночь считается сам
  const m = String(t || "").match(/^\s*(\d{1,2})(?:[:.](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/);
  if (!m) return null;
  const h1 = +m[1], m1 = +(m[2] || 0), h2 = +m[3], m2 = +(m[4] || 0);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;
  const mins = (((h2 * 60 + m2) - (h1 * 60 + m1)) % 1440 + 1440) % 1440;
  if (!mins) return null;
  return [pad(h1) + ":" + pad(m1), pad(h2) + ":" + pad(m2), Math.round(mins / 60 * 100) / 100];
}
function parseStart(t) {                         // «11», «11:30», «11 30»
  const m = String(t || "").match(/^\s*(\d{1,2})(?:[:.\s](\d{2}))?\s*$/);
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null;
  return pad(+m[1]) + ":" + (m[2] || "00");
}
function parseDateText(t) {                      // «05.11», «вчера», «завтра»
  t = String(t || "").trim().toLowerCase();
  const k = {"сегодня": 0, "вчера": -1, "позавчера": -2, "завтра": 1, "послезавтра": 2}[t];
  if (k !== undefined) return addDays(today(), k);
  const m = t.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
  if (!m) return null;
  let y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000;
  const d = +m[1], mo = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const iso = y + "-" + pad(mo) + "-" + pad(d);
  return isoDay(dObj(iso)) === iso ? iso : null;
}
function parsePlace(t) {                         // «MCG 500/ч» почасово, «ОЗОН 6000» за смену
  const m = String(t).trim().match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:₽|р|руб\.?)?\s*(\/?\s*(?:ч|час|смен\S*))?$/i);
  if (!m) return null;
  const unit = (m[3] || "").replace(/^[/\s]+/, "").toLowerCase().startsWith("ч") ? "hour" : "shift";
  return [m[1].trim().slice(0, 30), parseFloat(m[2].replace(",", ".")), unit];
}

// ---------------------------------------------------------------- данные работы
const places = () => T("work_places").filter(p => p.active !== 0);
const getPlace = id => T("work_places").find(p => p.id === id);
const placeLabel = p => p.rate ? `${p.name} · ${mcgHolidayRate(p,today()) ?? p.rate}₽/${p.unit === "hour" ? "Ч" : "СМЕНА"}` : p.name;
const workRow = id => T("work_days").find(w => w.id === id);
const wplace = w => getPlace(w.place_id) || {name: "?", rate: 0, unit: "shift"};
const due = w => (w.earned || 0) + (w.exp || 0);
const mcgOwnTax = w => Number(w.mcgOwnTax||0);
const netEarn = w => Number(w.earned||0)-mcgOwnTax(w);
function mcgTaxAllocate(ym){
 const rows=T("work_days").filter(w=>w.day.slice(0,7)===ym&&isMCG(wplace(w))&&workedForMoney(w)&&Number(w.earned)>0&&!w.mcgTaxBatch);
 const draft=new Map(rows.map(w=>[w.id,mcgOwnTax(w)]));
 const selected=new Set(rows.filter(w=>mcgOwnTax(w)>0).map(w=>w.id));
 function show(){
  const target=Math.round(rows.filter(w=>selected.has(w.id)).reduce((n,w)=>n+Number(w.earned),0)*3)/100;
  const allocated=Math.round([...draft.values()].reduce((a,b)=>a+b,0)*100)/100;
  const left=Math.round((target-allocated)*100)/100;
  const step=Math.min(500,Math.max(0,left));
  const sh=sheetOf(b=>'<div class="stt">MCG · ТВОИ 3%\\nВыбери смены расчёта\\nНалог: '+fmtRub(target)+' · Осталось: '+fmtRub(left)+'</div>'+rows.map(w=>'<div style="display:flex;align-items:center;gap:4px">'+b((selected.has(w.id)?"☑ ":"☐ ")+ddmm(w.day)+" · "+fmtRub(w.earned),()=>{sh.close();if(selected.has(w.id)){selected.delete(w.id);draft.set(w.id,0);}else selected.add(w.id);show();},"btn sm")+'<span>'+fmtRub(draft.get(w.id))+'</span>'+b("−"+fmtN(step),()=>{if(!selected.has(w.id)||step<=0||draft.get(w.id)+step>w.earned)return;sh.close();draft.set(w.id,Math.round((draft.get(w.id)+step)*100)/100);show();},"btn sm")+b("↶",()=>{sh.close();draft.set(w.id,Math.max(0,Math.round((draft.get(w.id)-500)*100)/100));show();},"btn sm")+'</div>').join("")+b("СОХРАНИТЬ",()=>{if(Math.abs(left)>0.001||!selected.size){toast("ВЫБЕРИ СМЕНЫ И РАСПРЕДЕЛИ ВСЮ СУММУ");return;}rows.forEach(w=>{w.mcgOwnTax=draft.get(w.id)||0;w.mcgTaxSelected=selected.has(w.id);});save();sh.close();renderWork();},"btn")+b("ОТМЕНА",()=>sh.close(),"btn"));
 }
 rows.forEach(w=>{if(w.mcgTaxSelected)selected.add(w.id);});show();
}
const isHourly = p => !!p && (p.unit === "hour" || (!p.unit && /mcg|манифик/i.test(p.name || "")));
const ceilH = h => Math.ceil(h - 1e-9);                // часы смены округляются вверх
const defH = w => isMCG(wplace(w)) ? 10 : 8;          // смена по умолчанию в 📅: MCG 10 ч, остальные 8 ч
const isMCG = p => !!p && /mcg|манифик/i.test(p.name || "");
const mcgHolidayRate = (p, day) => isMCG(p) && day >= "2026-12-15" && day <= "2026-12-31" ? 700 : null;
function calcEarn(w) {                             // MCG: минимум 10 оплачиваемых часов
  const p = wplace(w); if(w.paid_on || w.src || w.manualEarn) return;
  const special=mcgHolidayRate(p,w.day);
  const unit=special!==null?"hour":(w.rateUnit || (isHourly(p)?"hour":"shift"));
  const r=special ?? w.rateValue ?? (p.rate || (isMCG(p)?500:null));
  if(r==null)return;
  if(unit==="shift"){w.earned=r;return;}
  if(w.hours==null)return;
  w.earned = Math.round((isMCG(p) ? Math.max(w.hours, 10) * r : w.hours * r) * 100) / 100;
}
const WORK_VIEWS = ["main", "schedule", "shifts", "shift", "places", "pay", "rep", "year", "rmenu"];
const taxRate = pid => { const p = pid ? getPlace(pid) : null; return p && p.name.trim().toUpperCase() === "MCG" ? TAX_RATE : 0; };

function savePlace(name, rate, unit) {
  const p = T("work_places").find(x => x.name.toLowerCase() === name.toLowerCase());
  if (p) { p.rate = rate; p.unit = unit; p.active = 1; save(); return p.id; }
  const id = nextId("work_places");
  T("work_places").push({id, name, rate, unit, active: 1, owed: 0}); save(); return id;
}
function planWork(day, pid) {                    // одна смена в день; смена места пересчитывает сумму
  const p = getPlace(pid), r = T("work_days").find(w => w.day === day);
  if (r) {
    r.place_id = pid; calcEarn(r); save(); return r.id;
  }
  const id = nextId("work_days");
  T("work_days").push({id, day, place_id: pid, hours: null, earned: null, tips: null, t_from: null, t_to: null, exp: null, paid_on: null, note: null});
  save(); return id;
}
function workStage(w) {
  if (w.hours == null) return "hours";
  if (w.earned == null && isHourly(wplace(w))) { calcEarn(w); save(); }
  if (w.earned == null) return "earned";
  return "done";
}
function workPending() {
  return T("work_days").filter(w => w.day <= today() && !w.src && (w.hours == null ||
    (!isHourly(wplace(w)) && w.earned == null))).sort((a, b) => a.day.localeCompare(b.day));
}
function workPrompt(w) {
  const p = wplace(w), head = `РАБОТА ${ddmm(w.day)} · ${p.name.toUpperCase()}`, st = workStage(w);
  if (st === "hours") return w.day >= today()
    ? `${head}\nСО СКОЛЬКО НАЧИНАЕШЬ? ПРИМЕР: 7 ИЛИ 7:30\nВ 📅 ПОСТАВЛЮ ${defH(w)} Ч, ДОЛЬШЕ — ТЯНИ В КАЛЕНДАРЕ (ИЛИ СРАЗУ 7:00 - 1:00)`
    : `${head}\nВРЕМЯ СМЕНЫ? ПРИМЕР: 7:00 - 3:00 ИЛИ 8`;
  if (st === "earned") return `${head} · ${gnum(w.hours)} Ч\nСКОЛЬКО ЗАРАБОТАЛ (СТАВКА)? НАПИШИ СУММУ` + (p.rate ? ` (+ = ${p.rate}₽)` : "");
  return `${head} · ${gnum(w.hours)} Ч · ${fmtRub(w.earned)}\nБОНУСЫ КРОМЕ SHOP BOT? (1500 ИЛИ 500+1000)\nSHOP BOT ПОДТЯНЕТСЯ САМ`;
}
function applyWorkText(w, text) {                // ввод часов / суммы / бонусов; вернёт подтверждение или null
  const st = workStage(w), p = wplace(w), nm = `${ddmm(w.day)} ${p.name}`;
  if (st === "hours") {
    const ts = w.day >= today() ? parseStart(text) : null;
    if (ts) {
      w.t_from = ts; w.hours = defH(w); w.t_to = m2hm((hm2m(ts) + defH(w) * 60) % 1440); calcEarn(w); kvPut("alarm:" + w.id, ""); save(); workPlanSyncAll();
      return `${nm}: С ${ts} · В 📅 СМЕНА ${defH(w)} Ч, ДОЛЬШЕ — ТЯНИ В КАЛЕНДАРЕ`;
    }
    const rg = parseRange(text), h = rg ? ceilH(rg[2]) : parseHours(text);
    if (h == null) return null;
    w.hours = h; calcEarn(w); w.t_from = rg ? rg[0] : null; w.t_to = rg ? rg[1] : null; save(); workPlanSyncAll();
    return `${nm}: ${gnum(h)} Ч${rg ? ` (${rg[0]}–${rg[1]})` : ""}${w.earned != null ? " = " + fmtRub(w.earned) : ""}`;
  }
  if (st === "earned") {
    const a = String(text).trim() === "+" ? (p.rate || null) : parseSum(text);
    if (a == null) return null;
    w.earned = a; save(); return `${nm}: ${fmtRub(a)}`;
  }
  const a = parseSum(text);
  if (a == null) return null;
  w.tips = a; save(); return `${nm}: БОНУСЫ ${fmtRub(a)}`;
}
function setShiftEnd(w, tTo) {                   // t_from уже есть, конец известен
  const rg = parseRange(`${w.t_from} - ${tTo}`); if (!rg) return null;
  const p = wplace(w);
  w.hours = ceilH(rg[2]); w.t_to = rg[1]; calcEarn(w);
  kvPut("endok:" + w.id, "1"); return [rg[0], rg[1], w.hours];
}
function wakeAlarm(day, tFrom) {                 // подъём за 2 часа до начала (час ритуалы + час дорога)
  if (!tFrom || day < today()) return "";
  const [h, m] = tFrom.split(":").map(Number), mins = ((h * 60 + m - 120) % 1440 + 1440) % 1440;
  if (day === today() && mins <= nowMin()) return "";
  const when = [today(), addDays(today(), 1)].includes(day) ? "" : " НА " + ddmm(day);
  return `ПОСТАВЬ ⏰ ${Math.floor(mins / 60)}:${pad(mins % 60)}${when}`;
}

// ---------------------------------------------------------------- деньги месяца
const ymAdd = (ym, n) => { const k = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return String(Math.floor(k / 12)).padStart(4, "0") + "-" + pad(k % 12 + 1); };
function workedForMoney(w) {
  if(w.day > today()) return false;
  if(w.paid_on || w.src || kvGet("endok:"+w.id)==="1") return true;
  return (w.day < today() && w.tips != null) || (w.hours != null && w.earned != null && !!w.t_from && !!w.t_to && shiftEnd(w) <= new Date());
}
function jjAccrued(prefix) { return (S.sync?.bonusAt || (S.db.shop_bonus||[]).length) ? (S.db.shop_bonus||[]).filter(r=>r.day.startsWith(prefix)).reduce((a,r)=>a+Number(r.amount||0),0) : null; }
function jjFact(prefix) { return prefix.slice(0,7)<"2026-11" && prefix.length>=7 ? null : prefix.length===4 && prefix<"2026" ? null : (S.sync?.shopAt || T("shop_inc").length) ? T("shop_inc").filter(r=>r.day.startsWith(prefix)).reduce((a,r)=>a+Number(r.amount||0),0) : null; }
function dayBonus(day) { return Math.max(0,T("work_days").filter(w=>w.day===day && workedForMoney(w)).reduce((a,w)=>a+Number(w.tips||0),0)+(Number(S.tipAdjust?.[day])||0)); }
// Общий доход — начисления; отложено с 2027 г. — полученные деньги.
function moneyRange(from,to) {
  const within=d=>typeof d==="string"&&d>=from&&d<=to;
  const ws=T("work_days").filter(w=>within(w.day)&&(w.hours!=null||w.earned!=null)&&workedForMoney(w));
  const sum=f=>ws.reduce((s,w)=>s+(f(w)||0),0);
  const spend=T("spend_log").filter(r=>within(r.day)).reduce((s,r)=>s+Number(r.amount||0),0);
  const e=sum(netEarn), paid=T("work_days").filter(w=>within(w.paid_on)).reduce((s,w)=>s+netEarn(w),0);
  const t=[...new Set([...T("work_days").filter(w=>within(w.day)&&workedForMoney(w)).map(w=>w.day),...Object.keys(S.tipAdjust||{}).filter(within)])].reduce((s,d)=>s+dayBonus(d),0);
  const shopSum=(table,stamp)=>S.sync?.[stamp]||T(table).length?T(table).filter(r=>within(r.day)).reduce((s,r)=>s+Number(r.amount||0),0):null;
  const accrued=to<"2026-01-01"?0:shopSum("shop_bonus","bonusAt");
  const fact=to<"2026-11-01"?null:shopSum("shop_inc","shopAt");
  const bonus=accrued==null?null:accrued+t;
  const income=bonus==null?null:e+bonus;
  const cash=from>="2027-01-01";
  const net=cash?(fact==null?null:paid+t+fact-spend):(income==null?null:income-spend);
  return {n:ws.length,h:sum(w=>w.hours),worked:new Set(ws.map(w=>w.day)).size,e,paid,t,accrued,fact,bonus,income,spend,net,shop:fact};
}
function monthMoney(ym) {
  const a=ym+"-01",b=ymAdd(ym,1)+"-01",end=addDays(b,-1);
  const m=moneyRange(a,end);
  const last=[end,new Date().getHours()>=23?today():addDays(today(),-1)].sort()[0];
  const elapsed=Math.max(daysBetween(a,last)+1,0);
  const workedToLast=new Set(T("work_days").filter(w=>w.day>=a&&w.day<=last&&workedForMoney(w)).map(w=>w.day)).size;
  const notedRest=Object.keys(S.workDayNotes||{}).filter(d=>d>=a&&d<b&&d>last&&/^отдых(?:\s|[.,:;—-]|$)/i.test(S.workDayNotes[d])&&!T("work_days").some(w=>w.day===d)).length;
  return {...m,chill:Math.max(elapsed-workedToLast,0)+notedRest};
}
// Сумма за период (включая переход через 01.01.2027) без смешения формул.
function periodMoney(from,to) {
  if(from>to)return {n:0,e:0,paid:0,t:0,accrued:0,fact:0,bonus:0,income:0,spend:0,net:0,worked:0,h:0};
  if(from>="2027-01-01"||to<"2027-01-01")return moneyRange(from,to);
  const a=moneyRange(from,"2026-12-31"),b=moneyRange("2027-01-01",to);
  return Object.fromEntries(Object.keys(a).map(k=>[k,k==="fact"||k==="shop"?(a[k]==null&&b[k]==null?null:(a[k]||0)+(b[k]||0)):a[k]==null||b[k]==null?null:a[k]+b[k]]));
}
function reportText(ym) {
  const m=monthMoney(ym),name=MON[+ym.slice(5,7)-1],rub=v=>v==null?"—":fmtRub(v);
  return [`💼 ${name} ${ym.slice(0,4)}`,`РАБОЧИХ: ${m.worked} · 💤 ${m.chill} ДН.`,`СТАВКА: ${rub(m.e)}`,`G-AL: ${rub(m.accrued)}`,`БОНУС: ${rub(m.t)}`,`💰 ОБЩИЙ ДОХОД: ${rub(m.income)}`,`➖ ${rub(m.spend)}`,`💵 ОТЛОЖЕНО: ${rub(m.net)}`,`gal факт: ${rub(m.fact)}`].join("\n");
}
function yearText(yy) {
  const L=[`🗓 ${yy}`,"МЕС · РАБОЧИХ · СТАВКА · БОНУС · РАСХОД · ОТЛОЖЕНО"],rub=v=>v==null?"—":fmtN(v);
  let saved=0,known=true,worked=0,chill=0;
  for(let m=1;m<=12;m++){
    const ym=yy+"-"+pad(m);if(ym>today().slice(0,7))continue;
    const x=monthMoney(ym);
    L.push(`${MON[m-1].slice(0,3)} · ${x.worked} · ${rub(ym>="2027-01"?x.paid:x.e)} · ${rub(x.bonus)} · ${rub(x.spend)} · ${rub(x.net)}`);
    worked+=x.worked;chill+=x.chill;if(x.net==null)known=false;else saved+=x.net;
  }
  L.push(`ВСЕГО: 👨‍🔧 ${worked} · 💤 ${chill} · 🏦 ${known?fmtRub(saved):"—"}`);
  return L.join("\n");
}
function unpaidRows(pid) {
  return T("work_days").filter(w => w.earned != null && workedForMoney(w) && !w.paid_on && (!pid || w.place_id === pid)).sort((a, b) => a.day.localeCompare(b.day));
}
function unpaidLine(unp, ym) {                   // ждём ставку и ➖ (траты внутри компании приходят с ЗП)
  const yy = ym.slice(0, 4), cur = unp.filter(r => r.day.slice(0, 7) === ym), yr = unp.filter(r => r.day.slice(0, 4) === yy);
  const L = ["ЖДЁТ ВЫПЛАТЫ (СТАВКА + ➖):", `${MON[+ym.slice(5, 7) - 1]}: ${fmtRub(cur.reduce((s, r) => s + due(r), 0))} (${cur.length} СМ.)`,
    `${yy} ГОД: ${fmtRub(yr.reduce((s, r) => s + due(r), 0))} (${yr.length} СМ.)`];
  const ex = yr.reduce((s, r) => s + (r.exp || 0), 0);
  if (ex) L.push(`В ТОМ ЧИСЛЕ ➖: ${fmtRub(ex)}`);
  return L.join("\n");
}
const owedLine = p => {                          // внутренняя история, видна только в ЗП
  const o = p.owed || 0; if (!o) return null;
  return `${o > 0 ? "+" : "−"}${fmtRub(Math.abs(o))} ${p.name} должон`;
};
const pendingTransfers = () => T("transfers").filter(t => !t.done);

// ---------------------------------------------------------------- ЗП: налог со всей суммы, потом вычитаются чужие деньги
function payFinalize(st) {
  const tr = taxRate(st.place), gross = st.gross_all, tax = Math.round(gross * tr);
  st.gross = gross; st.tax = tax; st.tr = tr; st.after_tax = gross - tax;
  st.net = Math.round((gross - tax - st.others.reduce((s, o) => s + o[1], 0)) * 100) / 100;
}
function mcgAutoCuts(rows,amount){
 let left=Math.round(amount*100);
 const cuts=new Map(rows.map(w=>[w.id,0]));
 for(const floor of [5000,0]){
  let changed=true;
  while(left>0&&changed){
   changed=false;
   for(const w of rows){
    const step=Math.min(50000,left);
    if(Math.round((Number(w.earned||0)-floor-cuts.get(w.id))*100)<step)continue;
    cuts.set(w.id,Math.round(cuts.get(w.id)*100+step)/100);left-=step;changed=true;
    if(!left)break;
   }
  }
 }
 return left===0?cuts:null;
}
function mcgRepairDec21(){
 const rows=T("work_days").filter(w=>w.day>="2026-12-07"&&w.day<="2026-12-12"&&isMCG(wplace(w))).sort((a,b)=>a.day.localeCompare(b.day));
 if(rows.length!==6||rows.some(w=>!w.paid_on)||rows.reduce((n,w)=>n+Number(w.earned),0)!==47000)return;
 const p=wplace(rows[0]);if(p.mcgRepairDec24)return;
 const prior=rows.reduce((n,w)=>n+mcgOwnTax(w),0);if(prior!==0&&prior!==1448)return;
 rows.forEach((w,i)=>{w.mcgOwnTax=[500,500,0,448,0,0][i];w.mcgTaxBatch=true;});
 if(!p.mcgRepairDec21&&Math.abs(Number(p.owed))===1468)p.owed=Math.sign(p.owed)*20;
 p.mcgRepairDec21=true;p.mcgRepairDec23=true;p.mcgRepairDec24=true;save();
}
function payConfirm(st) {                        // «ПОЛУЧИЛ ✅»: смены оплачены, остаток → долг компании, чужие → переводы
  const sel = unpaidRows().filter(w => st.sel.includes(w.id)); let extra = "";
  sel.forEach(w => { w.paid_on = today(); });
  if (st.net != null && st.place) {
    const p = getPlace(st.place);
    let ownTax=0;
    if(isMCG(p)&&sel.length){
      ownTax=Math.max(0,Math.round((sel.reduce((n,w)=>n+due(w),0)-st.net)*100)/100);
      const cuts=mcgAutoCuts(sel,ownTax);
      if(cuts){sel.forEach(w=>{w.mcgOwnTax=cuts.get(w.id);w.mcgTaxBatch=true;});extra+="ТВОИ 3%: "+fmtRub(ownTax)+" · распределено по сменам\n";}else ownTax=0;
    }
    const left = Math.round((st.net - sel.reduce((s, w) => s + due(w), 0)+ownTax) * 100) / 100;
    if (left) { p.owed = Math.round(((p.owed || 0) + left) * 100) / 100; extra += `ОСТАТОК ${fmtN(left)}₽ → ${owedLine(p) || ""}\n`; }
  }
  (st.others || []).forEach(o => {
    T("transfers").push({id: nextId("transfers"), name: o[0], amount: o[1], note: o[2], day: today(), done: 0});
    extra += `ПЕРЕВЕДИ: ${o[0].toUpperCase()} ${fmtN(o[1])}₽\n`;
  });
  save(); return extra;
}

// ---------------------------------------------------------------- траты
function parseSpendInput(text, base) {
  let t = String(text || "").trim(), day = base || today();
  const m = t.match(/^(\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?|вчера|позавчера|сегодня)\s+(.+)$/i);
  if (m) { day = parseDateText(m[1].replace("/", ".")); t = m[2]; }
  const amt = parseSum(t);
  if (!day || amt == null || day > today() || daysBetween(day, today()) > 800) return null;
  return [day, amt, t];
}
function addSpendText(text, day, cat) {          // «400+500» хранится слагаемыми
  const sp = parseSpendInput(text, day); if (!sp) return null;
  const terms = /\d\s*\+\s*\d/.test(sp[2]) ? sp[2].split("+").map(parseSum) : null;
  const put = a => T("spend_log").push({id: nextId("spend_log"), day: sp[0], amount: a, note: null, cat: cat || null});
  if (terms && terms.length > 1 && !terms.includes(null) && Math.abs(terms.reduce((s, x) => s + x, 0) - sp[1]) < 0.01) terms.forEach(put);
  else put(sp[1]);
  save(); return sp;
}
const spendCount = day => T("spend_log").filter(r => r.day === day).length;
const spendSum = day => T("spend_log").filter(r => r.day === day).reduce((s, r) => s + (r.amount || 0), 0);
const daySpends = day => T("spend_log").filter(r => r.day === day && r.amount > 0);
function spendSumline(items) {                   // 🍱400+500=900₽
  const tot = items.reduce((s, r) => s + r.amount, 0);
  if (items.length > 1) {
    let prev = null;
    return items.map(r => { const s = (r.cat !== prev ? (CAT_ICON[r.cat] || "") : "") + gnum(r.amount); prev = r.cat; return s; }).join("+") + `=${fmtN(tot)}₽`;
  }
  return (CAT_ICON[items[0].cat] || "") + fmtN(tot) + "₽";
}

// ================================================================== ИНТЕРФЕЙС
let _acts = [], wv = {v: "main"};
const WEXT = {};                                  // экраны из других файлов (долги и т. д.)
const B = (label, fn, cls) => `<button class="${cls || "btn"}" data-a="${_acts.push(fn) - 1}">${label}</button>`;
function W(html) {
  const prev=document.querySelector(".work-pay-wrap[data-report],.work-year-wrap[data-report]");
  const prior=prev?{key:prev.dataset.report,left:prev.scrollLeft,top:document.getElementById("body")?.scrollTop||0}:null;
  const analysisScroll=new Map(Array.from(document.querySelectorAll("[data-analysis]"),el=>[el.dataset.analysis,el.scrollLeft]));
  shell(html);
  const next=document.querySelector(".work-pay-wrap[data-report],.work-year-wrap[data-report]");
  if(prior&&next?.dataset.report===prior.key){next.scrollLeft=prior.left;const body=document.getElementById("body");if(body)body.scrollTop=prior.top;document.querySelectorAll("[data-analysis]").forEach(el=>{if(analysisScroll.has(el.dataset.analysis))el.scrollLeft=analysisScroll.get(el.dataset.analysis);});}
  document.querySelectorAll("[data-a]").forEach(b => b.onclick = () => _acts[+b.dataset.a]());
}
const wgo = (v, o) => { wv = Object.assign({v}, o || {}); renderWork(); };
const refresh = () => { if (screen === "work") renderWork(); };

function sheetOf(build) {                        // build(B) → html; кнопки B(...) привязываются к листу
  const w = document.createElement("div"); w.className = "sheet"; document.body.appendChild(w);
  w.onclick = e => { if (e.target === w) w.remove(); };
  const acts = [], b = (label, fn, cls) => `<button class="${cls || ""}" data-s="${acts.push(fn) - 1}">${label}</button>`;
  w.innerHTML = "<div>" + build(b) + "</div>";
  w.querySelectorAll("[data-s]").forEach(x => x.onclick = () => acts[+x.dataset.s]());
  w.close = () => w.remove();
  return w;
}
function askText(title, ok, o) {                 // поле ввода: ok(text) → true закрыть, false оставить
  o = o || {};
  const w = sheetOf(b => `<div class="stt">${esc(title)}</div>${o.ml ? `<textarea class="ai" rows="5" placeholder="${esc(o.ph || "")}">${esc(o.val || "")}</textarea>` : `<input class="ai" placeholder="${esc(o.ph || "")}" value="${esc(o.val || "")}">`}
    <div class="acts">${(o.extra || []).map(x => b(x[0], () => { w.close(); x[1](); })).join("")}${b("✕", () => w.close())}${b("✅", () => go_())}</div>`);
  const inp = w.querySelector(".ai"), go_ = () => { const r = ok(inp.value); if (r !== false) w.close(); };
  try { inp.focus(); } catch (e) {}
  return w;
}
function choose(title, items, back) {            // items: [[label, fn]]
  sheetOf(b => `<div class="stt">${esc(title)}</div>` + items.map(x => b(x[0], () => { x[1](); }, "btn")).join(""));
}
function toast(text) { const w = sheetOf(b => `<div class="stt">${esc(text)}</div>` + b("✅", () => {}, "btn")); w.onclick = () => w.remove(); return w; }

// ---------------------------------------------------------------- цепочка заполнения смены
function shiftChain(wid) {
  const w = workRow(wid); if (!w) return;
  const st = workStage(w), p = wplace(w);
  if (st === "done" || (st !== "hours" && !shiftOver(w))) {   // смена ещё идёт или впереди: бонусы спрошу, когда закончится
    if (st !== "done" && w.day >= today()) { const a = wakeAlarm(w.day, w.t_from); if (a) alarmSheet(w, a); }
    return refresh();
  }
  const extra = [];
  if (st === "hours") extra.push(["❌ НЕ РАБОТАЛ", () => { S.db.work_days = T("work_days").filter(x => x.id !== wid); save(); refresh(); }]);
  if (st === "tips") extra.push(["НЕТ", () => { w.tips = 0; save(); shiftChain(wid); }]);
  askText(workPrompt(w), t => {
    const r = applyWorkText(w, t);
    if (r == null) { toast("НЕ ПОНЯЛ. ПОПРОБУЙ ЕЩЁ РАЗ"); return false; }
    setTimeout(() => shiftChain(wid), 30); return true;
  }, {extra});
}
function alarmSheet(w, txt) {
  if (kvGet("alarm:" + w.id) === "2") return;
  kvPut("alarm:" + w.id, "1");
  sheetOf(b => `<div class="stt">${esc(txt)}</div><div class="acts">${b("✅", () => { kvPut("alarm:" + w.id, "2"); document.querySelector(".sheet:last-of-type").remove(); })}</div>`);
}
function pickPlace(cb, withNew) {
  const ps = places();
  withNew = true;
  choose("ГДЕ РАБОТАЛ / БУДЕШЬ РАБОТАТЬ?", ps.map(p => [isHourly(p) ? placeLabel(p) : p.name, () => { closeTop(); cb(p.id); }])
    .concat(withNew ? [["➕ КОМПАНИЯ", () => { closeTop(); askText("КАК НАЗЫВАЕТСЯ КОМПАНИЯ?", t => {
      const n = t.trim().slice(0, 30); if (!n) return false;
      const r = parsePlace(n); cb(r ? savePlace(r[0], r[1], r[2]) : savePlace(n, 0, "shift"));
    }); }]] : []));
}
function closeTop() { const s = document.querySelectorAll(".sheet"); if (s.length) s[s.length - 1].remove(); }
function startShift(day, pid) {                  // описание → (ставка за смену) → время → сумма → бонусы
  const wid = planWork(day, pid), w = workRow(wid), p = wplace(w);
  askText(`${ddmm(day)} · ${p.name.toUpperCase()}\nОПИСАНИЕ СМЕНЫ?`, t => {
    if (!t.trim()) return false;
    w.note = t.trim().slice(0, 300); save();
    if (isMCG(p)) { setTimeout(() => shiftChain(wid), 30); return true; }
    setTimeout(() => askText(`СТАВКА ЗА ЭТУ СМЕНУ? НАПИШИ СУММУ`, s => {
      const a = parseSum(s);
      if (a == null) { toast("НЕ ПОНЯЛ. НАПИШИ СУММУ"); return false; }
      w.earned = a; w.manualEarn = true; w.rateUnit = "shift"; w.rateValue = a; save(); setTimeout(() => shiftChain(wid), 30); return true;
    }), 30);
    return true;
  });
}
function tomorrowShift() { pickPlace(pid => startShift(addDays(today(), 1), pid), false); }
function addShiftOnDate() {
  pickPlace(pid => askText("КАКАЯ ДАТА? ПРИМЕР: 05.11 ИЛИ ВЧЕРА ИЛИ ЗАВТРА", t => {
    const d = parseDateText(t); if (!d) { toast("НЕ ПОНЯЛ ДАТУ"); return false; }
    setTimeout(() => startShift(d, pid), 30); return true;
  }), true);
}

// ---------------------------------------------------------------- «еду домой?»: 21:30, 00:00 и каждый час до 07:00
function workTick() {
  const nowT = Date.now(); if (nowT - (workTick.t || 0) < 15000) return; workTick.t = nowT;
  if (document.hidden || document.querySelector(".sheet") || screen === "run" || screen === "train") return;
  workPlanSyncAll();
  const n = new Date();
  for (const w of T("work_days")) {
    if (!w.t_from || w.day < today()) continue;                             // будильник за 2 ч до старта
    if (!kvGet("alarm:" + w.id)) { const a = wakeAlarm(w.day, w.t_from); kvPut("alarm:" + w.id, "1"); if (a) { alarmSheet(w, a); return; } }
  }
}
function endAsk(w) {
  sheetOf(b => `<div class="stt">🤵‍♂️ ${esc(wplace(w).name.toUpperCase())}${w.t_from ? " · С " + w.t_from : ""}\nРАБОТАЮ ЕЩЁ? ЕДУ ДОМОЙ?</div>
    <div class="acts">${b("🏠 ДОМОЙ", () => { closeTop(); goHome(w); })}${b("⏳ ЕЩЁ", closeTop)}${b("✏️", () => { closeTop(); editEnd(w); })}</div>`);
}
function goHome(w) {
  const n = new Date();
  if (!w.t_from) return editStartEnd(w);
  const r = setShiftEnd(w, pad(n.getHours()) + ":" + pad(Math.floor(n.getMinutes() / 5) * 5));
  if (!r) return;
  save(); const t = toast(`ДОМОЙ В ${r[1]} · ${w.t_from}–${r[1]} = ${gnum(r[2])} Ч${isHourly(wplace(w)) ? " = " + fmtRub(w.earned) : ""}`);
  setTimeout(() => { t.remove(); shiftChain(w.id); }, 1500);
}
function editEnd(w) {
  askText("ВО СКОЛЬКО ЗАКОНЧИЛ? ПРИМЕР: 1:30", t => {
    if (!w.t_from) return editStartEnd(w), true;
    const r = setShiftEnd(w, (parseStart(t) || ""));
    if (!r) { toast("НЕ ПОНЯЛ. НАПИШИ, НАПРИМЕР, 1:00"); return false; }
    save(); setTimeout(() => shiftChain(w.id), 30); return true;
  });
}
function editStartEnd(w) {
  askText("ВО СКОЛЬКО НАЧАЛ И ДО СКОЛЬКИ? (7:00 - 3:00)", t => {
    const rg = parseRange(t); if (!rg) { toast("НЕ ПОНЯЛ"); return false; }
    w.t_from = rg[0]; w.t_to = rg[1]; w.hours = ceilH(rg[2]); calcEarn(w);
    kvPut("endok:" + w.id, "1"); setTimeout(() => shiftChain(w.id), 30); return true;
  });
}

// ---------------------------------------------------------------- экраны
function renderWork() {
  _acts = []; workPlanSyncAll();
  ({main: wMain, schedule: wSchedule, scheduleDay: wScheduleDay, shifts: wShifts, shift: wShift, pay: wPay, spend: wSpend, sday: wSday, rep: wRep, year: wYear, rmenu: wRmenu, ...WEXT}[wv.v] || wMain)();
}
function wMain() {
  mcgRepairDec21();
  const ym = today().slice(0, 7), unp = unpaidRows(), pend = pendingTransfers(), fill = workPending();
  let h = `<div class="pre">${esc("💼 "+MON[+ym.slice(5,7)-1]+" "+ym.slice(0,4))}</div>`;
  h += paymentDetails(ym); h += B('MCG · распределить 3% налога',()=>mcgTaxAllocate(ym));
  h += `<div class="work-main-menu">${B("💰", payStart)}${B("📝", () => wgo("shifts"))}${B("📊", () => wgo("rmenu"))}${B("⚙️",()=>choose("КОМПАНИЯ",places().map(p=>[placeLabel(p),()=>{closeTop();editCompanyRate(p);}])))}${B("🗓", () => wgo("schedule", {ym: today().slice(0, 7)}))}</div>`;
  if (fill.length) h += B(`✍ ДОЗАПОЛНИТЬ: ${fill.length}`, () => shiftChain(fill[0].id));
  if (pend.length) {
    h += `<div class="sec">ПЕРЕВЕДИ</div>`;
    pend.forEach(t => h += B(`✅ ПЕРЕВЁЛ ${esc(t.name.slice(0, 14))} ${fmtN(t.amount)}₽${t.note ? " · " + esc(t.note) : ""}`, () => { t.done = 1; save(); renderWork(); }));
  }
  W(h); bindPaymentDetails();
}

// Предварительные записи существуют только в графике, без создания смен и событий календаря.
const tentativeRows = () => T("work_tentative");
function scheduleMonth(ym, delta) {
  const d = new Date(+ym.slice(0,4), +ym.slice(5,7)-1+delta, 1);
  return d.getFullYear() + "-" + pad(d.getMonth()+1);
}
function scheduleAdd(day) {
  const ps = places();
  choose("ПРЕДВАРИТЕЛЬНЫЙ ПРОЕКТ · " + ddmm(day),
    ps.map(p => [p.name, () => { closeTop(); scheduleAddNote(day, p.name); }])
    .concat([["➕ ДРУГОЙ ПРОЕКТ", () => { closeTop(); askText("НАЗВАНИЕ ПРОЕКТА", name => {
      if (!name.trim()) return false;
      scheduleAddNote(day, name.trim().slice(0,80)); return true;
    }); }]]));
}
function scheduleAddNote(day, name) {
  askText("КОММЕНТАРИЙ / ВРЕМЯ (МОЖНО ОСТАВИТЬ ПУСТЫМ)", note => {
    tentativeRows().push({id: nextId("work_tentative"), day, name, note: note.trim().slice(0,200)});
    save(); wgo("schedule", {ym: day.slice(0,7)}); return true;
  });
}
function wSchedule() {
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(wv.ym || "") ? wv.ym : today().slice(0,7);
  const first = new Date(+ym.slice(0,4), +ym.slice(5,7)-1, 1);
  const count = new Date(first.getFullYear(), first.getMonth()+1, 0).getDate();
  const weekdays = ["ПН","ВТ","СР","ЧТ","ПТ","СБ","ВС"];
  const offset = (first.getDay()+6)%7;
  let grid = '<div class="work-schedule-grid">' + weekdays.map(x=>'<div class="work-schedule-head">'+x+'</div>').join('');
  for (let i=0;i<offset;i++) grid += '<div></div>';
  for (let n=1;n<=count;n++) {
    const day = ym + "-" + pad(n);
    const booked = T("work_days").filter(w=>w.day===day);
    const tentative = tentativeRows().filter(w=>w.day===day);
    const title = booked.map(w=>({company:'✓ '+wplace(w).name,note:w.note})).concat(tentative.map(w=>({company:'◌ '+w.name,note:w.note})));
    const state = booked.length ? " booked" : tentative.length ? " tentative" : day < today() ? " off" : "";
    grid += '<button class="work-schedule-day'+state+'" data-a="' + (_acts.push(()=>wgo("scheduleDay",{ym,day})) - 1) + '"><strong>'+n+'</strong>'+title.map(x=>'<small>'+esc(x.company)+'</small>'+(x.note?'<small class="work-schedule-note">'+esc(x.note)+'</small>':'')).join('')+'</button>';
  }
  grid += '</div>';
  W('<div class="title">🗓 ГРАФИК РАБОТЫ</div><div class="r2">'+
    B("◀",()=>wgo("schedule",{ym:scheduleMonth(ym,-1)}))+
    B(ym,()=>askText("МЕСЯЦ И ГОД: ГГГГ-ММ",v=>{
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.trim())) {toast("ФОРМАТ ГГГГ-ММ");return false;}
      wgo("schedule",{ym:v.trim()});return true;
    }))+
    B("▶",()=>wgo("schedule",{ym:scheduleMonth(ym,1)}))+
    '</div><div class="dim">✓ ПОДТВЕРЖДЕНО · ◌ ПРЕДВАРИТЕЛЬНО</div>'+grid+
    B("⬅",()=>wgo("main")));
}
function wScheduleDay() {
  const day=wv.day, ym=wv.ym, booked=T("work_days").filter(w=>w.day===day);
  const tentative=tentativeRows().filter(w=>w.day===day);
  let h='<div class="title">'+esc(day)+'</div><div class="sec">ПОДТВЕРЖДЁННЫЕ СМЕНЫ</div>';
  h+=booked.map(w=>B("✓ "+esc(w.bonusOnly?"ShopBot":wplace(w).name),()=>wgo("shift",{id:w.id}))).join('')||'<div class="dim">НЕТ</div>';
  h+='<div class="sec">ПРЕДВАРИТЕЛЬНО</div>';
  h+=tentative.map(w=>B("◌ "+esc(w.name)+(w.note?" · "+esc(w.note):""),()=>{
    sheetOf(b=>'<div class="stt">'+esc(w.name)+'</div>'+
      b("✏️ ИЗМЕНИТЬ",()=>{closeTop();askText("ПРОЕКТ",v=>{
        if(!v.trim())return false;w.name=v.trim().slice(0,80);save();wgo("scheduleDay",{ym,day});return true;
      },{val:w.name});},"btn")+
      b("🗑 УДАЛИТЬ",()=>{if(!confirm("УДАЛИТЬ ПРЕДВАРИТЕЛЬНУЮ ЗАПИСЬ?"))return;
        S.db.work_tentative=tentativeRows().filter(x=>x.id!==w.id);save();closeTop();wgo("scheduleDay",{ym,day});},"btn"));
  })).join('')||'<div class="dim">НЕТ</div>';
  W(h+B("➕ ПРЕДВАРИТЕЛЬНО",()=>scheduleAdd(day))+B("⬅",()=>wgo("schedule",{ym})));
}

function wShifts() {
  const rows = T("work_days").filter(w => !w.paid_on).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 30);
  W(`<div class="title">СМЕНЫ</div>` + (rows.map(w => B(`${ddmm(w.day)} ${esc(wplace(w).name.slice(0, 12))} ${w.hours == null ? "?" : gnum(w.hours) + "Ч"}${w.earned == null ? "" : " " + fmtRub(w.earned)}`, () => wgo("shift", {id: w.id}))).join("") || `<div class="dim">ПУСТО</div>`) + B("⬅", () => wgo("main")));
}
function wShift() {
  const w = workRow(wv.id); if (!w) return wgo("shifts");
  const p = wplace(w), si = T("shop_inc").filter(r => r.day === w.day).reduce((s, r) => s + (r.amount || 0), 0);
  const L = [`${ddmm(w.day)} · ${p.name}${w.note ? " — " + w.note : ""}`, `${w.hours == null ? "?" : gnum(w.hours)} Ч${w.t_from ? ` · ${w.t_from}–${w.t_to || "?"}` : ""}`,
    `СТАВКА: ${w.earned == null ? "НЕТ" : fmtRub(w.earned)}`, `🫴🏻 БОНУСЫ: ${w.tips == null ? "НЕТ" : fmtRub(w.tips)}${si ? ` + 🛒 SHOP BOT ${fmtRub(si)}` : ""}`];
  if (w.exp) L.push(`➖ НА РАБОТЕ: ${fmtRub(w.exp)}`);
  if (w.paid_on) L.push(`СТАВКА ПОЛУЧЕНА: ${ddmm(w.paid_on)}`);
  const re = () => renderWork();
  const sumAsk = (title, cur, set) => askText(`${title} ${ddmm(w.day)}\nНОВАЯ СУММА (1500 ИЛИ 500+1000) ИЛИ +300, ЧТОБЫ ПРИБАВИТЬ`, t => {
    const add = t.trim().startsWith("+"), a = parseSum(add ? t.trim().slice(1) : t); if (a == null) { toast("НЕ ПОНЯЛ"); return false; }
    set(add ? (cur || 0) + a : a); save(); re(); return true; });
  W(`<div class="pre">${esc(L.join("\n"))}</div><div class="r2 ic">
    ${B("🫴🏻", () => sumAsk("🫴🏻 БОНУСЫ, ЧАЕВЫЕ, МОНЕТЫ (КРОМЕ SHOP BOT)", w.tips, v => w.tips = v))}
    ${B("➖", () => sumAsk("➖ РАСХОДЫ НА РАБОТЕ (ПРИДУТ С ЗП)", w.exp, v => w.exp = v || null))}
    ${B("✏️", () => shiftEdit(w))}
    ${B("🗑️", () => { if (confirm("УДАЛИТЬ СМЕНУ?")) { S.db.work_days = T("work_days").filter(x => x.id !== w.id); save(); workPlanSyncAll(); wgo("shifts"); } })}
    ${B("⬅", () => wgo("shifts"))}</div>`);
}
function editCompanyRate(p) {
  choose("СТАВКА · "+p.name,[["₽/ЧАС",()=>{closeTop();setCompanyRate(p,"hour");}],["₽/СМЕНА",()=>{closeTop();setCompanyRate(p,"shift");}]]);
}
function setCompanyRate(p,unit){askText("СТАВКА "+(unit==="hour"?"₽/ЧАС":"₽/СМЕНА"),t=>{const n=Number(t.trim().replace(",", "."));if(!t.trim()||!Number.isFinite(n)||n<=0)return false;for(const w of T("work_days"))if(w.place_id===p.id&&w.earned!=null&&w.day<today())w.manualEarn=true;p.rate=n;p.unit=unit;save();renderWork();return true;},{val:String(p.rate||"")});}
function shiftEdit(w) {                            // ✏️ место, описание, часы (часы двигают конец смены в 📅)
  const p = wplace(w);
  sheetOf(b => `<div class="stt">✏️ ${ddmm(w.day)}</div>` +
    b(`🏢 ${esc(p.name)}`, () => { closeTop(); pickPlace(pid => { w.place_id = pid; calcEarn(w); save(); renderWork(); }, true); }, "btn") +
    b(`💰 СУММА СМЕНЫ: ${w.earned==null?"НЕТ":fmtRub(w.earned)}`,()=>{closeTop();askText("СУММА ЗА ЭТУ СМЕНУ",t=>{const n=parseSum(t);if(n==null||n<0)return false;w.earned=n;w.manualEarn=true;save();renderWork();return true;},{val:String(w.earned??"")});},"btn") +
    b(`⚙️ СТАВКА КОМПАНИИ: ${esc(placeLabel(p))}`,()=>{closeTop();editCompanyRate(p);},"btn") +
    b(`📝 ${esc(w.note || "ОПИСАНИЕ")}`, () => { closeTop(); askText("ОПИСАНИЕ СМЕНЫ (НАПРИМЕР: РЖД)", t => { w.note = t.trim().slice(0, 300) || null; save(); renderWork(); return true; }, {val: w.note || ""}); }, "btn") +
    b(`⏱ ${w.hours == null ? "?" : gnum(w.hours)} Ч`, () => { closeTop(); askText("СКОЛЬКО ЧАСОВ?", t => {
      const h = parseHours(t); if (h == null) { toast("НЕ ПОНЯЛ"); return false; }
      w.hours = ceilH(h); if (w.t_from) w.t_to = m2hm((hm2m(w.t_from) + w.hours * 60) % 1440); calcEarn(w); save(); renderWork(); return true; }, {val: w.hours == null ? "" : gnum(w.hours)}); }, "btn") +
    `<div class="acts">${b("⬅", closeTop)}</div>`);
}
// ---- ЗП
function payStart() {
  const yy = today().slice(0, 4), yr = unpaidRows().filter(r => r.day.slice(0, 4) === yy);
  choose(`ОТ КОГО ПРИШЛА ЗП?\n${yy} ГОД: ${fmtRub(yr.reduce((s, r) => s + due(r), 0))} (${yr.length} СМ.)`,
    [["ВСЕ МЕСТА", () => { closeTop(); payBegin({place: null, sel: [], others: []}); }]].concat(places().map(p => [placeLabel(p), () => {
      closeTop();
      askText(`💰 ${p.name.toUpperCase()} · СКОЛЬКО ПРИШЛО?${taxRate(p.id) ? ` (БЕЗ ВЫЧЕТА НАЛОГА ${Math.round(TAX_RATE * 100)}%)` : ""}`, t => {
        const a = parseSum(t.replace(/[₽р]/g, "")); if (!a) { toast("НЕ ПОНЯЛ. НАПИШИ СУММУ, НАПРИМЕР 82450"); return false; }
        const st = {place: p.id, sel: [], gross_all: a, others: []}; payFinalize(st);
        setTimeout(() => unpaidRows(p.id).length ? otherQ(st) : toast("НЕТ СМЕН БЕЗ ВЫПЛАТЫ"), 30); return true;
      });
    }])));
}
function otherQ(st) {
  const L = st.others.length ? "ЕЩЁ КТО-ТО? (ЧУЖИЕ: " + st.others.map(o => `${o[0].toUpperCase()} ${fmtN(o[1])}₽`).join(", ") + ")" : `ПРИШЛО ${fmtN(st.gross_all)}₽\nЕСТЬ ДЕНЬГИ ДРУГОГО ЧЕЛОВЕКА?`;
  sheetOf(b => `<div class="stt">${esc(L)}</div><div class="acts">${b("✅ ДА", () => { closeTop(); otherAdd(st); })}${b("❌ НЕТ", () => { closeTop(); payFinalize(st); payBegin(st); })}</div><div style="margin-top:10px">${b("📅 ЗНАЮ, ПО КАКОЕ ЧИСЛО", () => { closeTop(); payThrough(st); })}</div>`);
}
function payThrough(st) {
  const rows=unpaidRows(st.place).filter(w=>w.day<=today());
  const dates=[...new Set(rows.map(w=>w.day))].reverse();
  if(!dates.length)return toast("НЕТ СМЕН");
  choose("ПО КАКОЕ ЧИСЛО ВКЛЮЧИТЕЛЬНО?",dates.map(day=>[ddmm(day)+"."+day.slice(0,4)+" · "+fmtRub(rows.filter(w=>w.day<=day).reduce((n,w)=>n+due(w),0)),()=>{
    closeTop();
    st.sel=rows.filter(w=>w.day<=day).map(w=>w.id);
    payFinalize(st);
    const own=rows.filter(w=>st.sel.includes(w.id)).reduce((n,w)=>n+due(w),0);
    const diff=Math.round((st.net-own)*100)/100;
    if(diff<=0){payBegin(st);return;}
    choose("МОИ: "+fmtRub(own)+"\nРАЗНИЦА: "+fmtRub(diff)+"\nЭТО ЧУЖИЕ ДЕНЬГИ?",[
      ["ДА, УКАЗАТЬ ИМЯ",()=>{closeTop();askText("ИМЯ ЧЕЛОВЕКА?",n=>{
        if(!n.trim())return false;
        st.others.push([n.trim().slice(0,40),diff,"Расчёт по "+day]);
        payFinalize(st);setTimeout(()=>payBegin(st),30);return true;
      });}],
      ["НЕТ / НЕ УВЕРЕН",()=>{closeTop();otherQ(st);}]
    ]);
  }]));
}
function otherAdd(st) {
  askText("ИМЯ ЧЕЛОВЕКА?", n => {
    if (!n.trim()) return false;
    setTimeout(() => askText(`${n.trim().toUpperCase()} · СКОЛЬКО?`, s => {
      const a = parseSum(s.replace(/[₽р]/g, "")); if (!a) { toast("НЕ ПОНЯЛ. НАПРИМЕР 5000"); return false; }
      setTimeout(() => askText("КАК БЫЛО? ЗА ЧТО / КАК ПРИШЛО. «-» = ПРОПУСТИТЬ", c => {
        st.others.push([n.trim().slice(0, 40), a, c.trim() === "-" ? "" : c.trim().slice(0, 80)]); payFinalize(st);
        setTimeout(() => otherQ(st), 30); return true;
      }), 30); return true;
    }), 30); return true;
  });
}
function payBegin(st) {
  tab = "work"; screen = "work";
  if (!unpaidRows(st.place).length) { render(); return toast("НЕТ СМЕН С СУММОЙ, ЗА КОТОРЫЕ ЖДЁМ ВЫПЛАТУ"); }
  wv = {v: "pay", st}; render();
}
function wPay() {
  const st = wv.st, p = st.place ? getPlace(st.place) : null, unp = unpaidRows(st.place), sel = unp.filter(w => st.sel.includes(w.id));
  let money = "";
  if (st.net != null) {
    const ownTax=isMCG(p)?Math.max(0,Math.round((sel.reduce((n,w)=>n+due(w),0)-st.net)*100)/100):0;
    const left = st.net - sel.reduce((s, w) => s + due(w), 0)+ownTax;
    money = (st.tax ? `ПРИШЛО ${fmtN(st.gross)} − НАЛОГ ${Math.round(st.tr * 100)}% ${fmtN(st.tax)} = ${fmtN(st.after_tax)}₽\n` : `ПРИШЛО ${fmtN(st.gross)}₽ (БЕЗ НАЛОГА)\n`) +
      st.others.map(o => `− ЧУЖИЕ · ${o[0].toUpperCase()}: ${fmtN(o[1])}₽\n`).join("") + (st.others.length ? `= МОИ: ${fmtN(st.net)}₽\n` : "") + (ownTax?`ТВОИ 3%: ${fmtRub(ownTax)} · будут распределены по сменам\n`:"")+`ОСТАТОК: ${fmtN(left)}₽\n`;
  }
  const ols = places().filter(x => (x.owed || 0) && (!p || x.id === p.id)).map(owedLine).join("\n");
  const head = `💰 ЗП · ${p ? p.name.toUpperCase() : "ВСЕ МЕСТА"}\n${money}НЕ ПОЛУЧЕНО: ${fmtRub(unp.reduce((s, w) => s + due(w), 0))} (${unp.length} СМ.)\n${ols ? ols + "\n" : ""}ОТМЕТЬ СМЕНЫ, ЗА КОТОРЫЕ ПРИШЛИ ДЕНЬГИ (ПОСЛЕДНИЕ 30)\nВЫБРАНО: ${fmtRub(sel.reduce((s, w) => s + due(w), 0))} (${sel.length} СМ.)`;
  const tog = id => { const i = st.sel.indexOf(id); if (i < 0) st.sel.push(id); else st.sel.splice(i, 1); renderWork(); };
  const years = {}; unp.forEach(w => (years[w.day.slice(0, 4)] = years[w.day.slice(0, 4)] || []).push(w.id));
  W(`<div class="pre">${esc(head)}</div><div class="chk">` + unp.slice(-30).map(w => B(`${st.sel.includes(w.id) ? "☑" : "☐"} ${ddmm(w.day)} ${fmtRub(due(w))}`, () => tog(w.id), "btn sm")).join("") + `</div>` +
    `<div class="r2">` + Object.keys(years).sort().map(y => B(`${years[y].every(i => st.sel.includes(i)) ? "☑" : "☐"} ${y} (${years[y].length})`, () => {
      const all = years[y].every(i => st.sel.includes(i)); st.sel = st.sel.filter(i => !years[y].includes(i)); if (!all) st.sel = st.sel.concat(years[y]); renderWork(); })).join("") + `</div>` +
    `<div class="r2">${B("ВСЕ", () => { st.sel = unp.map(w => w.id); renderWork(); })}${B("ПОЛУЧИЛ ✅", () => { const ex = payConfirm(st); wgo("main"); if (ex) toast("ЗП ОТМЕЧЕНА ✅\n" + ex.trim()); })}</div>` + B("⬅", () => wgo("main")));
}
// ---- траты
function spendAdd(day) {
  sheetOf(b => `<div class="stt">➖ ${ddmm(day)} · КАТЕГОРИЯ?</div><div class="cats">${SPEND_CATS.map(c => b(c[1], () => { closeTop(); spendAsk(day, c[0]); })).join("")}</div>`);
}
function spendAsk(day, cat) {
  askText(`${CAT_ICON[cat] || ""} ${ddmm(day)} · СКОЛЬКО? (0 = НЕ ТРАТИЛ)`, t => {
    if (!addSpendText(t, day, cat)) { toast("НЕ ПОНЯЛ. ПРИМЕР: 450 ИЛИ 300+150 ИЛИ 05.11 200"); return false; }
    if (screen === "work") setTimeout(renderWork, 30); return true;
  });
}
const spendCatName = c => ({e:"🍱 Питание",h:"🏠 Дом",s:"📱 Связь / техника",b:"💊 Здоровье",t:"🚇 Транспорт",w:"😍 Отношения",v:"🛍️ Покупки"})[c] || "Без категории";
function wSpendStats(){
  const ym=wv.ym||today().slice(0,7), annual=!!wv.annual, period=annual?ym.slice(0,4):ym;
  const rows=T("spend_log").filter(r=>String(r.day).startsWith(period)&&Number(r.amount)>0);
  const groups=new Map();for(const r of rows){const k=CAT_ICON[r.cat]?r.cat:"other";if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
  const total=rows.reduce((a,r)=>a+Number(r.amount),0);
  const opts={ym,annual};
  let h='<div class="title">📊 ТРАТЫ · '+esc(annual?period:MON[+ym.slice(5)-1]+" "+ym.slice(0,4))+'</div><div class="r2">'+B("◀",()=>wgo("spendstats",{ym:ymAdd(ym,annual?-12:-1),annual}))+B(annual?"МЕСЯЦ":"ГОД",()=>wgo("spendstats",{ym,annual:!annual}))+B("▶",()=>wgo("spendstats",{ym:ymAdd(ym,annual?12:1),annual}))+'</div><div class="title">'+fmtRub(total)+'</div>';
  if(wv.cat){const rr=(groups.get(wv.cat)||[]).slice().sort((a,b)=>b.day.localeCompare(a.day));h+='<div class="sec">'+esc(spendCatName(wv.cat))+'</div>'+(rr.map(r=>B(esc(ddmm(r.day)+" · "+fmtRub(Number(r.amount))+(r.note?" · "+r.note:""))+" · ✏️",()=>{const current=wv.cat;choose("КАТЕГОРИЯ · "+fmtRub(Number(r.amount)),SPEND_CATS.map(([cat])=>[spendCatName(cat),()=>{closeTop();r.cat=cat;save();wgo("spendstats",{...opts,cat:current});}]));})).join("")||'<div class="dim">НЕТ ОПЕРАЦИЙ</div>')+B("⬅",()=>wgo("spendstats",opts));}
  else {const g=[...groups].map(([cat,rr])=>({cat,sum:rr.reduce((a,r)=>a+Number(r.amount),0)})).sort((a,b)=>b.sum-a.sum);h+=g.map(x=>{const pct=total?100*x.sum/total:0;return B('<div style="display:flex;justify-content:space-between;gap:8px;font-size:15px"><span>'+esc(spendCatName(x.cat))+'</span><span>'+fmtRub(x.sum)+' · '+pct.toFixed(1)+'%</span></div><div style="height:5px;background:#444;border-radius:4px;margin-top:7px"><div style="height:5px;background:#59b879;border-radius:4px;width:'+pct+'%"></div></div>',()=>wgo("spendstats",{...opts,cat:x.cat}));}).join("")||'<div class="dim">НЕТ ЗАПИСАННЫХ ТРАТ</div>';h+=B("⬅",()=>wgo("spend"));}
  W(h);
}
WEXT.spendstats=wSpendStats;
function wSpend() {
  const costs = T("costs"), per = costs.reduce((s, c) => s + (c.per_day || 0), 0), L = [];
  if (per) L.push(`БАЗА = ${fmtN(per * 30)}/МЕС.`, "");
  L.push("➖ ТРАТЫ");
  for (let k = 13; k >= 0; k--) {
    const day = addDays(today(), -k), ev = daySpends(day);
    L.push(`${ddmm(day)}  ` + (ev.length ? spendSumline(ev) : spendCount(day) ? "0₽" : k === 0 ? "—" : "❓"));
  }
  W(`<div class="pre">${esc(L.join("\n"))}</div><div class="r2">${B("➕ " + ddmm(today()), () => spendAdd(today()))}${B("📅 ДРУГОЙ ДЕНЬ", () => choose("ЗА КАКОЙ ДЕНЬ ЗАПИСАТЬ?",
    [...Array(14).keys()].map(k => { const d = addDays(today(), -k); return [`${ddmm(d)} ${spendCount(d) ? "−" + fmtN(spendSum(d)) : "❓"}`, () => { closeTop(); spendAdd(d); }]; })))}</div>
    ${B("📊 ПО КАТЕГОРИЯМ", () => wgo("spendstats"))}${B("✏️ ПРАВКА", () => wgo("sday"))}`);
}
function wSday() {
  if (!wv.day) {
    const days = [...Array(14).keys()].map(k => addDays(today(), -k)).filter(spendCount);
    return W(`<div class="title">✏️ КАКОЙ ДЕНЬ ПРАВИМ?</div>` + (days.map(d => B(`${ddmm(d)} ${fmtN(spendSum(d))}`, () => wgo("sday", {day: d}))).join("") || `<div class="dim">ЗА 14 ДНЕЙ ТРАТ НЕТ</div>`) + B("⬅", () => wgo("spend")));
  }
  const ents = T("spend_log").filter(r => r.day === wv.day && r.amount > 0);
  W(`<div class="title">${ddmm(wv.day)} · ЖМИ ❌ ЧТОБЫ УДАЛИТЬ</div>` + (ents.map(r => B(`❌ ${CAT_ICON[r.cat] || ""}${gnum(r.amount)}`, () => { S.db.spend_log = T("spend_log").filter(x => x !== r); save(); wgo("sday", {day: wv.day}); })).join("") || `<div class="dim">ПУСТО</div>`) + B("⬅", () => wgo("sday")));
}
// ---- итоги
function wRmenu() {
  const yy = wv.yy || String(new Date().getFullYear()), cm = new Date(), top = +yy < cm.getFullYear() ? 12 : cm.getMonth() + 1;
  W(`<div class="title">📊 ИТОГ · ${yy}</div><div class="mon">` + [...Array(top).keys()].map(i => B(MON[i].slice(0, 3), () => wgo("rep", {ym: `${yy}-${pad(i + 1)}`}), "btn sm")).join("") + `</div>
    <div class="r2">${B("◀", () => wgo("rmenu", {yy: String(+yy - 1)}))}${B("🗓 ГОД " + yy, () => wgo("year", {yy}))}${+yy < cm.getFullYear() ? B("▶", () => wgo("rmenu", {yy: String(+yy + 1)})) : ""}</div>` + B("⬅", () => wgo("main")));
}
function paymentDetails(ym) {
  mcgRepairDec21();
  const rows=T("work_days").filter(w=>w.day.slice(0,7)===ym && (workedForMoney(w) || w.day>=today())).sort((a,b)=>a.day.localeCompare(b.day));
  const cutoff=new Date().getHours()>=23?today():addDays(today(),-1);
  for(let day=ym+"-01";day.slice(0,7)===ym;day=addDays(day,1)){
    if(!rows.some(w=>w.day===day)){const note=(S.workDayNotes||{})[day]||"";const rest=day<=cutoff||/^отдых(?:\s|[.,:;—-]|$)/i.test(note);rows.push({day,bonusOnly:true,rest,pending:!rest});}
  }
  rows.sort((a,b)=>a.day.localeCompare(b.day));
  paymentDetails.rows=rows;
  const total=paid=>fmtRub(rows.filter(w=>!w.bonusOnly&&workedForMoney(w)&&!!w.paid_on===paid).reduce((s,w)=>s+due(w),0));
  const money=v=>v==null?"—":esc(fmtRub(v));
  const desc=(w,i)=>'<td data-pay-edit="desc" data-pay-row="'+i+'"><div class="work-pay-desc">'+esc(w.bonusOnly?((S.workDayNotes||{})[w.day]||(w.rest?"Отдых":"—")):wplace(w).name+(w.note?" · "+w.note:""))+' ✏️</div></td>';
  const m=monthMoney(ym);
  const days=m.worked;
  const footer='<tr style="font-weight:bold"><td>Итого</td><td><div class="work-pay-summary"><span>👨‍🔧 '+days+'</span><span class="work-pay-rest">💤 '+m.chill+'</span><span>💰 Заработано</span><strong>'+money(m.income)+'</strong><span>➖ Расходы</span><strong>'+money(m.spend)+'</strong><span>🏦 Отложено</span><strong>'+money(m.net)+'</strong></div></td><td>'+money(m.e)+'</td><td>'+money(m.accrued)+'</td><td>'+money(m.t)+'</td><td>'+money(rows.reduce((a,w)=>a+Number(w.exp||0),0))+'</td><td>'+money(m.fact)+'</td></tr>';
  return '<div class="work-pay-wrap" data-report="month-'+esc(ym)+'"><table class="work-pay-table"><thead><tr><th>Дата</th><th>Компания / название</th><th>Ставка</th><th>G-AL</th><th>Бонус</th><th>Доп. траты</th><th>gal факт</th></tr></thead><tbody>'+rows.map((w,i)=>w.pending?'<tr style="background:#222;color:#aaa"><td>'+esc(ddmm(w.day))+'</td>'+desc(w,i)+'<td>—</td><td>'+money(jjAccrued(w.day))+'</td><td data-pay-edit="tips" data-pay-row="'+i+'">'+money(dayBonus(w.day))+' ✏️</td><td>—</td><td>'+money(jjFact(w.day))+'</td></tr>':w.rest?'<tr class="rest" style="background:#842b32;color:#fff"><td>'+esc(ddmm(w.day))+'</td>'+desc(w,i)+'<td>—</td><td>'+money(jjAccrued(w.day))+'</td><td data-pay-edit="tips" data-pay-row="'+i+'">'+money(dayBonus(w.day))+' ✏️</td><td>—</td><td>'+money(jjFact(w.day))+'</td></tr>':'<tr class="'+(w.paid_on?'paid':'waiting')+'"><td>'+esc(ddmm(w.day))+'</td>'+desc(w,i)+'<td>'+money(netEarn(w))+(mcgOwnTax(w)?'<small> (−'+money(mcgOwnTax(w))+')</small>':'')+'</td><td>'+money(jjAccrued(w.day))+'</td><td data-pay-edit="tips" data-pay-row="'+i+'">'+money(dayBonus(w.day))+' ✏️</td><td data-pay-edit="exp" data-pay-row="'+i+'">'+money(w.exp)+'</td><td>'+money(jjFact(w.day))+'</td></tr>').join('')+'</tbody><tfoot>'+footer+'</tfoot></table></div><div class="work-pay-totals">🟢 = '+esc(total(true))+'　🟠 '+esc(total(false))+'</div>';
}
function wRep() { W(`<div class="pre">${esc("💼 "+MON[+wv.ym.slice(5,7)-1]+" "+wv.ym.slice(0,4))}</div>${paymentDetails(wv.ym)}<div class="r2">${B("◀", () => wgo("rep", {ym: ymAdd(wv.ym, -1)}))}${B("▶", () => wgo("rep", {ym: ymAdd(wv.ym, 1)}))}${B("🗓 ГОД", () => wgo("year", {yy: wv.ym.slice(0, 4)}))}</div>` + B("⬅", () => wgo("rmenu"))); bindPaymentDetails(); }
function bindPaymentDetails() { document.querySelectorAll("[data-pay-edit]").forEach(el=>{el.style.cursor="pointer";el.onclick=()=>{const w=paymentDetails.rows[Number(el.dataset.payRow)], k=el.dataset.payEdit;if(!w)return;if(k==="desc"){const old=w.bonusOnly?((S.workDayNotes||{})[w.day]||(w.rest?"Отдых":"")):(w.note||"");askText("ОПИСАНИЕ "+ddmm(w.day)+" · сейчас: "+old+" · для очистки введи —",t=>{const note=t.trim()==="—"?"":t.trim();if(w.bonusOnly){S.workDayNotes=S.workDayNotes||{};if(note)S.workDayNotes[w.day]=note;else delete S.workDayNotes[w.day];}else{w.note=note;workPlanSync(w);}save();renderWork();return true;});return;}if(!["tips","exp"].includes(k))return;askText((k==="tips"?"РУЧНЫЕ БОНУСЫ / ЧАЕВЫЕ (без ShopBot), сейчас "+fmtRub(dayBonus(w.day)):"ДОП. ТРАТЫ")+" "+ddmm(w.day)+" · новая сумма или +300 / -300",t=>{if(k==="tips"){const raw=t.trim().replace(/\s/g,"").replace(",",".");if(!/^[+-]?\d+(\.\d+)?$/.test(raw))return false;const a=Number(raw);if(!Number.isFinite(a))return false;S.tipAdjust=S.tipAdjust||{};S.tipAdjust[w.day]=(Number(S.tipAdjust[w.day])||0)+(/^[+-]/.test(raw)?a:a-dayBonus(w.day));}else{if(w.bonusOnly)return false;const add=t.trim().startsWith("+"),a=parseSum(add?t.trim().slice(1):t);if(a==null)return false;w[k]=add?(w[k]||0)+a:a;}save();renderWork();return true;});};}); }
// Помесячная матрица: те же суммы, что в годовой таблице, за все доступные годы.
function yearAnalysisMonths(yy,elapsed) {
  const now=today(),current=now.slice(0,4),work=T("work_days").filter(workedForMoney),spend=T("spend_log");
  const accrued=T("shop_bonus"),fact=T("shop_inc"),tips=Object.keys(S.tipAdjust||{}),notes=Object.keys(S.workDayNotes||{});
  const dates=[...work.map(r=>r.day),...work.map(r=>r.paid_on),...spend.map(r=>r.day),...accrued.map(r=>r.day),...fact.map(r=>r.day),...tips,...notes];
  const years=[...new Set([yy,...dates.filter(d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d.slice(0,4)<=yy&&d<=now).map(d=>d.slice(0,4))])].sort().reverse();
  const recordedExpense=new Set(spend.map(r=>r.day?.slice(0,7)));
  const selected=new Map(elapsed.map(r=>[r.m,r]));
  return years.map(y=>{
    const inYear=d=>typeof d==="string"&&d.startsWith(y+"-");
    const hasWork=work.some(r=>inYear(r.day)||(y>="2027"&&inYear(r.paid_on)))||y===current;
    const hasBonus=work.some(r=>inYear(r.day)&&r.tips!=null)||tips.some(inYear)||(y>="2026"&&accrued.some(r=>inYear(r.day)))||hasWork;
    const months=Array.from({length:12},(_,i)=>{
      const m=i+1,ym=y+"-"+pad(m);
      if(ym>now.slice(0,7))return {m,future:true};
      const old=y===yy?selected.get(m):null;
      const x=old?null:monthMoney(ym);
      const wage=old?old.wage:y>="2027"?x.paid:x.e;
      const bonus=old?old.bonus:x.bonus;
      const expKnown=recordedExpense.has(ym);
      return {m,wage:hasWork?wage:null,bonus:hasBonus?bonus:null,
        spend:expKnown?(old?old.spend:x.spend):null,
        saved:expKnown&&(hasWork||hasBonus)?(old?old.saved:x.net):null,
        worked:hasWork?(old?old.worked:x.worked):null,chill:hasWork?(old?old.chill:x.chill):null};
    });
    return {year:y,months};
  });
}
function yearAnalysisHtml(yy,elapsed) {
  const years=yearAnalysisMonths(yy,elapsed);
  if(years.length<2)return '<div class="work-analysis"><h3>📊 Сравнение по месяцам</h3><div class="work-year-note">Нет данных за предыдущие годы.</div></div>';
  const n=v=>v==null?"—":fmtN(v);
  const defs=[["💰 Ставка","wage"],["🎁 Бонус","bonus"],["➖ Расход","spend"],["👨‍🔧 Работа / 💤 отдых","days"],["🏦 Отложено","saved"]];
  const value=(r,key)=>!r||r.future?null:key==="days"?(r.worked==null||r.chill==null?null:[r.worked,r.chill]):r[key];
  const show=(v,key)=>v==null?"—":key==="days"?n(v[0])+" / "+n(v[1]):n(v);
  const footer=(y,key)=>{
    const rows=y.months.filter(r=>!r.future),known=rows.map(r=>value(r,key)).filter(v=>v!=null);
    if(!known.length)return "—";
    const full=known.length===rows.length;
    const total=key==="days"?known.reduce((a,v)=>[a[0]+v[0],a[1]+v[1]],[0,0]):known.reduce((a,v)=>a+v,0);
    // Неполные расходы — сумма записанного; неполные накопления не считаем годовым итогом.
    const partial=!full?'<small>'+known.length+'/'+rows.length+' мес.</small>':"";
    return (full||key==="spend"?show(total,key):"—")+partial;
  };
  const curCls=y=>y.year===yy?' class="analysis-current-col"':"";
  const delta=(a,b,key)=>{
    if(key==="days"||a==null||b==null||b<=0)return "";
    const diff=a-b,p=diff/b*100;
    const label=(p>0?"+":p<0?"−":"")+String(Math.round(Math.abs(p)*10)/10).replace(".",",")+"%";
    const cls=diff===0?"analysis-neutral":(key==="spend"?diff<0:diff>0)?"good":"bad";
    return '<small class="'+cls+'">'+label+'</small>';
  };
  const now=today();
  const table=(title,key)=>{
    let html='<h4>'+title+'</h4><div class="work-analysis-wrap" data-analysis="'+esc(yy+"-"+key)+'"><table class="work-analysis-table"><thead><tr><th scope="col">🗓</th>'+years.map(y=>'<th scope="col"'+curCls(y)+'>'+esc(y.year)+'</th>').join("")+'</tr></thead><tbody>';
    for(let i=0;i<12;i++){
      html+='<tr><th scope="row">'+esc(MON[i].slice(0,3))+'</th>';
      for(let j=0;j<years.length;j++){
        const y=years[j],v=value(y.months[i],key);
        // Для незавершённого текущего месяца не сравниваем с полным прошлогодним.
        const monthEnd=addDays(ymAdd(yy+"-"+pad(i+1),1)+"-01",-1);
        const comparable=yy+"-"+pad(i+1)!==now.slice(0,7)||now===monthEnd;
        const change=j===0&&years[1]?.year===String(+yy-1)&&comparable?delta(v,value(years[1].months[i],key),key):"";
        html+='<td'+curCls(y)+'>'+show(v,key)+change+'</td>';
      }
      html+='</tr>';
    }
    html+='</tbody><tfoot><tr><th scope="row">Итого</th>'+years.map(y=>'<td>'+footer(y,key)+'</td>').join("")+'</tr></tfoot></table></div>';
    return html;
  };
  return '<div class="work-analysis"><h3>📊 Сравнение по месяцам</h3><div class="work-year-note">Рубли и дни. Процент под выбранным годом — изменение к тому же месяцу прошлого года. Таблицы можно прокручивать вправо.</div>'+defs.map(([label,key])=>table(label,key)).join("")+'<div class="work-year-note">Итого: выбранный текущий год — на сегодня, прежние годы — полностью. Тире — нет данных. В старых годах расходы могут быть неполными; годовой итог накоплений в этом случае не рассчитан. Работа / отдых — дни со сменами / без смен. До 2027 ставка по сменам, с 2027 по выплатам; G-AL отдельно учитывается с 2026.</div></div>';
}

function wYear() {
  const yy=String(wv.yy),target=200000,rows=[];
  for(let m=1;m<=12;m++){
    const ym=yy+"-"+pad(m);
    if(ym>today().slice(0,7)){rows.push({m,future:true});continue;}
    const x=monthMoney(ym);
    rows.push({m,wage:ym>="2027-01"?x.paid:x.e,bonus:x.bonus,spend:x.spend,saved:x.net,worked:x.worked,chill:x.chill,fact:x.fact});
  }
  const elapsed=rows.filter(r=>!r.future),known=elapsed.filter(r=>r.saved!=null);
  const sum=k=>elapsed.some(r=>r[k]==null)?null:elapsed.reduce((n,r)=>n+Number(r[k]||0),0);
  const saved=sum("saved"),fact=elapsed.some(r=>r.fact!=null)?elapsed.reduce((n,r)=>n+Number(r.fact||0),0):null;
  const cell=v=>'<td>'+(v==null?"—":fmtN(v))+'</td>';
  const delta=v=>v==null?"—":(v>=0?"+":"−")+fmtN(Math.abs(v));
  const deltaCell=v=>'<td class="year-delta '+(v==null?"":v>=0?"good":"bad")+'">'+delta(v)+'</td>';
  const heads=[["🗓","Месяц"],["💰","Ставка"],["🎁","Бонус: G-AL + Бонус"],["➖","Расход"],["💵","Отложено"],["±200k","Отклонение от 200 000 ₽"],["👨‍🔧","Рабочие дни"],["💤","Выходные дни"],["💸","gal факт"]];
  let html='<div class="pre">🗓 '+esc(yy)+' · ЦЕЛЬ 200 000 ₽ / МЕС</div><div class="work-year-wrap" data-report="year-'+esc(yy)+'"><table class="work-year-table"><thead><tr>'+heads.map(([h,label])=>'<th scope="col" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+h+'</th>').join("")+'</tr></thead><tbody>';
  for(const r of rows){
    html+='<tr><th scope="row">'+esc(MON[r.m-1].slice(0,3))+'</th>';
    html+=r.future?cell(null).repeat(8):cell(r.wage)+cell(r.bonus)+cell(r.spend)+cell(r.saved)+deltaCell(r.saved==null?null:r.saved-target)+cell(r.worked)+cell(r.chill)+cell(r.fact);
    html+='</tr>';
  }
  html+='</tbody><tfoot><tr><th scope="row">Итого</th>'+cell(sum("wage"))+cell(sum("bonus"))+cell(sum("spend"))+cell(saved)+deltaCell(saved==null||!elapsed.length?null:saved-target*elapsed.length)+cell(sum("worked"))+cell(sum("chill"))+cell(fact)+'</tr></tfoot></table></div>';
  html+='<div class="work-year-summary">🏦 Отложено: '+(saved==null?"—":fmtRub(saved))+'<br>Цель: '+known.filter(r=>r.saved>=target).length+' из '+elapsed.length+' мес.'+(known.length<elapsed.length?' · нет данных: '+(elapsed.length-known.length):'')+'</div>';
  const note=yy>="2027"?"💵 = полученная ставка + Бонус + gal факт − расход. 🎁 = G-AL + Бонус.":"💵 = ставка за смены + G-AL + Бонус − расход. 🎁 = G-AL + Бонус.";
  html+='<div class="work-year-note">'+esc(note+" 💸 = gal факт."+(yy==="2026"?" gal факт доступен с ноября.":""))+'</div>';
  html+=yearAnalysisHtml(yy,elapsed);
  W(html+B("⬅",()=>wgo("rmenu",{yy:wv.yy})));
}

// ---------------------------------------------------------------- смена в 📅 (оранжевая), календарь — главный по времени
// Смена = одно дело в плане (role "shift", по умолчанию 8 ч, может идти за полночь) + дорога 1 ч туда и 1 ч обратно.
// Правишь время в 📅 → часы и сумма в 🤵‍♂️ пересчитываются сами. Правишь в 🤵‍♂️ → двигается дело в 📅.
const shiftEv = w => T("plan").find(e => e.work === w.id && e.role === "shift");
const shiftTitle = w => wplace(w).name + (w.note ? " — " + w.note : "");
const evSig = e => [e.day, e.from, e.to].join("|");
const wSig = w => [w.day, w.t_from, w.t_to, w.hours, w.place_id, w.note].join("|");
function shiftEnd(w) {
  const e = shiftEv(w); if (!e) return null;
  return new Date(dObj(e.day).getTime() + e.to * 60000);
}
const shiftOver = w => { const t = shiftEnd(w); return t ? t <= new Date() : w.day < today(); };
function roadsSync(w, e) {
  S.db.plan = T("plan").filter(x => !(x.work === w.id && x.role === "road"));
  if (!e) return;
  const road = (from, title) => {
    let day = e.day; while (from < 0) { day = addDays(day, -1); from += 1440; } while (from >= 1440) { day = addDays(day, 1); from -= 1440; }
    T("plan").push({id: nextId("plan"), day, from, to: from + 60, title, color: PCOL[6], nopomo: true, work: w.id, role: "road", sph:"j"});
  };
  road(e.from - 60, "🚇 ЕДУ НА WORK"); road(e.to, "🚇 ЕДУ HOME");
}
function workPlanSync(w) {
  if(S.workDayNotes && Object.prototype.hasOwnProperty.call(S.workDayNotes,w.day)){delete S.workDayNotes[w.day];}
  let e = shiftEv(w);
  if (e && e._sig !== evSig(e)) {                // время поменяли в календаре → в смену
    w.day = e.day; w.t_from = m2hm(e.from); w.t_to = m2hm(e.to % 1440); w.hours = ceilH((e.to - e.from) / 60); calcEarn(w);
  } else if (w._ps !== wSig(w)) {               // поменяли в 🤵‍♂️ → в календарь
    if (!w.t_from) { S.db.plan = T("plan").filter(x => x.work !== w.id); e = null; }
    else {
      const f = hm2m(w.t_from);
      let dur = w.t_to ? ((hm2m(w.t_to) - f) % 1440 + 1440) % 1440 : 0;
      if (!dur) dur = Math.max(defH(w) * 60, (w.hours || 0) * 60);
      if (!e) { e = {id: nextId("plan"), nopomo: true, work: w.id, role: "shift", sph:"j", color: PCOL[1]}; T("plan").push(e); }
      Object.assign(e, {day: w.day, from: f, to: f + dur});
      if (w.hours == null || !w.t_to) { w.t_to = m2hm((f + dur) % 1440); w.hours = ceilH(dur / 60); calcEarn(w); }
    }
  } else return false;
  if (e) { e.title = shiftTitle(w); e.color = PCOL[1]; e.nopomo = true; e._sig = evSig(e); }
  roadsSync(w, e);
  w._ps = wSig(w);
  return true;
}
function workPlanSyncAll() {
  let ch = false;
  if(!S.fixOlya20261221){const w=T("work_days").find(w=>w.day==="2026-12-21"&&/^оля$/i.test(wplace(w).name.trim())&&Number(w.earned)===6000);if(w){w.earned=7000;w.manualEarn=true;w.rateUnit="shift";w.rateValue=7000;S.fixOlya20261221=true;ch=true;}}
  for(const w of T("work_days")){if(S.workDayNotes && Object.prototype.hasOwnProperty.call(S.workDayNotes,w.day)){delete S.workDayNotes[w.day];ch=true;}}
  T("plan").forEach(e=>{if(e.work&&e.sph!=="j"){e.sph="j";ch=true;}});
  const ids = new Set(T("work_days").map(w => w.id));
  if (T("plan").some(e => e.work && (!ids.has(e.work) || !e.role))) {        // старые куски смен и удалённые смены
    const old = new Set(T("plan").filter(e => e.work && !e.role).map(e => e.work));
    S.db.plan = T("plan").filter(e => e.work ? ids.has(e.work) && e.role : true);
    T("work_days").forEach(w => { if (old.has(w.id)) w._ps = null; }); ch = true;
  }
  for (const w of T("work_days")) {
    if (mcgHolidayRate(wplace(w),w.day) === null) continue;
    const before=w.earned; calcEarn(w); if(w.earned!==before) ch=true;
  }
  const from = addDays(today(), -3);
  T("work_days").forEach(w => { if (w.day >= from || shiftEv(w)) ch = workPlanSync(w) || ch; });
  T("work_places").forEach(p => { if (/mcg|манифик/i.test(p.name || "") && (!p.unit || !p.rate)) { p.unit = "hour"; p.rate = p.rate || 500; ch = true; } });
  if (ch) save();
}
// ---------------------------------------------------------------- вс вечером: бонусы за неделю (то, чего нет в shop bot)
function bonusWeek() {
  const ws = T("work_days").filter(w => w.day >= addDays(today(), -6) && w.day <= today()).sort((a, b) => a.day.localeCompare(b.day));
  sheetOf(b => `<div class="stt">💵 ЗАПИШИ БОНУСЫ ЗА НЕДЕЛЮ\n(ТО, ЧЕГО НЕТ В SHOP BOT)</div>` +
    (ws.map(w => b(`${ddmm(w.day)} ${esc(wplace(w).name)} · ${w.tips == null ? "—" : fmtRub(w.tips)}`, () => { closeTop(); askText(`БОНУСЫ ${ddmm(w.day)}: НОВАЯ СУММА ИЛИ +300`, t => {
      const add = t.trim().startsWith("+"), a = parseSum(add ? t.trim().slice(1) : t); if (a == null) { toast("НЕ ПОНЯЛ"); return false; }
      w.tips = add ? (w.tips || 0) + a : a; save(); setTimeout(bonusWeek, 30); return true; }); }, "btn")).join("") || `<div class="dim">СМЕН ЗА НЕДЕЛЮ НЕТ</div>`) +
    `<div class="acts">${b("✅", closeTop)}</div>`);
}
