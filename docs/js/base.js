// Escala de Trabalho — constantes, datas, estado e consultas
"use strict";
const SAFE_ID=/^[A-Za-z0-9_-]{1,80}$/, SAFE_COLOR=/^#[0-9a-fA-F]{3,8}$/;
const limpaTxt=v=>typeof v==="string"?v.replace(/[<>"`]/g,""):v;
// Declarados no topo: são usados na carga inicial dos dados (antes do resto do arquivo).
const SAFE_HM=/^([01]\d|2[0-3]):[0-5]\d$/, SAFE_DATE=/^\d{4}-\d{2}-\d{2}$/;
const PEND_INICIAIS=[
  "Extrato do banco de horas por funcionário (lançamentos, FC na escala e saldo), para imprimir e colher a assinatura.",
  "Integração com o ponto físico dos funcionários (e depois com a folha de pagamento).",
  "Conferir com o advogado e a convenção do SINTHORESP: adicional noturno, intervalo, acordo de banco de horas e mudança de horário.",
  "Gravar cada funcionário separadamente no banco, para uma edição simultânea não sobrescrever a outra.",
  "Avaliar o backup automático do Firebase (plano Blaze, pago).",
  "Justificar alertas e imprimir o relatório de alertas do mês."];
if(window.top!==window.self){ document.documentElement.style.display="none"; } // não abre dentro de outro site (clickjacking)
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
const ui = {tab:"grade",team:null,viewStart:null,viewWeeks:4}; // viewStart/viewWeeks: período em análise, comum a Escala, Por setor, Funcionários e Alertas
window.ui=ui;
function getState(){ return state; }
function setState(s){ state=s; }
function clone(o){return JSON.parse(JSON.stringify(o));}
// ---------- higiene dos dados (defesa contra conteúdo malicioso gravado no banco ou importado) ----------
// identificadores só com letras, números, _ e -; cores só #RGB/#RRGGBB; textos sem < > " `
function limpaHorarios(h){ // [{desde,entrada,intervalo,jornada,ciencia?}] em ordem de vigência
  if(!Array.isArray(h)) return [];
  return h.filter(r=>r&&SAFE_DATE.test(r.desde)&&SAFE_HM.test(r.entrada)&&SAFE_HM.test(r.intervalo)&&Number.isInteger(r.jornada)&&r.jornada>=60&&r.jornada<=720)
    .map(r=>{ const o={desde:r.desde,entrada:r.entrada,intervalo:r.intervalo,jornada:r.jornada}; if(SAFE_DATE.test(r.ciencia||"")) o.ciencia=r.ciencia; return o; })
    .sort((a,b)=>a.desde.localeCompare(b.desde)).slice(-60);
}
function limpaHorarioTurno(h){ // {turno: {entrada, intervalo}} — horário padrão de cada turno
  const o={}; if(h&&typeof h==="object") for(const [k,v] of Object.entries(h)) if(SAFE_ID.test(k)&&v&&SAFE_HM.test(v.entrada)&&SAFE_HM.test(v.intervalo)) o[k]={entrada:v.entrada,intervalo:v.intervalo};
  return o; }
function limpaPendencias(p){ // [{id, texto, criado, feito?}]
  if(!Array.isArray(p)) return PEND_INICIAIS.map((t,i)=>({id:"p"+(i+1),texto:t,criado:"2026-12-10"}));
  return p.filter(x=>x&&SAFE_ID.test(x.id||"")&&typeof x.texto==="string"&&x.texto.trim()&&SAFE_DATE.test(x.criado||""))
    .map(x=>{ const o={id:x.id,texto:limpaTxt(x.texto).slice(0,300),criado:x.criado}; if(SAFE_DATE.test(x.feito||"")) o.feito=x.feito; return o; }).slice(0,200); }
function sanitizeState(s){
  const map={}; let n=0;
  for(const k of ["companies","units","teams","positions","employees"]) for(const x of (s[k]||[])){
    if(!x||typeof x!=="object") continue;
    if(typeof x.id!=="string"||!SAFE_ID.test(x.id)){ const novo=k.slice(0,3)+"_"+Date.now().toString(36)+"_"+(n++); map[x.id]=novo; }
    for(const f of ["name","short","notes"]) if(f in x) x[f]=limpaTxt(x[f]);
    if(k==="positions"&&!SAFE_COLOR.test(x.color||"")) x.color="#64748b";
    if(k==="employees") x.horarios=limpaHorarios(x.horarios);
  }
  if(Object.keys(map).length){ // troca o identificador inválido em todo o estado (chaves e valores)
    const walk=o=>{ if(Array.isArray(o)) return o.map(walk); if(o&&typeof o==="object"){ const r={}; for(const [k,v] of Object.entries(o)) r[map[k]??k]=walk(v); return r; } return typeof o==="string"&&o in map?map[o]:o; };
    for(const k of Object.keys(s)) s[k]=walk(s[k]);
  }
  for(const c of Object.values(s.calendar||{})) if(c&&typeof c==="object") c.name=limpaTxt(c.name||"");
  if(s.config) s.config.companyName=limpaTxt(s.config.companyName||"");
  return s;
}
function defaults(s){
  s.config=Object.assign({ruleStart:"2026-12-16",weekMode:"mon",maxConsecutive:5,sundayWeeks:{M:4,F:2},restsPerWeek:2,preRestsPerWeek:1,use8h24:false,avisarHorario:false,closedCountsAsRest:true,consecutiveOffs:"prefer",companyName:""},s.config||{});
  s.config.horarioTurno=limpaHorarioTurno(s.config.horarioTurno);
  s.config.pendencias=limpaPendencias(s.config.pendencias);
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
  sanitizeState(s);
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
// folgas exigidas na semana: só a semana inteira no 6x1 usa a regra antiga; a da transição já exige as do 5x2
function restsReq(ws){ return weekKind(ws)==="pre"?C().preRestsPerWeek:C().restsPerWeek; }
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
// ---------- horário de trabalho (oficializa o horário; não muda a montagem da escala) ----------
const INTERVALO_MIN=60;
function jornadaPadrao(){ return C().use8h24?504:480; }
function fmtHM(min){ min=((Math.round(min)%1440)+1440)%1440; return String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0"); }
function horarioEm(e,d){ let r=null; for(const h of (e.horarios||[])) if(h.desde<=d) r=h; return r; } // vigente na data
function horarioAtual(e){ const hs=e.horarios||[]; if(!hs.length) return null; return horarioEm(e,todayIso())||hs[0]; }
// Saída = entrada + 1h de intervalo + tempo até completar a jornada. Entre 22h e 5h a hora vale 52min30s
// (CLT art. 73 §1º): cada minuto noturno conta 8/7 de minuto, então o turno da noite termina mais cedo no relógio.
// Prorrogação depois das 5h só é noturna se a jornada cobriu das 22h às 5h (até as 10h, limite prático).
function horarioCalc(r){
  if(!r) return null; const s=parseHM(r.entrada), i=parseHM(r.intervalo);
  const iRel=((i-s)%1440+1440)%1440, alvo=r.jornada*7; let u=0, x=0, not=0;
  let das22=false; // jornada que cobre 22h–5h inteira e passa das 5h: as horas seguintes também são noturnas (Súmula 60 do TST)
  for(; u<alvo && x<1440; x++){ const h=(s+x)%1440; if(h===1320) das22=true; if(h>=600&&h<1320) das22=false;
    if(x>=iRel&&x<iRel+INTERVALO_MIN) continue; if(h>=1320||h<300||(das22&&h<600)){ u+=8; not++; } else u+=7; }
  const span=x, noturnoFicto=Math.round(not*8/7);
  return {entrada:r.entrada, intIni:r.intervalo, intFim:fmtHM(i+INTERVALO_MIN), saida:fmtHM(s+span), jornada:r.jornada, semanal:r.jornada*5,
    span, relogio:span-INTERVALO_MIN, noturno:not, noturnoFicto, reducao:r.jornada-(span-INTERVALO_MIN), desde:r.desde, ciencia:r.ciencia||"",
    intervaloOk: iRel>=60 && iRel+INTERVALO_MIN<=span-60};
}
function ehNoite(t){ return /noite|noturno/i.test(t?.name||""); } // turno da noite (pelo nome do turno)
function fichaPendente(e){ // horário vigente ou futuro ainda sem a assinatura do funcionário
  const hs=e.horarios||[]; if(!hs.length) return null; const atual=horarioEm(e,todayIso());
  return hs.find(h=>(h===atual||h.desde>todayIso()||!atual)&&!h.ciencia)||null; }
function horarioTxt(r){ const c=horarioCalc(r); return c?c.entrada+"–"+c.saida+" (intervalo "+c.intIni+"–"+c.intFim+")":""; }
function dayShift(e,d){ // horário efetivo do dia (célula sobrepõe o horário cadastrado do funcionário)
  const en=entry(e,d)||{};
  if(en.in==null&&en.out==null&&d>=C().ruleStart){ // escala 5x2: horário do funcionário no próprio turno; senão, o padrão do turno onde trabalha
    const tid=whereWorks(e,d); let r=tid===e.teamId?horarioEm(e,d):null, padrao=false;
    if(!r){ const p=C().horarioTurno?.[tid]; if(p){ r={desde:d,entrada:p.entrada,intervalo:p.intervalo,jornada:jornadaPadrao()}; padrao=true; } }
    if(r){ const c=horarioCalc(r); const s=parseHM(c.entrada), span=c.span, base=diff("2026-01-01",d)*1440;
      return {start:base+s,end:base+s+span,span,brk:INTERVALO_MIN,work:r.jornada,label:c.entrada+"–"+c.saida+(padrao?" (padrão do turno)":""),padrao}; } } // work = jornada contada (com hora noturna reduzida)
  const st=en.in??e.shift?.start, et=en.out??e.shift?.end, b=en.b??e.shift?.breakMin??60;
  const s=parseHM(st),t=parseHM(et); if(s==null||t==null) return null;
  let span=t-s; if(span<=0) span+=1440; const base=diff("2026-01-01",d)*1440;
  return {start:base+s,end:base+s+span,span,brk:+b||0,work:span-(+b||0),label:st+"–"+et};
}
function nightMin(sh){ // minutos entre 22h e 5h
  let m=0; for(let x=sh.start; x<sh.end; x+=15){ const h=((x%1440)+1440)%1440; if(h>=1320||h<300) m+=15; } return m;
}
// Tipos de lançamento do banco. "sinal" fixa se soma (+1) ou desconta (−1); ajuste aceita os dois.
const BANK_TIPOS={
  feriado:{kind:"d",sinal:1,nome:"Feriado trabalhado",curto:"feriado"},
  folga:{kind:"d",sinal:1,nome:"Folga trabalhada (dia a mais)",curto:"folga trab."},
  ajusteD:{kind:"d",sinal:0,nome:"Ajuste de dias",curto:"ajuste"},
  extra:{kind:"h",sinal:1,nome:"Hora extra",curto:"extra"},
  comp:{kind:"h",sinal:-1,nome:"Horas compensadas (saída antecipada, atraso abonado)",curto:"comp."},
  ajusteH:{kind:"h",sinal:0,nome:"Ajuste de horas",curto:"ajuste"}};
function bankTipo(b){ if(BANK_TIPOS[b.tipo]&&BANK_TIPOS[b.tipo].kind===(b.kind==="h"?"h":"d")) return b.tipo; // lançamentos antigos: deduz pelo motivo
  if(b.kind==="h") return (+b.qty>0&&/extra/i.test(b.reason||""))?"extra":"ajusteH"; return /feriado/i.test(b.reason||"")?"feriado":"ajusteD"; }
function bankSaldo(e){
  let h=0,dd=0; const por={}; for(const b of (e.bank||[])){ const q=+b.qty||0; if(b.kind==="h") h+=q; else dd+=q; const t=bankTipo(b); por[t]=(por[t]||0)+q; }
  const fcDias=Object.keys(state.schedule).filter(d=>state.schedule[d][e.id]?.s==="FC").sort(), fc=fcDias.length;
  return {hours:h,days:dd-fc,daysGross:dd,fcUsed:fc,fcDias,por,temHoras:(e.bank||[]).some(b=>b.kind==="h")};
}
// Composição curta do banco, para a coluna Obs.: "1 feriado · 3 FC · 2h30 extra"
function bankResumo(e){
  const bs=bankSaldo(e), p=[], dias=n=>(n<0?"−":"")+Math.abs(n), hs=n=>(n<0?"−":"")+hm(Math.abs(n));
  const pl={feriado:"feriados",folga:"folgas trab."};
  for(const t of ["feriado","folga"]) if(bs.por[t]) p.push(dias(bs.por[t])+" "+(Math.abs(bs.por[t])===1?BANK_TIPOS[t].curto:pl[t]));
  if(bs.fcUsed) p.push(bs.fcUsed+" FC");
  if(bs.por.ajusteD) p.push((bs.por.ajusteD>0?"+":"")+dias(bs.por.ajusteD)+" d ajuste");
  if(bs.por.extra) p.push(hs(bs.por.extra)+" extra");
  if(bs.por.comp) p.push(hs(Math.abs(bs.por.comp))+" comp.");
  if(bs.por.ajusteH) p.push((bs.por.ajusteH>0?"+":"")+hs(bs.por.ajusteH)+" ajuste");
  return p.join(" · ");
}
// Saldo do banco em texto curto: só mostra o que existe. As folgas "FC" marcadas na escala descontam dias.
function bankTxt(e){
  const bs=bankSaldo(e); if(!(e.bank||[]).length&&!bs.fcUsed) return '<span class="muted">—</span>';
  const p=[]; if(bs.temHoras) p.push(hmSigned(bs.hours));
  if(bs.daysGross||bs.fcUsed) p.push((bs.days>0?"+":bs.days<0?"−":"")+Math.abs(bs.days)+(Math.abs(bs.days)===1?" dia":" dias"));
  const tip=(bs.daysGross?"Dias lançados: "+(bs.daysGross>0?"+":"")+bs.daysGross+". ":"")+(bs.fcUsed?"Folgas compensatórias (FC) marcadas na escala, cada uma desconta 1 dia: "+bs.fcDias.map(brFull).join(", "):"");
  return `<span title="${esc(tip)}">${p.join(" · ")}</span>`;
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
