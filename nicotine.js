"use strict";
// Nicotine taper tracker: daily liquid consumption, craving and first use.
// Targets are flexible planning guides, not prescribed medical doses.
const NICOTINE_START="2026-11-22";
const NICOTINE_LIMITS=[15,13.5,12,10.5,9,7.5,4.5,0];
function nicotineDayOffset(day){return Math.round((new Date(day+"T12:00:00")-new Date(NICOTINE_START+"T12:00:00"))/86400000);}
function nicotineWeek(day){return Math.floor(nicotineDayOffset(day)/7);}
function nicotineRecord(day){return T("nicotine_reviews").find(r=>r.day===day);}
function ensureNicotinePlan(){
  // Контроль никотина живёт в DAY, а не отдельными ежедневными событиями календаря.
  const old = T("plan").filter(e => e.nicotineDay && e.day >= today() && e.progress !== 100 && !e.actual);
  if (old.length) { S.db.plan = T("plan").filter(e => !old.includes(e)); save(); }
}

function nicotineDailyTarget(day){
  if(day>="2027-01-01")return 0;
  if(day>="2026-12-26")return 0.5;
  if(day>="2026-12-19")return 1;
  if(day>="2026-12-12")return 1.4;
  return 1.8;
}
function openNicotine(day){
  if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day))return;
  const old=nicotineRecord(day),week=nicotineWeek(day),limit=NICOTINE_LIMITS[Math.max(0,Math.min(7,week))];
  const start=isoDay(new Date(new Date(NICOTINE_START+"T12:00:00").getTime()+Math.max(0,week)*7*86400000));
  const sum=T("nicotine_reviews").filter(r=>r.day>=start&&nicotineWeek(r.day)===week).reduce((a,r)=>a+r.ml,0);
  const w=document.createElement("div");w.className="sheet";
  w.innerHTML='<div style="max-height:85vh;overflow:auto;padding:16px"><div class="title">🚭 ПЕРЕЗАГРУЗКА 90</div>'+
    '<div class="dim">'+esc(day)+' · цель: отказ от вейпа 01.01.2027 · ориентир '+nicotineDailyTarget(day)+' мл/день</div>'+
    '<button id="ndelay" style="width:100%;padding:12px;margin:10px 0">⏳ ТЯГА — ПОДОЖДАТЬ 10 МИН</button>'+
    '<div class="dim">Вода, обычное дыхание, короткая прогулка. Убери вейп из поля зрения. Срыв — не конец программы.</div>'+
    '<div class="dim">До января — подготовка. С января — без вейпа. Не заменяй его сигаретами. Лечение зависимости обсуди с врачом.</div>'+
    '<label class="ev-label">РАСХОД ЖИДКОСТИ ЗА ДЕНЬ, МЛ</label><input id="nml" type="number" inputmode="decimal" min="0" max="30" step="0.1" placeholder="0.0" style="width:100%;box-sizing:border-box;padding:12px;background:#292929;color:white;border:0;border-radius:9px">'+
    '<label class="ev-label">ПЕРВАЯ ЗАТЯЖКА ПОСЛЕ ПРОБУЖДЕНИЯ</label><select id="nfirst" style="width:100%;padding:12px;background:#292929;color:white"><option value="">Не отмечено</option><option value="0-5">0–5 минут</option><option value="5-30">5–30 минут</option><option value="30-60">30–60 минут</option><option value="60+">Более часа</option><option value="none">Не парил</option></select>'+
    '<label class="ev-label">МАКСИМАЛЬНАЯ ТЯГА (0–10)</label><input id="ncrave" type="range" min="0" max="10" step="1" style="width:80%"><span id="nscore"></span>'+
    '<label class="ev-label">ОСНОВНОЙ ТРИГГЕР</label><select id="ntrigger" style="width:100%;padding:12px;background:#292929;color:white"><option value="">Не отмечено</option><option>Автоматически</option><option>Скука</option><option>Стресс</option><option>Фильмы или игры</option><option>После еды</option><option>Тяги не было</option><option>Другое</option></select>'+
    '<div class="dim" style="margin-top:12px">Цель — постепенное снижение. При сильной отмене замедли темп и обратись к специалисту.</div>'+
    '<details><summary>Дополнительно · по желанию</summary><div id="nextras"></div></details>'+
    '<div class="acts"><button id="ncancel">✕</button><button id="nsave">💾 СОХРАНИТЬ</button></div></div>';
  document.body.appendChild(w);
  const ml=w.querySelector("#nml"),first=w.querySelector("#nfirst"),crave=w.querySelector("#ncrave"),trigger=w.querySelector("#ntrigger");
  if(old){ml.value=old.ml;first.value=old.first;crave.value=old.craving;trigger.value=old.trigger;}
  else crave.value=0;
  const extras=w.querySelector("#nextras");
  const fields=[["games","Без игр"],["sugar","Без добавленного сахара"],["shorts","Без коротких видео"],["porn","Без порно"],["swipes","Без бесконечного свайпинга"],["morning","Утро без развлекательного контента"]];
  extras.innerHTML=fields.map(([k,l])=>'<label style="display:block;padding:8px">'+l+' <select data-extra="'+k+'"><option value="">—</option><option value="yes">Да</option><option value="no">Нет</option></select></label>').join("")+["energy","motivation"].map(k=>'<label style="display:block;padding:8px">'+(k==="energy"?"Энергия":"Мотивация")+' <input data-extra="'+k+'" type="number" min="0" max="10" step="1" placeholder="0–10"></label>').join("");
  extras.querySelectorAll("[data-extra]").forEach(el=>el.value=old?.reset90?.[el.dataset.extra]??"");
  let rated=old?.craving!=null;
  const score=w.querySelector("#nscore");const paint=()=>score.textContent=rated?crave.value+"/10":"—";crave.oninput=()=>{rated=true;paint();};crave.onclick=()=>{rated=true;paint();};paint();
  const delay=w.querySelector("#ndelay");
  let end=0;
  delay.onclick=()=>{if(end>Date.now())return;end=Date.now()+600000;const tick=()=>{if(!w.isConnected)return;const left=Math.max(0,Math.ceil((end-Date.now())/1000));delay.textContent=left?"⏳ "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0"):"✓ 10 минут прошли — оцени тягу";if(left)setTimeout(tick,250);};tick();};
  w.querySelector("#ncancel").onclick=()=>w.remove();w.onclick=e=>{if(e.target===w)w.remove();};
  w.querySelector("#nsave").onclick=()=>{
    const value=Number(ml.value.replace(",","."));if(!ml.value.trim()||!Number.isFinite(value)||value<0||value>30){alert("УКАЖИ РАСХОД ОТ 0 ДО 30 МЛ");return;}
    if((value===0&&first.value&&first.value!=="none")||(value>0&&first.value==="none")){alert("Проверь расход и первую затяжку");return;}
    const reset90={...(old?.reset90||{})}; for(const el of extras.querySelectorAll("[data-extra]")){if(el.value==="")delete reset90[el.dataset.extra];else if(el.type==="number"){const n=Number(el.value);if(!Number.isInteger(n)||n<0||n>10){alert("Оценка от 0 до 10");return;}reset90[el.dataset.extra]=n;}else reset90[el.dataset.extra]=el.value;}
    const record={day,reset90,ml:value,first:first.value,craving:rated?Number(crave.value):null,trigger:trigger.value,updatedAt:Date.now()};
    if(old)Object.assign(old,record);else T("nicotine_reviews").push(record);
    const event=T("plan").find(e=>e.nicotineDay===day);if(event)event.progress=100;
    save();w.remove();render();
  };
}
