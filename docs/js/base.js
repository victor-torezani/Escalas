// Escala de Trabalho — constantes, datas, estado e consultas
"use strict";
const NUVEM_ON=!!window.FIREBASE_CONFIG; // site publicado: dados no Firebase, nada da escala fica guardado no navegador
const SEED = null; // os dados ficam fora do código (importação ou banco)
const SCHEDULE_UPDATE = null;
const STORAGE_KEY = "escala5x2.v3";
const OLD_KEY = ["escala5x2.v2","escala5x2.v1"].find(k=>{try{return !!localStorage.getItem(k);}catch(e){return false;}})||"escala5x2.v1";
const DOW = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const STATUS = {T:"Trabalho",F:"Folga",FC:"Folga comp.",FE:"Férias",AF:"Afastamento"};
const FINAL_STEP = "2027-12-16";

// ---------- datas no padrão brasileiro (independe do idioma do computador) ----------
const MESES=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const valDesc=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");
function enhanceDates(root){
  (root||document).querySelectorAll('input[type=date]:not([data-br])').forEach(inp=>{
    inp.dataset.br="1";
    const wrap=document.createElement("span"); wrap.className="brdate"; wrap.style.position="relative";
    const txt=document.createElement("input"); txt.type="text"; txt.className="brtxt"; txt.placeholder="dd/mm/aaaa"; txt.inputMode="numeric"; txt.maxLength=10;
    const btn=document.createElement("button"); btn.type="button"; btn.textContent="📅"; btn.title="Abrir calendário";
    inp.parentNode.insertBefore(wrap,inp); wrap.appendChild(txt); wrap.appendChild(btn); wrap.appendChild(inp);
    const show=v=>{ txt.value=v?v.slice(8,10)+"/"+v.slice(5,7)+"/"+v.slice(0,4):""; };
    Object.defineProperty(inp,"value",{get(){return valDesc.get.call(inp);},set(v){valDesc.set.call(inp,v);show(v);},configurable:true});
    show(valDesc.get.call(inp));
    txt.addEventListener("input",()=>{ let d=txt.value.replace(/\D/g,"").slice(0,8); if(d.length>4) d=d.slice(0,2)+"/"+d.slice(2,4)+"/"+d.slice(4); else if(d.length>2) d=d.slice(0,2)+"/"+d.slice(2); txt.value=d; });
    txt.addEventListener("change",()=>{ const m=txt.value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if(!m){ if(!txt.value){valDesc.set.call(inp,"");inp.dispatchEvent(new Event("change",{bubbles:true}));} else show(valDesc.get.call(inp)); return; }
      const iso=m[3]+"-"+m[2]+"-"+m[1]; if(isNaN(toD(iso))){ show(valDesc.get.call(inp)); return; } valDesc.set.call(inp,iso); inp.dispatchEvent(new Event("change",{bubbles:true})); });
    txt.addEventListener("keydown",e=>{ if(e.key==="Enter") txt.dispatchEvent(new Event("change")); });
    btn.onclick=()=>{ try{ inp.showPicker(); }catch(e){ txt.focus(); } };
    inp.addEventListener("change",()=>show(valDesc.get.call(inp)));
  });
}

// ---------- datas ----------
function toD(iso){const [y,m,d]=iso.split("-").map(Number);return new Date(Date.UTC(y,m-1,d));}
function iso(d){return d.toISOString().slice(0,10);}
function addDays(s,n){const d=toD(s);d.setUTCDate(d.getUTCDate()+n);return iso(d);}
function dow(s){return toD(s).getUTCDay();}
function diff(a,b){return Math.round((toD(b)-toD(a))/86400000);}
function br(s){return s?s.slice(8,10)+"/"+s.slice(5,7):"";}
function brFull(s){return s?s.slice(8,10)+"/"+s.slice(5,7)+"/"+s.slice(0,4):"";}
function todayIso(){const d=new Date();return iso(new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())));}
function range(a,n){const r=[];for(let i=0;i<n;i++)r.push(addDays(a,i));return r;}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function uid(p){return p+Math.random().toString(36).slice(2,9);}
function hm(min){const h=Math.floor(min/60),m=Math.round(min%60);return h+"h"+String(m).padStart(2,"0");}
function parseHM(t){if(!t)return null;const [h,m]=t.split(":").map(Number);return h*60+m;}

// ---------- estado ----------
let state = load();
const ui = {tab:"grade",team:null,viewStart:null,viewWeeks:4,sStart:null,rFrom:null,rWeeks:4};
window.ui=ui;
function getState(){ return state; }
function setState(s){ state=s; }
function clone(o){return JSON.parse(JSON.stringify(o));}
function defaults(s){
  s.config=Object.assign({ruleStart:"2026-12-16",weekMode:"mon",maxConsecutive:5,sundayWeeks:{M:4,F:2},restsPerWeek:2,preRestsPerWeek:1,use8h24:false,closedCountsAsRest:true,consecutiveOffs:"prefer",companyName:""},s.config||{});
  delete s.config.unknownSexAs; s.config.sundayWeeks=Object.assign({M:4,F:2},s.config.sundayWeeks||{});
  for(const k of ["teams","positions","employees"]) if(!Array.isArray(s[k])) s[k]=[];
  if(!s.schedule||typeof s.schedule!=="object") s.schedule={};
  if(!s.demandOverrides) s.demandOverrides={};
  if(!s.calendar||typeof s.calendar!=="object") s.calendar={};
  for(const c of (s.closures||[])){ const cal=(s.calendar[c.date] ||= {name:c.name,holiday:!c.closed,t:{}}); const ts=(c.teamIds&&c.teamIds.length)?c.teamIds:s.teams.map(x=>x.id); for(const id of ts) if(c.closed) cal.t[id]="F"; }
  delete s.closures;
  for(const tm of s.teams) if(!Array.isArray(tm.openDays)) tm.openDays=[true,true,true,true,true,true,true];
  if(!Array.isArray(s.companies)) s.companies=[]; if(!Array.isArray(s.units)) s.units=[];
  if(!s.teams.length) s.teams.push({id:"equipe1",name:"Turno único"});
  if(!s.companies.length) s.companies.push({id:"emp1",name:s.config?.companyName||"Empresa"});
  for(const t of s.teams){ if(!t.unitId||!s.units.some(u=>u.id===t.unitId)){ let u=s.units[0]; if(!u){u={id:"un1",companyId:s.companies[0].id,name:"Unidade"};s.units.push(u);} t.unitId=u.id; } }
  if((s.config.rulesRev||0)<2){ s.config.maxConsecutive=5; s.config.rulesRev=2; } // política interna: 5 dias (07/12/2026)
  if((s.config.rulesRev||0)<3){ s.config.weekMode="mon"; s.config.rulesRev=3; }       // semana seg–dom (Portaria 2.041, art. 12)
  for(const e of s.employees){ if(e.type==="Parcial") e.type="CLT"; if(e.dismissal) e.active=false; delete e.admission; delete e.dismissal; delete e.partialHours; if(!Array.isArray(e.bank)) e.bank=[]; if(+e.holidayBank){ e.bank.push({id:uid("b"),date:"",kind:"d",qty:+e.holidayBank,reason:"Feriados a compensar (saldo anterior)"}); } delete e.holidayBank; }
  s.app="escala-5x2"; s.version=1; return s;
}
function load(){
  if(NUVEM_ON){ try{localStorage.removeItem(STORAGE_KEY);}catch(e){} return defaults({}); }
  try{const raw=localStorage.getItem(STORAGE_KEY); if(raw) return defaults(JSON.parse(raw));}catch(e){}
  return defaults(SEED?clone(SEED):{});
}
let saveTimer=null;
function save(){
  if(ui.pending){ return; } // proposta em revisão: só salva ao aplicar
  state.savedAt=new Date().toISOString();
  if(NUVEM_ON){ if(window.cloudSave) window.cloudSave(); return; }
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}catch(e){console.warn(e);}
  const el=document.getElementById("savedInfo"); if(el) el.textContent="Salvo neste navegador em "+new Date().toLocaleString("pt-BR");
}
function changed(){save();invalidate();render();}

// ---------- consultas ----------
const C=()=>state.config;
function team(){return state.teams.find(t=>t.id===ui.team)||state.teams[0];}
function unitOf(t){return state.units.find(u=>u.id===t?.unitId);}
function compOf(t){return state.companies.find(c=>c.id===unitOf(t)?.companyId);}
function teamLabel(t){ if(!t) return ""; const u=unitOf(t),c=compOf(t); return [c?.name,u&&u.name!==c?.name?u.name:null,t.name].filter(Boolean).join(" · "); }
function teamPositions(tid){return state.positions.filter(p=>p.teamId===tid);}
function posById(id){return state.positions.find(p=>p.id===id);}
function empById(id){return state.employees.find(e=>e.id===id);}
function teamEmployees(tid,incInactive){return state.employees.filter(e=>e.teamId===tid&&(incInactive||e.active!==false));}
function weekAnchor(){const s=C().ruleStart,m=C().weekMode;if(m==="sun")return addDays(s,-dow(s));if(m==="mon")return addDays(s,-((dow(s)+6)%7));return s;}
function weekIdx(d){return Math.floor(diff(weekAnchor(),d)/7);}
function weekStartOf(d){return addDays(weekAnchor(),weekIdx(d)*7);}
function weekKind(ws){const we=addDays(ws,6),s=C().ruleStart;if(ws>=s)return"post";if(we<s)return"pre";return"mix";}
function closureFor(tid,d){ // {name, closed, weekly?} ou undefined
  const c=state.calendar[d], ov=c?.t?.[tid];
  if(ov==="F") return {name:c.name||"Fechado",closed:true};
  if(ov==="A") return c.holiday?{name:c.name,closed:false}:undefined;
  const tm=state.teams.find(x=>x.id===tid);
  if(tm?.openDays&&tm.openDays[dow(d)]===false) return {name:"Não abre "+DOW[dow(d)],closed:true,weekly:true};
  if(c?.holiday) return {name:c.name||"Feriado",closed:false};
  return undefined;
}
const SP_HOLIDAYS=[["2026-12-25","Natal"],["2027-01-01","Confraternização Universal"],["2027-01-25","Aniversário de São Paulo (municipal)"],["2027-03-26","Sexta-feira Santa"],["2027-04-21","Tiradentes"],["2027-05-01","Dia do Trabalho"],["2027-05-27","Corpus Christi (municipal SP)"],["2027-07-09","Revolução Constitucionalista (estadual SP)"],["2027-09-07","Independência"],["2027-10-12","Nossa Senhora Aparecida"],["2027-11-02","Finados"],["2027-11-15","Proclamação da República"],["2027-11-20","Dia da Consciência Negra"],["2027-12-25","Natal"]];
function applicable(e,d){
  if(e.active===false) return !!entry(e,d); // desligado: só o que ficou registrado
  return true;
}
function entry(e,d){return state.schedule[d]?.[e.id];}
function whereWorks(e,d){ return entry(e,d)?.at||e.teamId; }
function worksAt(e,d,tid){ return stat(e,d)==="T"&&whereWorks(e,d)===tid; }
function guestsIn(tid,days){ const set=new Set(days); const out=[];
  for(const e of state.employees){ if(e.teamId===tid) continue; for(const d of days){ if(state.schedule[d]?.[e.id]?.at===tid){ out.push(e); break; } } }
  return out; }
function stat(e,d){ // T F FC FE AF X NA ""
  if(!applicable(e,d)) return "NA";
  const en=entry(e,d);
  const cl=closureFor(en?.at||e.teamId,d);
  if(cl&&cl.closed) return (en&&(en.s==="FE"||en.s==="AF"))?en.s:"X";
  return en?en.s:"";
}
function isRest(s){return s==="F"||(s==="X"&&C().closedCountsAsRest);}
function sunWeeks(e){return C().sundayWeeks[e.sex]||C().sundayWeeks.F;} // o sexo é obrigatório no cadastro
function primaryPos(e){return e.positions?.[0]||null;}
function demandFor(tid,pid,d){
  const cl=closureFor(tid,d); if(cl&&cl.closed) return 0;
  const k=d+"|"+pid; if(k in state.demandOverrides) return state.demandOverrides[k];
  const p=posById(pid); return p?(+p.demand?.[dow(d)]||0):0;
}
const TYPES={CLT:"CLT",Intermitente:"Intermitente",Extra:"Extra / autônomo"};
function isRuled(e){return e.type!=="Extra";}              // regras de jornada/descanso
function isRotated(e){return e.type==="CLT"||e.type==="Parcial"||!e.type;} // folgas semanais, domingos, gerador
function isManual(e){return !isRotated(e);}                 // escalado à mão (extras e intermitentes)
function dayShift(e,d){ // horário efetivo do dia (célula sobrepõe o padrão do funcionário)
  const en=entry(e,d)||{}; const st=en.in??e.shift?.start, et=en.out??e.shift?.end, b=en.b??e.shift?.breakMin??60;
  const s=parseHM(st),t=parseHM(et); if(s==null||t==null) return null;
  let span=t-s; if(span<=0) span+=1440; const base=diff("2026-01-01",d)*1440;
  return {start:base+s,end:base+s+span,span,brk:+b||0,work:span-(+b||0),label:st+"–"+et};
}
function nightMin(sh){ // minutos entre 22h e 5h
  let m=0; for(let x=sh.start; x<sh.end; x+=15){ const h=((x%1440)+1440)%1440; if(h>=1320||h<300) m+=15; } return m;
}
function bankSaldo(e){
  let h=0,dd=0; for(const b of (e.bank||[])){ if(b.kind==="h") h+=+b.qty||0; else dd+=+b.qty||0; }
  let fc=0; for(const d in state.schedule){ if(state.schedule[d][e.id]?.s==="FC") fc++; }
  return {hours:h,days:dd-fc,daysGross:dd,fcUsed:fc};
}
function hmSigned(min){return (min<0?"−":"+")+hm(Math.abs(min));}
function weeklyLimitFor(e,ws){ return e.type==="Parcial"?Math.round((+e.partialHours||30)*60):weeklyLimit(ws); }
function shiftMin(e){
  const s=parseHM(e.shift?.start),t=parseHM(e.shift?.end); if(s==null||t==null) return null;
  let span=t-s; if(span<=0) span+=1440; return {span,work:span-(+e.shift.breakMin||0)};
}
function weeklyLimit(ws){if(weekKind(ws)==="pre")return 44*60; return ws>=FINAL_STEP?40*60:42*60;}
function dataBounds(tid){
  let min=null,max=null; const ids=new Set(teamEmployees(tid,true).map(e=>e.id));
  for(const d in state.schedule){for(const id in state.schedule[d]){if(ids.has(id)){if(!min||d<min)min=d;if(!max||d>max)max=d;break;}}}
  return {min,max};
}
